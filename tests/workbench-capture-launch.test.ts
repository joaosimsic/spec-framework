import { describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import type {
  RuntimeSandboxBackend,
  RuntimeSandboxCapabilities,
  RuntimeSandboxFailure,
  RuntimeSandboxLaunchRequest,
  RuntimeSandboxProcess,
} from "../src/runtime"
import { WorkbenchCaptureLaunchAuthority } from "../src/workbench/capture-launch-authority"
import { WorkbenchServer } from "../src/workbench"
import { CaptureApiRouter } from "../src/workbench/api/capture-router"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

class LaunchTestProcess implements RuntimeSandboxProcess {
  readonly pid = 5151
  readonly stdout: ReadableStream<Uint8Array> | null
  readonly stderr = null
  readonly exited: Promise<number>
  readonly signals: string[] = []
  cleanupCalls = 0
  private resolveExit: (exitCode: number) => void = () => undefined

  constructor() {
    this.stdout = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(new TextEncoder().encode("READY\n"))
      },
    })
    this.exited = new Promise((resolve) => {
      this.resolveExit = resolve
    })
  }

  async stop(signal: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.signals.push(signal)
    this.resolveExit(0)
    return ok(true)
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    this.cleanupCalls += 1
    return ok(true)
  }
}

class LaunchTestBackend implements RuntimeSandboxBackend {
  readonly requests: RuntimeSandboxLaunchRequest[] = []
  readonly processes: LaunchTestProcess[] = []

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return ok({
      backend: "fake-sandbox",
      platform: "test",
      filesystems: ["read-only", "copy"],
      network_allowlist: false,
      readiness: ["log"],
      limits: { cpu: true, memory: true, wall_clock: true },
    })
  }

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    this.requests.push(request)
    const process = new LaunchTestProcess()
    this.processes.push(process)
    return ok(process)
  }
}

function scenario(id: string): Record<string, unknown> {
  return {
    id,
    name: `${id} scenario`,
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: ["PUBLIC"],
    readiness: { kind: "log", target: "READY", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
    },
  }
}

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "capture-launch-"))
  await writeFile(
    join(root, "spec-framework.json"),
    JSON.stringify({
      version: 2,
      runtime: { scenarios: [scenario("SCN-alpha"), scenario("SCN-beta")] },
    }),
  )
  return root
}

function headers(origin: string, token = "test-token"): Record<string, string> {
  return {
    "content-type": "application/json",
    origin,
    "x-csrf-token": token,
  }
}

describe("workbench capture launch authority", () => {
  test("issues one-time scenario-scoped tokens with expiry", () => {
    let now = 1000
    const authority = new WorkbenchCaptureLaunchAuthority({
      now: () => now,
      tokenTtlMs: 500,
      maxConcurrentSessions: 2,
    })
    const issued = authority.issue("SCN-alpha")
    expect(issued[1]).toBeNull()
    if (issued[0] === null) return
    expect(authority.consume("SCN-beta", issued[0].token)[1]?.kind).toBe("forbidden")
    expect(authority.consume("SCN-alpha", issued[0].token)[1]).toBeNull()
    expect(authority.consume("SCN-alpha", issued[0].token)[1]?.kind).toBe("forbidden")

    const expiring = authority.issue("SCN-alpha")
    expect(expiring[1]).toBeNull()
    if (expiring[0] === null) return
    now += 501
    expect(authority.consume("SCN-alpha", expiring[0].token)[1]?.message).toContain("expired")
  })

  test("enforces one active session per scenario and bounded concurrency", () => {
    const authority = new WorkbenchCaptureLaunchAuthority({ maxConcurrentSessions: 2 })
    expect(authority.acquire("SCN-alpha", "CAP-one")[1]).toBeNull()
    expect(authority.acquire("SCN-alpha", "CAP-two")[1]?.message).toContain("already")
    expect(authority.acquire("SCN-beta", "CAP-three")[1]).toBeNull()
    expect(authority.acquire("SCN-gamma", "CAP-four")[1]?.message).toContain("concurrency")
    expect(authority.release("CAP-one")).toBe(true)
    expect(authority.acquire("SCN-gamma", "CAP-five")[1]).toBeNull()
    expect(authority.activeCount()).toBe(2)
  })
})

