import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import {
  RuntimeSandboxOutputBuffer,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "../src/runtime"
import { WorkbenchServer } from "../src/workbench"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixture = join(import.meta.dir, "fixtures", "repositories", "runtime-link-basic")

class LinkTestProcess implements RuntimeSandboxProcess {
  readonly pid = 6262
  readonly output: RuntimeSandboxOutputBuffer
  readonly exited: Promise<number>
  readonly writtenInputs: string[] = []
  private resolveExit: (exitCode: number) => void = () => undefined
  private outputController: ReadableStreamDefaultController<Uint8Array> | null = null

  constructor(
    private readonly mapEndpoint: (host: string, port: number) => { host: string; port: number },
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

  async stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    this.resolveExit(0)
    this.outputController?.close()
    return ok(true)
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }
}

class LinkTestBackend implements RuntimeSandboxBackend {
  readonly processes: LinkTestProcess[] = []
  capabilities: RuntimeSandboxCapabilities = {
    backend: "fake-sandbox",
    platform: "test",
    filesystems: ["read-only", "copy"],
    network_allowlist: true,
    readiness: ["log", "tcp", "http"],
    limits: { cpu: true, memory: true, wall_clock: true },
  }

  constructor(
    private readonly mapEndpoint: (host: string, port: number) => { host: string; port: number },
  ) {}

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return ok(this.capabilities)
  }

  async start(
    _request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    const process = new LinkTestProcess(this.mapEndpoint)
    this.processes.push(process)
    return ok(process)
  }
}

function scenario(): Record<string, unknown> {
  return {
    id: "SCN-link-http",
    name: "link http scenario",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "http", target: "http://127.0.0.1:3000/health", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["http"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
    },
  }
}

function headers(origin: string, token = "test-token"): Record<string, string> {
  return {
    "content-type": "application/json",
    origin,
    "x-csrf-token": token,
  }
}

async function analyzedRepository(): Promise<{ root: string; snapshotId: string }> {
  const root = await mkdtemp(join(tmpdir(), "capture-link-"))
  await cp(fixture, root, { recursive: true })
  await writeFile(
    join(root, "spec-framework.json"),
    JSON.stringify({ version: 2, runtime: { scenarios: [scenario()] } }),
  )
  execFileSync("git", ["init"], { cwd: root, stdio: "ignore" })
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: root })
  execFileSync("git", ["add", "."], { cwd: root })
  execFileSync("git", ["commit", "-m", "initial"], { cwd: root, stdio: "ignore" })
  const [runtime, runtimeError] = await AnalysisRuntime.create(root)
  expect(runtimeError).toBeNull()
  if (runtime === null) throw new Error("analysis runtime unavailable")
  const project = runtime.currentProject()
  if (project === null) throw new Error("project unavailable")
  const [job] = runtime.jobs.start(project)
  if (job === null) throw new Error("analysis job unavailable")
  for (let attempt = 0; attempt < 200; attempt++) {
    const current = runtime.jobs.get(job.id)
    if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) break
    await Bun.sleep(50)
  }
  const snapshot = runtime.latest(project)
  runtime.close()
  if (snapshot === null) throw new Error("snapshot unavailable")
  return { root, snapshotId: snapshot.id }
}

