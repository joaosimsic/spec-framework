import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import {
  RuntimeCaptureStore,
  RuntimeSandboxOutputBuffer,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "../src/runtime"
import { WorkbenchCaptureLaunchAuthority } from "../src/workbench/capture-launch-authority"
import { WorkbenchServer } from "../src/workbench"
import { CaptureApiRouter } from "../src/workbench/api/capture-router"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

class LaunchTestProcess implements RuntimeSandboxProcess {
  readonly pid = 5151
  readonly output: RuntimeSandboxOutputBuffer
  readonly exited: Promise<number>
  readonly signals: string[] = []
  readonly writtenInputs: string[] = []
  cleanupCalls = 0
  private resolveExit: (exitCode: number) => void = () => undefined
  private finished = false
  private outputController: ReadableStreamDefaultController<Uint8Array> | null = null

  constructor(
    private readonly mapEndpoint: (host: string, port: number) => { host: string; port: number } = (
      host,
      port,
    ) => ({ host, port }),
  ) {
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.outputController = controller
        controller.enqueue(new TextEncoder().encode("READY\n"))
      },
    })
    this.output = new RuntimeSandboxOutputBuffer(stream, null)
    this.exited = new Promise((resolve) => {
      this.resolveExit = resolve
    })
  }

  finish(exitCode = 0): void {
    if (this.finished) return
    this.finished = true
    this.resolveExit(exitCode)
    this.outputController?.close()
  }

  async writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.writtenInputs.push(value)
    return ok(true)
  }

  async closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return this.mapEndpoint(host, port)
  }

  async stop(signal: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.signals.push(signal)
    this.finish(0)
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
  endpointMapper: (host: string, port: number) => { host: string; port: number } = (
    host,
    port,
  ) => ({ host, port })
  capabilities: RuntimeSandboxCapabilities = {
    backend: "fake-sandbox",
    platform: "test",
    filesystems: ["read-only", "copy"],
    network_allowlist: false,
    readiness: ["log"],
    limits: { cpu: true, memory: true, wall_clock: true },
  }

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return ok(this.capabilities)
  }

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    this.requests.push(request)
    const process = new LaunchTestProcess(this.endpointMapper)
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
      runtime: {
        scenarios: [scenario("SCN-alpha"), scenario("SCN-beta"), scenario("SCN-gamma")],
      },
    }),
  )
  return root
}

