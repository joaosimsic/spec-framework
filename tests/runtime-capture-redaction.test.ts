import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import {
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureRedactor,
  RuntimeCaptureStore,
  RuntimeSandboxOutputBuffer,
  RuntimeSandboxRunner,
  type RuntimeCaptureScenario,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "../src/runtime"
import { WorkbenchCaptureSession } from "../src/workbench/runtime-capture-session"

const allowedEnvironmentName = "PUBLIC_TOKEN"
const blockedEnvironmentName = "BLOCKED_SECRET_NAME"
const allowedEnvironmentValue = "allowed-environment-value-sentinel-4c2a"
const blockedEnvironmentValue = "blocked-environment-value-sentinel-9d7e"
const cliInputSentinel = "cli-input-sentinel-1a8b"
const cliOutputSentinel = "cli-output-sentinel-2c9d"
const queueHeaderSentinel = "queue-header-sentinel-3e7a"
const queueBodySentinel = "queue-body-sentinel-5f2c"
const queueOutputSentinel = "queue-output-sentinel-6b4e"
const httpQuerySentinel = "http-query-sentinel-7d1f"
const httpHeaderSentinel = "http-header-sentinel-8a3b"
const httpRequestBodySentinel = "http-request-body-sentinel-0c5d"
const httpResponseBodySentinel = "http-response-body-sentinel-4e9a"
const httpResponseHeaderSentinel = "http-response-header-sentinel-2b6c"

const allSentinels = [
  allowedEnvironmentValue,
  blockedEnvironmentValue,
  blockedEnvironmentName,
  cliInputSentinel,
  cliOutputSentinel,
  queueHeaderSentinel,
  queueBodySentinel,
  queueOutputSentinel,
  httpQuerySentinel,
  httpHeaderSentinel,
  httpRequestBodySentinel,
  httpResponseBodySentinel,
  httpResponseHeaderSentinel,
]

class RedactionTestProcess implements RuntimeSandboxProcess {
  readonly pid = 2468
  readonly output: RuntimeSandboxOutputBuffer
  readonly exited: Promise<number>
  readonly writtenInputs: string[] = []
  private resolveExit: (exitCode: number) => void = () => undefined
  private finished = false
  private outputController: ReadableStreamDefaultController<Uint8Array> | null = null

  constructor(
    private readonly outputsToEmit: string[],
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
    const nextOutput = this.outputsToEmit.shift()
    if (nextOutput !== undefined) {
      this.outputController?.enqueue(new TextEncoder().encode(nextOutput))
    }
    return ok(true)
  }

  closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return this.mapEndpoint(host, port)
  }

  async stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    this.finish(0)
    return ok(true)
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }

  private finish(exitCode: number): void {
    if (this.finished) return
    this.finished = true
    this.resolveExit(exitCode)
    this.outputController?.close()
  }
}

class RedactionTestBackend implements RuntimeSandboxBackend {
  readonly requests: RuntimeSandboxLaunchRequest[] = []
  readonly processes: RedactionTestProcess[] = []

  constructor(
    private readonly outputsToEmit: string[],
    private readonly mapEndpoint: (host: string, port: number) => { host: string; port: number },
  ) {}

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return ok({
      backend: "redaction-test-sandbox",
      platform: "test",
      filesystems: ["read-only", "copy"],
      network_allowlist: false,
      readiness: ["tcp", "log"],
      limits: { cpu: true, memory: true, wall_clock: true },
    })
  }

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    this.requests.push(request)
    const process = new RedactionTestProcess(this.outputsToEmit, this.mapEndpoint)
    this.processes.push(process)
    return ok(process)
  }
}

function scenario(): RuntimeCaptureScenario {
  return {
    id: "SCN-redaction-smoke",
    name: "redaction smoke",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [allowedEnvironmentName],
    readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 3000 },
    stop: { signal: "SIGTERM", timeout_ms: 500 },
    adapters: ["cli", "queue", "http"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 10000 },
    },
  }
}