describe("workbench capture static linkage", () => {
  test("links persisted HTTP observations to the analyzed snapshot and exposes static context", async () => {
    const { root, snapshotId } = await analyzedRepository()
    const requestedPaths: string[] = []
    const target = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        requestedPaths.push(new URL(request.url).pathname)
        return new Response("ok", { status: 200 })
      },
    })
    const serverPort = target.port
    if (serverPort === undefined) {
      target.stop(true)
      return
    }
    const backend = new LinkTestBackend((host, port) =>
      port === 3000 ? { host, port: serverPort } : { host, port },
    )
    const server = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
      captureBackend: backend,
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) {
      target.stop(true)
      return
    }
    const origin = handle.url
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const launchPath = `${origin}/api/v1/projects/${project.data.id}/capture`
      const tokenResponse = await fetch(`${launchPath}/launch-token`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ scenario_id: "SCN-link-http", confirmed: true }),
      })
      const tokenBody = (await tokenResponse.json()) as { data: { token: string } }
      const launched = await fetch(`${launchPath}/sessions`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          scenario_id: "SCN-link-http",
          launch_token: tokenBody.data.token,
          confirmed: true,
        }),
      })
      expect(launched.status).toBe(201)
      const launchedBody = (await launched.json()) as { data: { id: string } }
      const sessionId = launchedBody.data.id

      const input = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          adapter: "http",
          request: {
            method: "GET",
            url: "http://127.0.0.1:3000/orders/42?token=query-secret",
          },
        }),
      })
      expect(input.status).toBe(201)
      const inputBody = (await input.json()) as {
        data: {
          id: string
          steps: Array<{
            kind: string
            ref: string | null
            linked: boolean
            unknown_reason: string | null
          }>
          unknowns: string[]
          result: { status: string; summary: string }
        }
      }
      expect(requestedPaths.at(-1)).toBe("/orders/42")
      expect(inputBody.data.steps).toHaveLength(2)
      expect(inputBody.data.steps.map((step) => [step.kind, step.linked, step.ref])).toEqual([
        ["call", true, "SYM-src/http.ts#registerOrders"],
        ["result", true, "SYM-src/http.ts#registerOrders"],
      ])
      expect(inputBody.data.steps.every((step) => step.unknown_reason === null)).toBe(true)
      expect(inputBody.data.unknowns).toEqual([
        "static entry-point linkage does not prove internal callable execution was observed",
      ])
      expect(inputBody.data.result).toEqual({ status: "ok", summary: "HTTP 200" })
      expect(JSON.stringify(inputBody)).not.toContain("query-secret")

      const unmatched = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/inputs`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({
          adapter: "http",
          request: {
            method: "GET",
            url: "http://127.0.0.1:3000/missing/token=path-secret",
          },
        }),
      })
      expect(unmatched.status).toBe(201)
      const unmatchedBody = (await unmatched.json()) as {
        data: {
          id: string
          input: { summary: string }
          steps: Array<{
            kind: string
            linked: boolean
            ref: string | null
            unknown_reason: string | null
          }>
          unknowns: string[]
        }
      }
      expect(unmatchedBody.data.input.summary).toBe("GET /missing/[REDACTED]")
      expect(unmatchedBody.data.steps[0]).toMatchObject({
        kind: "call",
        linked: false,
        ref: null,
        unknown_reason: "no static http route matches GET /missing/[REDACTED]",
      })
      expect(unmatchedBody.data.unknowns).toContain(
        "no static http route matches GET /missing/[REDACTED]",
      )
      expect(JSON.stringify(unmatchedBody)).not.toContain("path-secret")
      const persistedText = await readFile(
        join(root, ".spec", "runtime", "SCN-link-http", sessionId, "observations.ndjson"),
        "utf8",
      )
      expect(persistedText).not.toContain("path-secret")
      expect(persistedText).not.toContain("query-secret")

      const detailResponse = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}`)
      expect(detailResponse.status).toBe(200)
      const detail = (await detailResponse.json()) as {
        data: {
          session: { binding: { snapshot_id: string } } | null
          observations: Array<{ id: string; steps: Array<{ ref: string | null; linked: boolean }> }>
          findings: Array<{
            id: string
            rule_id: string
            category: string
            family: string
            title: string
            severity: string
            scope: Record<string, string | null>
            affected_ids: string[]
            evidence: Array<{ ref: string | null; anchor: unknown; note: string }>
            explanation: string
            recommendation: string
            confidence: string
            unknowns: string[]
            comparative: unknown
          }>
          links: Array<{
            observation_id: string
            ref: string
            entry_point_ids: string[]
            entry_point_labels: string[]
            component_ids: string[]
            component_labels: string[]
            flow_ids: string[]
            lineage_path_ids: string[]
            boundary_crossing_ids: string[]
          }>
        }
      }
      expect(detail.data.session?.binding.snapshot_id).toBe(snapshotId)
      expect(detail.data.observations[0]?.id).toBe(inputBody.data.id)
      expect(detail.data.links).toEqual([
        {
          observation_id: inputBody.data.id,
          ref: "SYM-src/http.ts#registerOrders",
          entry_point_ids: [
            "ENTRY-http-src/http.ts#get:/orders/:id",
            "ENTRY-library_api-SYM-src/http.ts#registerOrders",
          ],
          entry_point_labels: ["GET /orders/:id", "registerOrders"],
          component_ids: detail.data.links[0]?.component_ids ?? [],
          component_labels: ["Orders endpoint"],
          flow_ids: [
            "FLOW-ENTRY-http-src/http.ts#get:/orders/:id",
            "FLOW-ENTRY-library_api-SYM-src/http.ts#registerOrders",
          ],
          lineage_path_ids: [],
          boundary_crossing_ids: [],
        },
      ])
      expect(detail.data.links[0]?.component_ids).toHaveLength(1)
      expect(detail.data.links[0]?.component_ids[0]).toStartWith("CMP-")
      expect(detail.data.observations.map((observation) => observation.id)).toEqual([
        inputBody.data.id,
        unmatchedBody.data.id,
      ])
      expect(detail.data.findings).toHaveLength(1)
      const finding = detail.data.findings[0]
      expect(finding).toBeDefined()
      if (finding === undefined) return
      expect(finding.id).toStartWith("FIND-REV-004-")
      expect(finding.rule_id).toBe("REV-004")
      expect(finding.category).toBe("runtime_unexpected_path")
      expect(finding.family).toBe("deterministic")
      expect(finding.title).toBe("Unexpected runtime path")
      expect(finding.severity).toBe("warning")
      expect(finding.scope).toEqual({
        entry_point_id: null,
        component_id: null,
        symbol_id: null,
        lineage_path_id: null,
        scenario_id: "SCN-link-http",
        session_id: sessionId,
      })
      expect(finding.affected_ids).toEqual([unmatchedBody.data.id])
      expect(finding.evidence).toEqual([
        {
          ref: unmatchedBody.data.id,
          anchor: null,
          note: "no static http route matches GET /missing/[REDACTED]",
        },
      ])
      expect(finding.explanation).toContain("Observed HTTP input GET /missing/[REDACTED]")
      expect(finding.recommendation).toContain("Add an explicit static entry point")
      expect(finding.confidence).toBe("inferred")
      expect(finding.unknowns).toEqual([
        "Runtime evidence covers only the declared capture scenario and session; unobserved behavior remains inferred or unknown.",
        "Static analysis may not detect dynamically registered entry points.",
      ])
      expect(finding.comparative).toBeNull()

      const stopped = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/stop`, {
        method: "POST",
        headers: headers(origin),
        body: "{}",
      })
      expect(stopped.status).toBe(200)
      const promoted = await fetch(`${origin}/api/v1/capture/sessions/${sessionId}/promote`, {
        method: "POST",
        headers: headers(origin),
        body: JSON.stringify({ confirmed: true }),
      })
      expect(promoted.status).toBe(200)
      const promotedBody = (await promoted.json()) as {
        data: { links: unknown[]; findings: unknown[] }
      }
      expect(promotedBody.data.links).toEqual(detail.data.links)
      expect(promotedBody.data.findings).toEqual(detail.data.findings)
    } finally {
      handle.close()
      target.stop(true)
    }
  }, 30000)
})