describe("workbench capture launch API", () => {
  test("requires confirmation, local workbench, token, and limits", async () => {
    const root = await createRepository()
    const backend = new LaunchTestBackend()
    const server = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: backend,
      captureConcurrency: 1,
      launchEnvironment: { PUBLIC: "visible", SECRET: "hidden" },
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const launchPath = `${origin}/api/v1/projects/${project.data.id}/capture`

      const unconfirmed = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-alpha" }),
      })
      expect(unconfirmed.status).toBe(400)

      const tokenResponse = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-alpha", confirmed: true }),
      })
      expect(tokenResponse.status).toBe(200)
      const tokenBody = (await tokenResponse.json()) as {
        data: { scenario_id: string; token: string; expires_at: string }
      }
      expect(tokenBody.data.scenario_id).toBe("SCN-alpha")
      expect(tokenBody.data.token.length).toBeGreaterThanOrEqual(32)
      const sessionResponse = await fetch(`${origin}/api/session`)
      expect(JSON.stringify(await sessionResponse.json())).not.toContain(tokenBody.data.token)

      const wrongToken = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-alpha",
          launch_token: "0".repeat(64),
          confirmed: true,
        }),
      })
      expect(wrongToken.status).toBe(403)
      expect(backend.requests).toHaveLength(0)

      const launched = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-alpha",
          launch_token: tokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(launched.status).toBe(201)
      const launchedBody = (await launched.json()) as {
        data: { id: string; status: string; backend: string }
      }
      expect(launchedBody.data.id).toStartWith("CAP-")
      expect(launchedBody.data.status).toBe("active")
      expect(launchedBody.data.backend).toBe("fake-sandbox")
      expect(backend.requests).toHaveLength(1)
      expect(backend.requests[0]?.environment).toEqual({ PUBLIC: "visible" })

      const reused = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-alpha",
          launch_token: tokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(reused.status).toBe(403)

      const secondToken = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-alpha", confirmed: true }),
      })
      const secondTokenBody = (await secondToken.json()) as { data: { token: string } }
      const duplicate = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-alpha",
          launch_token: secondTokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(duplicate.status).toBe(409)
      expect(backend.requests).toHaveLength(1)

      const betaTokenResponse = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-beta", confirmed: true }),
      })
      const betaTokenBody = (await betaTokenResponse.json()) as { data: { token: string } }
      const concurrency = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-beta",
          launch_token: betaTokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(concurrency.status).toBe(409)
      expect(backend.requests).toHaveLength(1)

      const stopped = await fetch(
        `${origin}/api/v1/capture/sessions/${launchedBody.data.id}/stop`,
        {
          method: "POST",
          headers: headers(origin),
          body: "{}",
        },
      )
      expect(stopped.status).toBe(200)
      const stoppedBody = (await stopped.json()) as { data: { status: string } }
      expect(stoppedBody.data.status).toBe("stopped")
      expect(backend.processes[0]?.signals).toEqual(["SIGTERM"])
      expect(backend.processes[0]?.cleanupCalls).toBe(1)

      const stopAgain = await fetch(
        `${origin}/api/v1/capture/sessions/${launchedBody.data.id}/stop`,
        { method: "POST", headers: headers(origin), body: "{}" },
      )
      expect(stopAgain.status).toBe(404)
    } finally {
      handle.close()
    }
  })

  test("rejects capture routes when the workbench is not local", async () => {
    const root = await createRepository()
    const [runtime, runtimeError] = await AnalysisRuntime.create(root)
    expect(runtimeError).toBeNull()
    if (runtime === null) return
    try {
      const router = new CaptureApiRouter(runtime, null)
      const response = await router.handle(
        new Request("http://127.0.0.1:4173/api/v1/projects/project/capture/launch-token", {
          method: "POST",
        }),
        ["api", "v1", "projects", "project", "capture", "launch-token"],
      )
      expect(response[1]?.status).toBe(403)
      expect(response[1]?.message).toContain("local workbench")
    } finally {
      runtime.close()
    }
  })
})