describe("runtime capture environment and sink-payload redaction", () => {
  test("keeps raw sandbox output text out of the output slice boundary", async () => {
    const controllerHolder: {
      current: ReadableStreamDefaultController<Uint8Array> | null
    } = { current: null }
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controllerHolder.current = controller
      },
    })
    const buffer = new RuntimeSandboxOutputBuffer(stream, null)
    const outputText = `stdout ${cliOutputSentinel}\n`
    controllerHolder.current?.enqueue(new TextEncoder().encode(outputText))
    const slice = await buffer.waitForOutput(0, 1000)
    expect(slice.stdoutCharacters).toBe(outputText.length)
    expect(slice.sinkPayloadSummary).toBe(RuntimeCaptureRedactor.sinkPayload(outputText))
    expect(JSON.stringify(slice)).not.toContain(cliOutputSentinel)
    controllerHolder.current?.close()
  })

  test("redacts environment values and sink payloads through launch, inputs, stop, and promotion", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response(httpResponseBodySentinel, {
          status: 201,
          headers: { "x-sink-secret": httpResponseHeaderSentinel },
        })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const root = await mkdtemp(join(tmpdir(), "runtime-capture-redaction-"))
      const scenarioValue = scenario()
      const backend = new RedactionTestBackend(
        [`${cliOutputSentinel}\n`, `${queueOutputSentinel}\n`],
        (host, port) => (port === 3000 ? { host, port: serverPort } : { host, port }),
      )
      const runner = new RuntimeSandboxRunner(backend)
      const started = await runner.start({
        scenario: scenarioValue,
        repositoryRoot: root,
        environment: {
          [allowedEnvironmentName]: allowedEnvironmentValue,
          [blockedEnvironmentName]: blockedEnvironmentValue,
        },
      })
      expect(started[1]).toBeNull()
      if (started[0] === null) return
      expect(backend.requests[0]?.environment).toEqual({
        [allowedEnvironmentName]: allowedEnvironmentValue,
      })

      const store = new RuntimeCaptureStore(root)
      const sessionId = RuntimeCaptureIdentity.session(scenarioValue.id, "redaction-seed")
      const created = await WorkbenchCaptureSession.create({
        scenario: scenarioValue,
        snapshot: { commit: "a1b2c3d", snapshot_id: "SNAP-1", analyzer_version: "2" },
        sessionId,
        execution: started[0],
        store,
        now: () => 1700000000000,
      })
      expect(created[1]).toBeNull()
      if (created[0] === null) return
      const session = created[0]

      const cliInput = await session.recordInput({
        adapter: "cli",
        input: `run ${cliInputSentinel}`,
      })
      expect(cliInput[1]).toBeNull()
      if (cliInput[0] === null) return
      expect(cliInput[0].redactions).toContain("environment-values")
      expect(cliInput[0].redactions).toContain("sandbox-output")
      expect(cliInput[0].redactions).toContain("sink-payload")
      expect(JSON.stringify(cliInput[0])).not.toContain(cliOutputSentinel)
      expect(JSON.stringify(cliInput[0])).not.toContain(allowedEnvironmentValue)

      const queueInput = await session.recordInput({
        adapter: "queue",
        event: {
          topic: "orders.created",
          headers: { authorization: `Bearer ${queueHeaderSentinel}` },
          body: queueBodySentinel,
        },
      })
      expect(queueInput[1]).toBeNull()
      if (queueInput[0] === null) return
      expect(queueInput[0].redactions).toContain("environment-values")
      expect(queueInput[0].redactions).toContain("sink-payload")
      expect(JSON.stringify(queueInput[0])).not.toContain(queueOutputSentinel)
      expect(JSON.stringify(queueInput[0])).not.toContain(queueBodySentinel)

      const httpInput = await session.recordInput({
        adapter: "http",
        request: {
          method: "POST",
          url: `http://127.0.0.1:3000/orders?token=${httpQuerySentinel}`,
          headers: { authorization: `Bearer ${httpHeaderSentinel}` },
          body: httpRequestBodySentinel,
        },
      })
      expect(httpInput[1]).toBeNull()
      if (httpInput[0] === null) return
      expect(httpInput[0].redactions).toContain("environment-values")
      expect(httpInput[0].redactions).toContain("http-response-body")
      expect(httpInput[0].redactions).toContain("sink-payload")
      expect(httpInput[0].steps[1]?.summary).toContain(
        RuntimeCaptureRedactor.sinkPayload(httpResponseBodySentinel),
      )
      expect(httpInput[0].steps[1]?.summary).toContain(
        RuntimeCaptureHash.sha256(httpResponseBodySentinel),
      )
      expect(JSON.stringify(httpInput[0])).not.toContain(httpResponseBodySentinel)
      expect(JSON.stringify(httpInput[0])).not.toContain(httpResponseHeaderSentinel)

      const stopped = await session.stop()
      expect(stopped[1]).toBeNull()

      const localDirectory = join(root, ".spec", "runtime", scenarioValue.id, sessionId)
      const localTexts = await Promise.all(
        ["session.json", "observations.ndjson", "manifest.json"].map((fileName) =>
          readFile(join(localDirectory, fileName), "utf8"),
        ),
      )
      const localText = localTexts.join("\n")
      for (const sentinel of allSentinels) {
        expect(localText).not.toContain(sentinel)
      }
      for (const marker of [
        "environment-values",
        "sandbox-output",
        "sink-payload",
        "http-response-body",
      ]) {
        expect(localText).toContain(marker)
      }
      expect(localText).not.toContain("redacted sink payload (0 chars")

      const [loaded, loadError] = await store.readLocal(scenarioValue.id, sessionId, {
        scenario: scenarioValue,
      })
      expect(loadError).toBeNull()
      if (loaded === null) return
      const sessionDetailPayload = JSON.stringify(loaded)
      for (const sentinel of allSentinels) {
        expect(sessionDetailPayload).not.toContain(sentinel)
      }
      for (const observation of loaded.observations) {
        expect(observation.redactions).toContain("environment-values")
      }
      expect(loaded.observations[0]?.redactions).toContain("sink-payload")
      expect(loaded.observations[2]?.redactions).toContain("sink-payload")

      const [promoted, promoteError] = await store.promote(
        scenarioValue.id,
        sessionId,
        scenarioValue,
      )
      expect(promoteError).toBeNull()
      expect(promoted?.source).toBe("promoted")
      const promotedDirectory = join(root, "scenarios", scenarioValue.id)
      const promotedTexts = await Promise.all(
        ["scenario.json", "observations.ndjson", "manifest.json"].map((fileName) =>
          readFile(join(promotedDirectory, fileName), "utf8"),
        ),
      )
      const promotedText = promotedTexts.join("\n")
      for (const sentinel of allSentinels) {
        expect(promotedText).not.toContain(sentinel)
      }
      expect(promotedText).toContain(allowedEnvironmentName)
      for (const marker of ["environment-values", "sink-payload", "http-response-body"]) {
        expect(promotedText).toContain(marker)
      }
    } finally {
      server.stop(true)
    }
  })
})
