import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fail, ok, type Result } from "../src/core/result"
import {
  LinuxBubblewrapSandboxBackend,
  RuntimeSandboxFailureFactory,
  RuntimeSandboxOutputBuffer,
  RuntimeSandboxRunner,
  type RuntimeCaptureScenario,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "../src/runtime"
import { LinuxSandboxWorkspace } from "../src/runtime/linux-sandbox-workspace"

class FakeSandboxProcess implements RuntimeSandboxProcess {
  readonly pid = 4242
  readonly output: RuntimeSandboxOutputBuffer
  readonly exited: Promise<number>
  readonly signals: string[] = []
  readonly writtenInputs: string[] = []
  cleanupCalls = 0
  private resolveExit: (exitCode: number) => void = () => undefined
  private closed = false
  private outputController: ReadableStreamDefaultController<Uint8Array> | null = null

  constructor(
    output: string,
    private readonly ignoreSignals: string[] = [],
  ) {
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.outputController = controller
        if (output !== "") controller.enqueue(new TextEncoder().encode(output))
      },
    })
    this.output = new RuntimeSandboxOutputBuffer(stream, null)
    this.exited = new Promise((resolve) => {
      this.resolveExit = resolve
    })
  }

  finish(exitCode = 0): void {
    this.resolveExit(exitCode)
    this.closeOutput()
  }

  async writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.writtenInputs.push(value)
    return ok(true)
  }

  async closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return { host, port }
  }

  async stop(signal: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.signals.push(signal)
    if (!this.ignoreSignals.includes(signal)) this.finish(0)
    return ok(true)
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    this.cleanupCalls += 1
    return ok(true)
  }

  private closeOutput(): void {
    if (this.closed) return
    this.closed = true
    this.outputController?.close()
  }
}

class FakeSandboxBackend implements RuntimeSandboxBackend {
  readonly requests: RuntimeSandboxLaunchRequest[] = []
  readonly processes: FakeSandboxProcess[] = []
  capabilities: Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure> = ok({
    backend: "fake-sandbox",
    platform: "test",
    filesystems: ["read-only", "copy"],
    network_allowlist: false,
    readiness: ["log"],
    limits: { cpu: true, memory: true, wall_clock: true },
  })
  processOutput = "READY\n"
  ignoreSignals: string[] = []
  startFailure: RuntimeSandboxFailure | null = null

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return this.capabilities
  }

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    this.requests.push(request)
    if (this.startFailure !== null) return fail(this.startFailure)
    const process = new FakeSandboxProcess(this.processOutput, this.ignoreSignals)
    this.processes.push(process)
    return ok(process)
  }
}

function scenario(overrides: Partial<RuntimeCaptureScenario> = {}): RuntimeCaptureScenario {
  return {
    id: "SCN-sandbox-test",
    name: "sandbox test",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: ["PUBLIC"],
    readiness: { kind: "log", target: "READY", timeout_ms: 500 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
    },
    ...overrides,
  }
}