async function pollSessionDetail(
  origin: string,
  sessionId: string,
): Promise<{ session: { status: string } | null } | null> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const response = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}`)
    if (response.status === 200) {
      const body = (await response.json()) as { data: { session: { status: string } | null } }
      if (body.data.session?.status !== "active") return body.data
    }
    await Bun.sleep(5)
  }
  return null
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
  test("lists declared runnable scenarios without coverage entries", async () => {
    const root = await createRepository()
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({
        version: 2,
        runtime: {
          scenarios: [
            scenario("SCN-alpha"),
            { id: "SCN-coverage", coverage: "coverage/lcov.info" },
            scenario("SCN-beta"),
          ],
        },
      }),
    )
    const server = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: new LaunchTestBackend(),
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const listed = await fetch(`${origin}/api/v1/projects/${project.data.id}/capture/scenarios`)
      expect(listed.status).toBe(200)
      const body = (await listed.json()) as {
        data: Array<{ id: string; adapters: string[]; sandbox: { limits: { memory_mb: number } } }>
      }
      expect(body.data.map((item) => item.id)).toEqual(["SCN-alpha", "SCN-beta"])
      expect(body.data[0]).toMatchObject({
        id: "SCN-alpha",
        adapters: ["cli"],
        sandbox: { limits: { memory_mb: 512 } },
      })
      const missing = await fetch(`${origin}/api/v1/projects/PROJ-missing/capture/scenarios`)
      expect(missing.status).toBe(404)
    } finally {
      handle.close()
    }
  })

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
      captureSnapshot: () => ({
        commit: "a1b2c3d",
        snapshot_id: "SNAP-test",
        analyzer_version: "2",
      }),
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

  test("persists artifacts, accepts CLI inputs, lists sessions, and handles terminal states", async () => {
    const root = await createRepository()
    const backend = new LaunchTestBackend()
    const snapshot = {
      commit: "a1b2c3d",
      snapshot_id: "SNAP-test",
      analyzer_version: "2",
    }
    const server = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: backend,
      launchEnvironment: { PUBLIC: "visible", SECRET: "hidden" },
      captureSnapshot: () => snapshot,
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url
    const store = new RuntimeCaptureStore(root)
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const launchPath = `${origin}/api/v1/projects/${project.data.id}/capture`

      const launchSession = async (scenarioId: string) => {
        const tokenResponse = await fetch(`${launchPath}/launch-token`, {
          method: "POST",
          headers: headers(origin),
          body: JSON.stringify({ scenario_id: scenarioId, confirmed: true }),
        })
        const tokenBody = (await tokenResponse.json()) as { data: { token: string } }
        const launched = await fetch(`${launchPath}/sessions`, {
          method: "POST",
          headers: headers(origin),
          body: JSON.stringify({
            scenario_id: scenarioId,
            launch_token: tokenBody.data.token,
            confirmed: true,
          }),
        })
        return (await launched.json()) as { data: { id: string } }
      }

      const launched = await launchSession("SCN-alpha")
      const sessionId = launched.data.id
      const initial = await store.readLocal("SCN-alpha", sessionId, {
        scenario: scenario("SCN-alpha") as never,
        current: snapshot,
      })
      expect(initial[1]).toBeNull()
      expect(initial[0]?.session.status).toBe("active")
      expect(initial[0]?.observations).toHaveLength(0)
      expect(initial[0]?.staleness).toBe("current")

      const firstInput = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "cli", input: "status --token hunter2" }),
      })
      expect(firstInput.status).toBe(201)
      const firstBody = (await firstInput.json()) as {
        data: {
          id: string
          sequence: number
          input: { adapter: string; summary: string; hash: string }
          steps: Array<{ linked: boolean; ref: string | null; unknown_reason: string | null }>
          result: { status: string }
          redactions: string[]
        }
      }
      expect(firstBody.data.id).toStartWith("OBS-")
      expect(firstBody.data.sequence).toBe(1)
      expect(firstBody.data.input.adapter).toBe("cli")
      expect(firstBody.data.input.summary).toBe("CLI input")
      expect(firstBody.data.steps[0]?.linked).toBe(false)
      expect(firstBody.data.steps[0]?.ref).toBeNull()
      expect(firstBody.data.steps[0]?.unknown_reason).not.toBeNull()
      expect(firstBody.data.result.status).toBe("unknown")
      expect(firstBody.data.redactions).toContain("cli-input")
      expect(JSON.stringify(firstBody)).not.toContain("hunter2")

      const secondInput = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "cli", input: "second" }),
      })
      expect(secondInput.status).toBe(201)
      const secondBody = (await secondInput.json()) as { data: { sequence: number } }
      expect(secondBody.data.sequence).toBe(2)
      expect(backend.processes[0]?.writtenInputs).toEqual(["status --token hunter2\n", "second\n"])

      const unsupported = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "http", input: "GET /" }),
      })
      expect(unsupported.status).toBe(400)

      const directory = join(root, ".spec", "runtime", "SCN-alpha", sessionId)
      const observationsText = await readFile(join(directory, "observations.ndjson"), "utf8")
      const sessionText = await readFile(join(directory, "session.json"), "utf8")
      expect(observationsText).not.toContain("hunter2")
      expect(observationsText).not.toContain("status --token")
      expect(sessionText).not.toContain("hunter2")
      const persisted = await store.readLocal("SCN-alpha", sessionId, { current: snapshot })
      expect(persisted[0]?.observations).toHaveLength(2)
      expect(persisted[0]?.manifest.hash_chain).toHaveLength(2)

      const listed = await fetch(`${launchPath}/sessions`)
      expect(listed.status).toBe(200)
      const listedBody = (await listed.json()) as {
        data: Array<{
          id: string
          status: string
          integrity: string
          staleness: string
          observation_count: number
        }>
      }
      const listedSession = listedBody.data.find((entry) => entry.id === sessionId)
      expect(listedSession).toMatchObject({
        status: "active",
        integrity: "valid",
        staleness: "current",
        observation_count: 2,
      })

      const detail = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}`)
      expect(detail.status).toBe(200)
      const detailBody = (await detail.json()) as {
        data: {
          integrity: string
          session: { status: string }
          observations: Array<{ sequence: number }>
          manifest: { hash_chain: unknown[] }
        }
      }
      expect(detailBody.data.integrity).toBe("valid")
      expect(detailBody.data.session.status).toBe("active")
      expect(detailBody.data.observations).toHaveLength(2)
      expect(detailBody.data.manifest.hash_chain).toHaveLength(2)

      const activePromotion = await fetch(
        `${origin}/api/v1/capture/sessions/${sessionId}/promote`,
        {
          method: "POST",
          headers: headers(origin),
          body: JSON.stringify({ confirmed: true }),
        },
      )
      expect(activePromotion.status).toBe(409)

      const stopped = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/stop`, {
        method: "POST",
        headers: headers(origin),
        body: "{}",
      })
      expect(stopped.status).toBe(200)
      const stoppedArtifact = await store.readLocal("SCN-alpha", sessionId, { current: snapshot })
      expect(stoppedArtifact[0]?.session.status).toBe("stopped")
      expect(stoppedArtifact[0]?.observations).toHaveLength(2)

      const unconfirmedPromotion = await fetch(
        `${origin}/api/v1/capture/sessions/${sessionId}/promote`,
        { method: "POST", headers: headers(origin), body: "{}" },
      )
      expect(unconfirmedPromotion.status).toBe(400)
      const promotedResponse = await fetch(
        `${origin}/api/v1/capture/sessions/${sessionId}/promote`,
        {
          method: "POST",
          headers: headers(origin),
          body: JSON.stringify({ confirmed: true }),
        },
      )
      expect(promotedResponse.status).toBe(200)
      const promotedBody = (await promotedResponse.json()) as {
        data: {
          id: string
          scenario_id: string
          session: { status: string }
          observations: Array<{ id: string }>
        }
      }
      expect(promotedBody.data.id).toBe(sessionId)
      expect(promotedBody.data.scenario_id).toBe("SCN-alpha")
      expect(promotedBody.data.session.status).toBe("stopped")
      expect(promotedBody.data.observations).toHaveLength(2)
      await readFile(join(root, "scenarios", "SCN-alpha", "manifest.json"), "utf8")
      const replayed = await store.replayPromoted("SCN-alpha", { current: snapshot })
      expect(replayed[1]).toBeNull()
      expect(replayed[0]?.observations).toHaveLength(2)
      const duplicatePromotion = await fetch(
        `${origin}/api/v1/capture/sessions/${sessionId}/promote`,
        {
          method: "POST",
          headers: headers(origin),
          body: JSON.stringify({ confirmed: true }),
        },
      )
      expect(duplicatePromotion.status).toBe(409)

      const afterStop = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "cli", input: "late" }),
      })
      expect(afterStop.status).toBe(404)

      const beta = await launchSession("SCN-beta")
      backend.processes[1]?.finish(0)
      const betaDetail = await pollSessionDetail(origin, beta.data.id)
      expect(betaDetail?.session?.status).toBe("completed")
      const betaArtifact = await store.readLocal("SCN-beta", beta.data.id, { current: snapshot })
      expect(betaArtifact[0]?.session.status).toBe("completed")

      const gamma = await launchSession("SCN-gamma")
      backend.processes[2]?.finish(1)
      const gammaDetail = await pollSessionDetail(origin, gamma.data.id)
      expect(gammaDetail?.session?.status).toBe("failed")

      await writeFile(join(directory, "observations.ndjson"), "tampered\n")
      const tamperedList = await fetch(`${launchPath}/sessions`)
      const tamperedListBody = (await tamperedList.json()) as {
        data: Array<{ id: string; integrity: string; observation_count: number; reasons: string[] }>
      }
      const tamperedEntry = tamperedListBody.data.find((entry) => entry.id === sessionId)
      expect(tamperedEntry?.integrity).toBe("tampered")
      expect(tamperedEntry?.observation_count).toBe(0)
      expect(tamperedEntry?.reasons.length).toBeGreaterThan(0)
      const tamperedDetail = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}`)
      const tamperedBody = (await tamperedDetail.json()) as {
        data: { integrity: string; session: unknown; observations: unknown[]; manifest: unknown }
      }
      expect(tamperedBody.data.integrity).toBe("tampered")
      expect(tamperedBody.data.session).toBeNull()
      expect(tamperedBody.data.observations).toEqual([])
      expect(tamperedBody.data.manifest).toBeNull()
    } finally {
      handle.close()
    }
  })

  test("accepts composed HTTP inputs through the session artifact pipeline", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        await request.text()
        return new Response("http-response-secret", { status: 201 })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    const root = await mkdtemp(join(tmpdir(), "capture-http-"))
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({
        version: 2,
        runtime: {
          scenarios: [
            {
              ...scenario("SCN-http"),
              adapters: ["http"],
              readiness: {
                kind: "http",
                target: "http://127.0.0.1:3000/health",
                timeout_ms: 1000,
              },
            },
          ],
        },
      }),
    )
    const backend = new LaunchTestBackend()
    backend.capabilities = {
      ...backend.capabilities,
      network_allowlist: true,
      readiness: ["log", "tcp", "http"],
    }
    backend.endpointMapper = (host, port) =>
      port === 3000 ? { host, port: serverPort } : { host, port }
    const snapshot = {
      commit: "a1b2c3d",
      snapshot_id: "SNAP-test",
      analyzer_version: "2",
    }
    const workbench = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: backend,
      captureSnapshot: () => snapshot,
    })
    const [handle, startError] = await workbench.start()
    expect(startError).toBeNull()
    if (handle === null) {
      server.stop(true)
      return
    }
    const origin = handle.url
    const store = new RuntimeCaptureStore(root)
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const launchPath = `${origin}/api/v1/projects/${project.data.id}/capture`
      const tokenResponse = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-http", confirmed: true }),
      })
      const tokenBody = (await tokenResponse.json()) as { data: { token: string } }
      const launched = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-http",
          launch_token: tokenBody.data.token,
          confirmed: true,
        }),
      })
      const launchedBody = (await launched.json()) as { data: { id: string } }
      expect(launched.status).toBe(201)
      const sessionId = launchedBody.data.id

      const inputResponse = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          adapter: "http",
          request: {
            method: "POST",
            url: "http://127.0.0.1:3000/orders?token=query-secret",
            headers: { Authorization: "Bearer header-secret" },
            body: "body-secret",
          },
        }),
      })
      expect(inputResponse.status).toBe(201)
      const observationBody = (await inputResponse.json()) as {
        data: {
          input: { adapter: string; summary: string }
          result: { status: string; summary: string }
          redactions: string[]
        }
      }
      expect(observationBody.data.input.adapter).toBe("http")
      expect(observationBody.data.input.summary).toBe("POST /orders")
      expect(observationBody.data.result).toEqual({ status: "ok", summary: "HTTP 201" })
      expect(observationBody.data.redactions).toContain("http-request-body")
      expect(JSON.stringify(observationBody)).not.toContain("secret")
      const observationsText = await readFile(
        join(root, ".spec", "runtime", "SCN-http", sessionId, "observations.ndjson"),
        "utf8",
      )
      for (const secret of [
        "query-secret",
        "header-secret",
        "body-secret",
        "http-response-secret",
      ]) {
        expect(observationsText).not.toContain(secret)
      }
      const persisted = await store.readLocal("SCN-http", sessionId, { current: snapshot })
      expect(persisted[0]?.observations).toHaveLength(1)

      const invalidShape = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "http", input: "GET /" }),
      })
      expect(invalidShape.status).toBe(400)
      const invalidRequest = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "http", request: { method: "GET" } }),
      })
      expect(invalidRequest.status).toBe(400)

      const stopped = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/stop`, {
        method: "POST",
        headers: headers(origin),
        body: "{}",
      })
      expect(stopped.status).toBe(200)
    } finally {
      handle.close()
      server.stop(true)
    }
  })

  test("accepts composed queue events through the session artifact pipeline", async () => {
    const root = await mkdtemp(join(tmpdir(), "capture-queue-"))
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({
        version: 2,
        runtime: {
          scenarios: [{ ...scenario("SCN-queue"), adapters: ["queue"] }],
        },
      }),
    )
    const backend = new LaunchTestBackend()
    const snapshot = {
      commit: "a1b2c3d",
      snapshot_id: "SNAP-test",
      analyzer_version: "2",
    }
    const workbench = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: backend,
      captureSnapshot: () => snapshot,
    })
    const [handle, startError] = await workbench.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url
    const store = new RuntimeCaptureStore(root)
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const launchPath = `${origin}/api/v1/projects/${project.data.id}/capture`
      const tokenResponse = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-queue", confirmed: true }),
      })
      const tokenBody = (await tokenResponse.json()) as { data: { token: string } }
      const launched = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-queue",
          launch_token: tokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(launched.status).toBe(201)
      const launchedBody = (await launched.json()) as { data: { id: string } }
      const sessionId = launchedBody.data.id

      const inputResponse = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          adapter: "queue",
          event: {
            topic: "orders.created",
            headers: { authorization: "Bearer header-secret" },
            body: "body-secret",
          },
        }),
      })
      expect(inputResponse.status).toBe(201)
      const observationBody = (await inputResponse.json()) as {
        data: {
          input: { adapter: string; summary: string }
          result: { status: string; summary: string }
          redactions: string[]
        }
      }
      expect(observationBody.data.input).toMatchObject({
        adapter: "queue",
        summary: "Event orders.created",
      })
      expect(observationBody.data.result).toEqual({
        status: "unknown",
        summary: "Queue event delivered; worker outcome is not observable",
      })
      expect(observationBody.data.redactions).toEqual([
        "queue-event-headers",
        "queue-event-body",
        "environment-values",
      ])
      expect(JSON.stringify(observationBody)).not.toContain("secret")
      const wire = backend.processes[0]?.writtenInputs[0] ?? ""
      expect(JSON.parse(wire)).toEqual({
        version: 1,
        kind: "queue.event",
        topic: "orders.created",
        headers: { authorization: "Bearer header-secret" },
        body: "body-secret",
      })
      const observationsText = await readFile(
        join(root, ".spec", "runtime", "SCN-queue", sessionId, "observations.ndjson"),
        "utf8",
      )
      for (const secret of ["header-secret", "body-secret", "authorization"]) {
        expect(observationsText).not.toContain(secret)
      }
      const persisted = await store.readLocal("SCN-queue", sessionId, { current: snapshot })
      expect(persisted[0]?.observations).toHaveLength(1)

      const legacyShape = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "queue", input: "orders.created" }),
      })
      expect(legacyShape.status).toBe(400)
      const invalidEvent = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ adapter: "queue", event: { topic: "" } }),
      })
      expect(invalidEvent.status).toBe(400)

      const stopped = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/stop`, {
        method: "POST",
        headers: headers(origin),
        body: "{}",
      })
      expect(stopped.status).toBe(200)
    } finally {
      handle.close()
    }
  })

  test("requires an analysis snapshot before launching capture", async () => {
    const root = await createRepository()
    const server = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: new LaunchTestBackend(),
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const launchPath = `${origin}/api/v1/projects/${project.data.id}/capture`
      const tokenResponse = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-alpha", confirmed: true }),
      })
      const tokenBody = (await tokenResponse.json()) as { data: { token: string } }
      const launched = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-alpha",
          launch_token: tokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(launched.status).toBe(409)
      expect(((await launched.json()) as { error: { message: string } }).error.message).toContain(
        "snapshot",
      )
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