describe("runtime sandbox runner", () => {
  test("fails closed when the sandbox backend is unavailable", async () => {
    const backend = new FakeSandboxBackend()
    backend.capabilities = fail(RuntimeSandboxFailureFactory.unavailable("no sandbox"))
    const result = await new RuntimeSandboxRunner(backend).start({
      scenario: scenario(),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(result[1]?.code).toBe("unavailable")
    expect(backend.requests).toHaveLength(0)
  })

  test("enforces backend policy capabilities and rejects unsafe loader variables", async () => {
    const backend = new FakeSandboxBackend()
    const runner = new RuntimeSandboxRunner(backend)
    const network = await runner.start({
      scenario: scenario({
        sandbox: {
          filesystem: "read-only",
          network_allowlist: ["127.0.0.1:3000"],
          limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
        },
      }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(network[1]?.code).toBe("unsupported")
    expect(backend.requests).toHaveLength(0)

    const loader = await runner.start({
      scenario: scenario({ env_allowlist: ["LD_PRELOAD"] }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(loader[1]?.code).toBe("invalid")
    expect(backend.requests).toHaveLength(0)
  })

  test("passes only allowlisted environment values and creates a fresh execution", async () => {
    const backend = new FakeSandboxBackend()
    const runner = new RuntimeSandboxRunner(backend)
    const started = await runner.start({
      scenario: scenario(),
      repositoryRoot: "/tmp/repository",
      environment: { PUBLIC: "visible", SECRET: "hidden", PATH: "/host/path" },
    })
    expect(started[1]).toBeNull()
    expect(backend.requests[0]?.environment).toEqual({ PUBLIC: "visible" })
    expect(started[0]?.scenarioId).toBe("SCN-sandbox-test")
    expect(started[0]?.backend).toBe("fake-sandbox")
    const stopped = await started[0]?.stop()
    expect(stopped?.[1]).toBeNull()
    expect(backend.processes[0]?.signals).toEqual(["SIGTERM"])
    expect(backend.processes[0]?.cleanupCalls).toBe(1)
  })

  test("fails closed on readiness timeout and cleans up the process", async () => {
    const backend = new FakeSandboxBackend()
    backend.processOutput = ""
    const result = await new RuntimeSandboxRunner(backend).start({
      scenario: scenario({ readiness: { kind: "log", target: "READY", timeout_ms: 25 } }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(result[1]?.code).toBe("readiness")
    expect(result[1]?.message).toContain("timed out")
    expect(backend.processes[0]?.signals).toContain("SIGTERM")
    expect(backend.processes[0]?.cleanupCalls).toBe(1)
  })

  test("escalates stop signals and enforces the wall-clock timeout", async () => {
    const backend = new FakeSandboxBackend()
    backend.ignoreSignals = ["SIGTERM"]
    const runner = new RuntimeSandboxRunner(backend)
    const stopped = await runner.start({
      scenario: scenario({ stop: { signal: "SIGTERM", timeout_ms: 20 } }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(stopped[1]).toBeNull()
    const stopResult = await stopped[0]?.stop()
    expect(stopResult?.[1]).toBeNull()
    expect(backend.processes[0]?.signals).toEqual(["SIGTERM", "SIGKILL"])

    const timedBackend = new FakeSandboxBackend()
    timedBackend.ignoreSignals = ["SIGTERM"]
    const timed = await new RuntimeSandboxRunner(timedBackend).start({
      scenario: scenario({
        sandbox: {
          filesystem: "read-only",
          network_allowlist: [],
          limits: { cpu: 1, memory_mb: 512, timeout_ms: 30 },
        },
      }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(timed[1]).toBeNull()
    const completion = await timed[0]?.wait()
    expect(completion?.[1]).toBeNull()
    expect(timedBackend.processes[0]?.signals).toEqual(["SIGKILL"])
    expect(timedBackend.processes[0]?.cleanupCalls).toBe(1)
  })
})

describe("linux bubblewrap sandbox", () => {
  test("runs declared commands with filesystem, network, and environment isolation", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const root = await mkdtemp(join(tmpdir(), "runtime-sandbox-"))
    await writeFile(join(root, "input.txt"), "hello\n")
    const command = [
      "touch blocked 2>/dev/null && exit 9;",
      "test ! -e /etc/hostname || exit 8;",
      "grep -q eth0 /proc/net/dev && exit 7;",
      'test "$PUBLIC" = "yes" || exit 6;',
      'test -z "$SECRET" || exit 5;',
      "cat input.txt >/dev/null || exit 4;",
      "echo READY",
    ].join(" ")
    const runner = new RuntimeSandboxRunner(backend)
    const started = await runner.start({
      scenario: scenario({
        args: ["-c", command],
        readiness: { kind: "log", target: "READY", timeout_ms: 3000 },
        sandbox: {
          filesystem: "read-only",
          network_allowlist: [],
          limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
        },
      }),
      repositoryRoot: root,
      environment: { PUBLIC: "yes", SECRET: "hidden" },
    })
    expect(started[1]).toBeNull()
    if (started[0] === null) return
    expect(started[0].backend).toBe("linux-bubblewrap")
    const completion = await started[0].wait()
    expect(completion[1]).toBeNull()
    expect(completion[0]?.exitCode).toBe(0)
    expect(await Bun.file(join(root, "blocked")).exists()).toBe(false)
  })

  test("streams CLI input into the sandbox and observes output", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const root = await mkdtemp(join(tmpdir(), "runtime-sandbox-stdin-"))
    const runner = new RuntimeSandboxRunner(backend)
    const started = await runner.start({
      scenario: scenario({
        args: ["-c", "echo READY; read line; echo GOT:$line; sleep 5"],
        readiness: { kind: "log", target: "READY", timeout_ms: 3000 },
      }),
      repositoryRoot: root,
      environment: {},
    })
    expect(started[1]).toBeNull()
    if (started[0] === null) return
    const written = await started[0].writeInput("ping\n")
    expect(written[1]).toBeNull()
    expect(await started[0].output.waitForText("GOT:ping", 3000)).toBe("matched")
    const stopped = await started[0].stop()
    expect(stopped[1]).toBeNull()
  })

  test("opens sandbox stdin for queue-only scenarios", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const root = await mkdtemp(join(tmpdir(), "runtime-sandbox-queue-stdin-"))
    const runner = new RuntimeSandboxRunner(backend)
    const started = await runner.start({
      scenario: scenario({
        args: ["-c", 'echo READY; IFS= read -r line; echo "GOT:$line"; sleep 5'],
        readiness: { kind: "log", target: "READY", timeout_ms: 3000 },
        adapters: ["queue"],
      }),
      repositoryRoot: root,
      environment: {},
    })
    expect(started[1]).toBeNull()
    if (started[0] === null) return
    const written = await started[0].writeInput('{"topic":"orders.created"}\n')
    expect(written[1]).toBeNull()
    expect(await started[0].output.waitForText('GOT:{"topic":"orders.created"}', 3000)).toBe(
      "matched",
    )
    const stopped = await started[0].stop()
    expect(stopped[1]).toBeNull()
  })

  test("copies repositories into ephemeral workspaces and cleans them up", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-sandbox-copy-"))
    await writeFile(join(root, "input.txt"), "original\n")
    const workspace = await LinuxSandboxWorkspace.create(root, "copy")
    expect(workspace[1]).toBeNull()
    if (workspace[0] === null) return
    expect(workspace[0].path).not.toBe(root)
    await writeFile(join(workspace[0].path, "input.txt"), "changed\n")
    const cleaned = await workspace[0].cleanup()
    expect(cleaned[1]).toBeNull()
    expect(await Bun.file(workspace[0].path).exists()).toBe(false)
    expect(await readFile(join(root, "input.txt"), "utf8")).toBe("original\n")
    const fresh = await LinuxSandboxWorkspace.create(root, "copy")
    expect(fresh[1]).toBeNull()
    if (fresh[0] === null) return
    expect(await readFile(join(fresh[0].path, "input.txt"), "utf8")).toBe("original\n")
    await fresh[0].cleanup()
  })
})
