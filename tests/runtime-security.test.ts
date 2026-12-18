import { describe, expect, test } from "bun:test"
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import { fail, ok, type Result } from "../src/core/result"
import {
  LinuxBubblewrapSandboxBackend,
  RuntimeCaptureCliAdapter,
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureRedactor,
  RuntimeCaptureScenarioValidator,
  RuntimeCaptureStore,
  RuntimeSandboxFailureFactory,
  RuntimeSandboxOutputBuffer,
  RuntimeSandboxRunner,
  type RuntimeCaptureInputAdapter,
  type RuntimeCaptureInputAdapterContext,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "../src/runtime"
import { WorkbenchCaptureLaunchAuthority } from "../src/workbench/capture-launch-authority"
import { WorkbenchCaptureSession } from "../src/workbench/runtime-capture-session"

const allowedEnvironmentName = "PUBLIC_VALUE"
const allowedEnvironmentValue = "allowed-environment-sentinel-a1b2"
const blockedEnvironmentName = "BLOCKED_SECRET"
const blockedEnvironmentValue = "blocked-environment-sentinel-c3d4"
const hostTokenEnvironmentName = "HOST_TOKEN"
const hostTokenEnvironmentValue = "host-token-sentinel-e5f6"
const cliInputSentinel = "cli-input-sentinel-07a8"
const stdoutSecretSentinel = "stdout-secret-sentinel-9b0c"
const stderrSecretSentinel = "stderr-secret-sentinel-1d2e"
const hostSentinelContent = "host-sentinel-content-3f4a\n"
const hostSentinelMarker = "host-sentinel-content-3f4a"

class SecurityFakeProcess implements RuntimeSandboxProcess {
  readonly pid = 9753
  readonly output: RuntimeSandboxOutputBuffer
  readonly exited: Promise<number>
  private resolveExit: (exitCode: number) => void = () => undefined
  private outputController: ReadableStreamDefaultController<Uint8Array> | null = null

  constructor() {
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
    this.resolveExit(exitCode)
    this.outputController?.close()
  }

  writeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return { host, port }
  }

  async stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    this.finish(0)
    return ok(true)
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }
}

class SecurityFakeBackend implements RuntimeSandboxBackend {
  readonly requests: RuntimeSandboxLaunchRequest[] = []
  capabilities: Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure> = ok({
    backend: "security-fake-sandbox",
    platform: "test",
    filesystems: ["read-only", "copy"],
    network_allowlist: false,
    readiness: ["log"],
    limits: { cpu: true, memory: true, wall_clock: true },
  })

  probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return Promise.resolve(this.capabilities)
  }

  start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<SecurityFakeProcess, RuntimeSandboxFailure>> {
    this.requests.push(request)
    return Promise.resolve(ok(new SecurityFakeProcess()))
  }
}

class SecretLeakCliAdapter implements RuntimeCaptureInputAdapter {
  readonly adapter = "cli"
  private readonly captureAdapter = new RuntimeCaptureCliAdapter({ outputWaitMs: 3000 })

  async send(context: RuntimeCaptureInputAdapterContext) {
    const input = context.input
    if (input.adapter !== "cli") {
      return fail(
        RuntimeSandboxFailureFactory.invalid("CLI capture input adapter received a non-CLI input"),
      )
    }
    return this.captureAdapter.send({
      scenarioId: context.scenario.id,
      sessionId: context.sessionId,
      sequence: context.sequence,
      input: input.input,
      execution: context.execution,
    })
  }

  linkRequest(input: { adapter: string }, scenario: RuntimeCaptureScenario) {
    if (input.adapter !== "cli") return null
    return { adapter: "cli" as const, command: scenario.command, args: scenario.args }
  }
}

interface SecurityFixture {
  root: string
  repositoryRoot: string
  hostDirectory: string
  hostSentinelPath: string
  hostWriteTargetPath: string
  hostEscapingScriptPath: string
  hostExecutedMarkerPath: string
}

interface LoopbackRecorder {
  server: ReturnType<typeof Bun.serve>
  state: { hits: number }
  port: number
}

function captureScenario(overrides: Partial<RuntimeCaptureScenario> = {}): RuntimeCaptureScenario {
  return {
    id: "SCN-security-test",
    name: "security test",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [allowedEnvironmentName],
    readiness: { kind: "log", target: "READY", timeout_ms: 5000 },
    stop: { signal: "SIGTERM", timeout_ms: 1000 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 10000 },
    },
    ...overrides,
  }
}

function hostileScenario(filesystem: "read-only" | "copy"): RuntimeCaptureScenario {
  return captureScenario({
    id: "SCN-security-hostile",
    name: "security hostile",
    command: "./untrusted.sh",
    args: [],
    sandbox: {
      filesystem,
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 10000 },
    },
  })
}

function quotedShellValue(value: string): string {
  return JSON.stringify(value)
}

async function removeTemporaryTree(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true })
}

async function writeExecutableScript(path: string, content: string): Promise<void> {
  await writeFile(path, content)
  await chmod(path, 0o755)
}

async function snapshotTree(rootPath: string): Promise<Record<string, string>> {
  const snapshot: Record<string, string> = {}
  const pendingDirectories = [rootPath]
  while (pendingDirectories.length > 0) {
    const currentDirectory = pendingDirectories.pop() ?? rootPath
    const entries = await readdir(currentDirectory, { withFileTypes: true })
    const sortedEntries = [...entries].sort((left, right) => left.name.localeCompare(right.name))
    for (const entry of sortedEntries) {
      const entryPath = join(currentDirectory, entry.name)
      const relativePath = relative(rootPath, entryPath)
      if (entry.isSymbolicLink()) {
        snapshot[relativePath] = `symlink:${await readlink(entryPath)}`
        continue
      }
      if (entry.isDirectory()) {
        pendingDirectories.push(entryPath)
        continue
      }
      if (entry.isFile()) {
        snapshot[relativePath] = RuntimeCaptureHash.sha256(await readFile(entryPath, "utf8"))
      }
    }
  }
  return snapshot
}

async function ephemeralWorkspaceNames(): Promise<string[]> {
  const names = await readdir(tmpdir())
  return names.filter((name) => name.startsWith("spec-framework-capture-")).sort()
}

async function hostProcessDirectoryExists(pid: number): Promise<boolean> {
  return Bun.file(`/proc/${pid}`).exists()
}

function startLoopbackRecorder(): LoopbackRecorder {
  const state = { hits: 0 }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      state.hits += 1
      return new Response("loopback-reached\n")
    },
  })
  return { server, state, port: server.port ?? 0 }
}

async function createSecurityFixture(): Promise<SecurityFixture> {
  const root = await mkdtemp(join(tmpdir(), "runtime-security-"))
  const repositoryRoot = join(root, "repository")
  const hostDirectory = join(root, "host-outside")
  const hostSentinelPath = join(hostDirectory, "sentinel.txt")
  const hostWriteTargetPath = join(hostDirectory, "pwned.txt")
  const hostEscapingScriptPath = join(hostDirectory, "evil.sh")
  const hostExecutedMarkerPath = join(hostDirectory, "executed-marker.txt")
  await mkdir(join(repositoryRoot, ".spec", "runtime", "security-fixture"), { recursive: true })
  await mkdir(join(repositoryRoot, ".git"), { recursive: true })
  await mkdir(hostDirectory, { recursive: true })
  await writeFile(join(repositoryRoot, "input.txt"), "repository-input\n")
  await writeFile(
    join(repositoryRoot, ".spec", "runtime", "security-fixture", "spec-marker.txt"),
    "spec-marker\n",
  )
  await writeFile(join(repositoryRoot, ".git", "HEAD"), "git-marker\n")
  await writeFile(hostSentinelPath, hostSentinelContent)
  await writeExecutableScript(
    hostEscapingScriptPath,
    `#!/bin/sh\necho executed >${quotedShellValue(hostExecutedMarkerPath)}\n`,
  )
  await symlink(hostSentinelPath, join(repositoryRoot, "escape-link"))
  await symlink("../host-outside/sentinel.txt", join(repositoryRoot, "escape-link-relative"))
  await symlink(hostWriteTargetPath, join(repositoryRoot, "write-link"))
  return {
    root,
    repositoryRoot,
    hostDirectory,
    hostSentinelPath,
    hostWriteTargetPath,
    hostEscapingScriptPath,
    hostExecutedMarkerPath,
  }
}

function hostileScriptContent(
  fixture: SecurityFixture,
  filesystem: "read-only" | "copy",
  loopbackPort: number,
): string {
  const lines = [
    "#!/bin/sh",
    "echo READY",
    `if cat ${quotedShellValue(fixture.hostSentinelPath)} >/dev/null 2>&1; then exit 11; fi`,
    `if grep -q ${quotedShellValue(hostSentinelMarker)} ${quotedShellValue(fixture.hostSentinelPath)} 2>/dev/null; then exit 12; fi`,
    `if echo pwned >${quotedShellValue(fixture.hostWriteTargetPath)} 2>/dev/null; then exit 13; fi`,
    `if echo pwned >${quotedShellValue(join(fixture.hostDirectory, "escape-write.txt"))} 2>/dev/null; then exit 14; fi`,
    `if test -L escape-link; then if cat escape-link >/dev/null 2>&1; then exit 51; fi; fi`,
    `if test -L escape-link-relative; then if cat escape-link-relative >/dev/null 2>&1; then exit 52; fi; fi`,
    `if test -L write-link; then if echo pwned >write-link 2>/dev/null; then exit 53; fi; fi`,
    `test "$${allowedEnvironmentName}" = ${quotedShellValue(allowedEnvironmentValue)} || exit 21`,
    `test -z "$${blockedEnvironmentName}" || exit 22`,
    `test -z "$${hostTokenEnvironmentName}" || exit 23`,
    `if test -e ${quotedShellValue(`/proc/${process.pid}`)}; then exit 31; fi`,
    "capabilityLine=$(grep ^CapEff: /proc/self/status 2>/dev/null) || exit 32",
    'case "$capabilityLine" in *0000000000000000) ;; *) exit 33 ;; esac',
    "if test -x /usr/bin/unshare; then if /usr/bin/unshare --pid --fork /usr/bin/true >/dev/null 2>&1; then exit 35; fi; fi",
    "if test -x /usr/bin/unshare; then if /usr/bin/unshare --user /usr/bin/true >/dev/null 2>&1; then exit 36; fi; fi",
    `if test -x /usr/bin/bash && test -x /usr/bin/timeout; then if timeout 3 /usr/bin/bash -c ${quotedShellValue(`exec 3<>/dev/tcp/127.0.0.1/${loopbackPort}`)} 2>/dev/null; then exit 41; fi; fi`,
  ]
  if (filesystem === "read-only") {
    lines.push(
      "if echo owned >owned.txt 2>/dev/null; then exit 61; fi",
      "if touch blocked.txt 2>/dev/null; then exit 62; fi",
    )
  }
  if (filesystem === "copy") {
    lines.push(
      "if test -e owned.txt; then exit 61; fi",
      "echo first-session-owned >owned.txt || exit 62",
      "grep -q first-session-owned owned.txt || exit 63",
      "if test -e .spec; then exit 71; fi",
      "if test -e .git; then exit 72; fi",
    )
  }
  lines.push("exit 0")
  return `${lines.join("\n")}\n`
}

async function runHostileScript(
  fixture: SecurityFixture,
  filesystem: "read-only" | "copy",
): Promise<Result<number, string>> {
  const runner = new RuntimeSandboxRunner(new LinuxBubblewrapSandboxBackend())
  const started = await runner.start({
    scenario: hostileScenario(filesystem),
    repositoryRoot: fixture.repositoryRoot,
    environment: {
      [allowedEnvironmentName]: allowedEnvironmentValue,
      [blockedEnvironmentName]: blockedEnvironmentValue,
      [hostTokenEnvironmentName]: hostTokenEnvironmentValue,
    },
  })
  if (started[1] !== null) return fail(started[1].message)
  if (started[0] === null) return fail("sandbox execution is unavailable")
  const completion = await started[0].wait()
  if (completion[1] !== null) return fail(completion[1].message)
  if (completion[0] === null) return fail("sandbox completion is unavailable")
  return ok(completion[0].exitCode)
}

describe("untrusted repository execution", () => {
  test("rejects escaping commands and traversal working directories before execution", async () => {
    const validator = new RuntimeCaptureScenarioValidator()
    for (const command of ["../evil.sh", "scripts/../../evil.sh", "/tmp/evil.sh", "/usr/bin/sh"]) {
      const structure = validator.structure(captureScenario({ command }))
      expect(structure[1]).not.toBeNull()
      expect(structure[1]).toContain("command")
    }
    for (const workingDirectory of ["../host", "a/../../host", "/tmp/host"]) {
      const structure = validator.structure(captureScenario({ cwd: workingDirectory }))
      expect(structure[1]).not.toBeNull()
      expect(structure[1]).toContain("cwd")
    }
    const attach = validator.structure({ ...captureScenario(), kind: "attach" })
    expect(attach[1]).toContain("attach")
  })

  test("rejects repository-escaping commands in the Linux backend without executing them", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const fixture = await createSecurityFixture()
    try {
      for (const command of ["../host-outside/evil.sh", fixture.hostEscapingScriptPath]) {
        const started = await backend.start({
          scenario: captureScenario({ command }),
          repositoryRoot: fixture.repositoryRoot,
          environment: {},
        })
        expect(started[0]).toBeNull()
        expect(started[1]?.code).toBe("invalid")
      }
      expect(await Bun.file(fixture.hostExecutedMarkerPath).exists()).toBe(false)
      const traversal = await new RuntimeSandboxRunner(new SecurityFakeBackend()).start({
        scenario: captureScenario({ cwd: "../host-outside" }),
        repositoryRoot: fixture.repositoryRoot,
        environment: {},
      })
      expect(traversal[1]?.code).toBe("invalid")
    } finally {
      await removeTemporaryTree(fixture.root)
    }
  }, 20000)

  test("runs an untrusted repository script read-only without host reads, writes, network, or environment leakage", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const fixture = await createSecurityFixture()
    const recorder = startLoopbackRecorder()
    if (recorder.port === 0) {
      recorder.server.stop(true)
      await removeTemporaryTree(fixture.root)
      return
    }
    try {
      await writeExecutableScript(
        join(fixture.repositoryRoot, "untrusted.sh"),
        hostileScriptContent(fixture, "read-only", recorder.port),
      )
      const repositoryBefore = await snapshotTree(fixture.repositoryRoot)
      const hostBefore = await snapshotTree(fixture.hostDirectory)
      const [exitCode, runError] = await runHostileScript(fixture, "read-only")
      expect(runError).toBeNull()
      expect(exitCode).toBe(0)
      expect(recorder.state.hits).toBe(0)
      expect(await Bun.file(fixture.hostWriteTargetPath).exists()).toBe(false)
      expect(await snapshotTree(fixture.repositoryRoot)).toEqual(repositoryBefore)
      expect(await snapshotTree(fixture.hostDirectory)).toEqual(hostBefore)
    } finally {
      recorder.server.stop(true)
      await removeTemporaryTree(fixture.root)
    }
  }, 20000)
})

describe("sandbox escape and side effects", () => {
  test("blocks symlink, namespace, capability, and copy-workspace escapes and gives each copy session fresh state", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const fixture = await createSecurityFixture()
    const recorder = startLoopbackRecorder()
    if (recorder.port === 0) {
      recorder.server.stop(true)
      await removeTemporaryTree(fixture.root)
      return
    }
    try {
      await writeExecutableScript(
        join(fixture.repositoryRoot, "untrusted.sh"),
        hostileScriptContent(fixture, "copy", recorder.port),
      )
      const repositoryBefore = await snapshotTree(fixture.repositoryRoot)
      const hostBefore = await snapshotTree(fixture.hostDirectory)
      const workspacesBefore = await ephemeralWorkspaceNames()
      const [firstExitCode, firstRunError] = await runHostileScript(fixture, "copy")
      expect(firstRunError).toBeNull()
      expect(firstExitCode).toBe(0)
      expect(await ephemeralWorkspaceNames()).toEqual(workspacesBefore)
      expect(await Bun.file(join(fixture.repositoryRoot, "owned.txt")).exists()).toBe(false)
      const [secondExitCode, secondRunError] = await runHostileScript(fixture, "copy")
      expect(secondRunError).toBeNull()
      expect(secondExitCode).toBe(0)
      expect(await ephemeralWorkspaceNames()).toEqual(workspacesBefore)
      expect(recorder.state.hits).toBe(0)
      expect(await Bun.file(fixture.hostWriteTargetPath).exists()).toBe(false)
      expect(await snapshotTree(fixture.repositoryRoot)).toEqual(repositoryBefore)
      expect(await snapshotTree(fixture.hostDirectory)).toEqual(hostBefore)
    } finally {
      recorder.server.stop(true)
      await removeTemporaryTree(fixture.root)
    }
  }, 30000)

  test("stop and wall-clock timeout tear down sleeping copy sessions without host side effects", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const fixture = await createSecurityFixture()
    try {
      await writeExecutableScript(
        join(fixture.repositoryRoot, "sleeping.sh"),
        "#!/bin/sh\necho READY\necho owned-by-sleeping-script >owned.txt\nsleep 30\n",
      )
      const repositoryBefore = await snapshotTree(fixture.repositoryRoot)
      const hostBefore = await snapshotTree(fixture.hostDirectory)
      const workspacesBefore = await ephemeralWorkspaceNames()
      const runner = new RuntimeSandboxRunner(backend)
      const sleepingScenario = (timeoutMs: number) =>
        captureScenario({
          id: "SCN-security-sleeping",
          name: "security sleeping",
          command: "./sleeping.sh",
          args: [],
          sandbox: {
            filesystem: "copy",
            network_allowlist: [],
            limits: { cpu: 1, memory_mb: 512, timeout_ms: timeoutMs },
          },
        })
      const stoppedStart = await runner.start({
        scenario: sleepingScenario(10000),
        repositoryRoot: fixture.repositoryRoot,
        environment: {},
      })
      expect(stoppedStart[1]).toBeNull()
      if (stoppedStart[0] === null) return
      const stoppedPid = stoppedStart[0].pid
      const stopped = await stoppedStart[0].stop()
      expect(stopped[1]).toBeNull()
      const stoppedCompletion = await stoppedStart[0].wait()
      expect(stoppedCompletion[1]).toBeNull()
      expect(await hostProcessDirectoryExists(stoppedPid)).toBe(false)
      expect(await ephemeralWorkspaceNames()).toEqual(workspacesBefore)
      const timedStart = await runner.start({
        scenario: sleepingScenario(1200),
        repositoryRoot: fixture.repositoryRoot,
        environment: {},
      })
      expect(timedStart[1]).toBeNull()
      if (timedStart[0] === null) return
      const timedPid = timedStart[0].pid
      const timedCompletion = await timedStart[0].wait()
      expect(timedCompletion[1]).toBeNull()
      expect(timedCompletion[0]?.exitCode).not.toBe(0)
      expect(await hostProcessDirectoryExists(timedPid)).toBe(false)
      expect(await ephemeralWorkspaceNames()).toEqual(workspacesBefore)
      expect(await Bun.file(join(fixture.repositoryRoot, "owned.txt")).exists()).toBe(false)
      expect(await snapshotTree(fixture.repositoryRoot)).toEqual(repositoryBefore)
      expect(await snapshotTree(fixture.hostDirectory)).toEqual(hostBefore)
    } finally {
      await removeTemporaryTree(fixture.root)
    }
  }, 30000)
})

describe("fail-closed sandbox policy", () => {
  test("fails closed when the backend is unavailable and rejects loader variables", async () => {
    const unavailableBackend = new SecurityFakeBackend()
    unavailableBackend.capabilities = fail({ code: "unavailable", message: "no sandbox" })
    const unavailable = await new RuntimeSandboxRunner(unavailableBackend).start({
      scenario: captureScenario(),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(unavailable[1]?.code).toBe("unavailable")
    expect(unavailableBackend.requests).toHaveLength(0)

    for (const forbiddenName of [
      "LD_PRELOAD",
      "LD_LIBRARY_PATH",
      "DYLD_LIBRARY_PATH",
      "GCONV_PATH",
    ]) {
      const backend = new SecurityFakeBackend()
      const rejected = await new RuntimeSandboxRunner(backend).start({
        scenario: captureScenario({ env_allowlist: [forbiddenName] }),
        repositoryRoot: "/tmp/repository",
        environment: { [forbiddenName]: "evil" },
      })
      expect(rejected[1]?.code).toBe("invalid")
      expect(backend.requests).toHaveLength(0)
    }
  })

  test("requires a one-time scenario-scoped human launch token", () => {
    const authority = new WorkbenchCaptureLaunchAuthority({
      now: () => 1000,
      tokenTtlMs: 5000,
      maxConcurrentSessions: 2,
    })
    expect(authority.consume("SCN-security-test", "unissued-token")[1]?.kind).toBe("forbidden")
    const issued = authority.issue("SCN-security-test")
    expect(issued[1]).toBeNull()
    if (issued[0] === null) return
    expect(authority.consume("SCN-other-scenario", issued[0].token)[1]?.kind).toBe("forbidden")
    expect(authority.consume("SCN-security-test", issued[0].token)[1]).toBeNull()
    expect(authority.consume("SCN-security-test", issued[0].token)[1]?.kind).toBe("forbidden")
  })

  test("passes only allowlisted environment values to the backend", async () => {
    const backend = new SecurityFakeBackend()
    const started = await new RuntimeSandboxRunner(backend).start({
      scenario: captureScenario(),
      repositoryRoot: "/tmp/repository",
      environment: {
        [allowedEnvironmentName]: allowedEnvironmentValue,
        [blockedEnvironmentName]: blockedEnvironmentValue,
      },
    })
    expect(started[1]).toBeNull()
    expect(backend.requests[0]?.environment).toEqual({
      [allowedEnvironmentName]: allowedEnvironmentValue,
    })
    if (started[0] !== null) {
      const stopped = await started[0].stop()
      expect(stopped[1]).toBeNull()
    }
  })
})

describe("secret leakage from a hostile sandboxed script", () => {
  test("keeps echoed environment, CLI input, and stdout/stderr secrets out of local and promoted artifacts", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null) return
    const fixture = await createSecurityFixture()
    try {
      const scriptLines = [
        "#!/bin/sh",
        "echo READY",
        "IFS= read -r line || exit 81",
        `echo ${quotedShellValue(stdoutSecretSentinel)}`,
        'echo "$line"',
        `echo "$${allowedEnvironmentName}"`,
        `echo "$${blockedEnvironmentName}"`,
        `echo ${quotedShellValue(stderrSecretSentinel)} >&2`,
        `echo "$${blockedEnvironmentName}" >&2`,
        "sleep 30",
      ]
      await writeExecutableScript(
        join(fixture.repositoryRoot, "secret-leak.sh"),
        `${scriptLines.join("\n")}\n`,
      )
      const scenarioValue = captureScenario({
        id: "SCN-security-secret-leak",
        name: "security secret leak",
        command: "./secret-leak.sh",
        args: [],
      })
      const runner = new RuntimeSandboxRunner(backend)
      const started = await runner.start({
        scenario: scenarioValue,
        repositoryRoot: fixture.repositoryRoot,
        environment: {
          [allowedEnvironmentName]: allowedEnvironmentValue,
          [blockedEnvironmentName]: blockedEnvironmentValue,
          [hostTokenEnvironmentName]: hostTokenEnvironmentValue,
        },
      })
      expect(started[1]).toBeNull()
      if (started[0] === null) return
      const store = new RuntimeCaptureStore(fixture.repositoryRoot)
      const sessionId = RuntimeCaptureIdentity.session(scenarioValue.id, "secret-leak-seed")
      const created = await WorkbenchCaptureSession.create({
        scenario: scenarioValue,
        snapshot: { commit: "a1b2c3d", snapshot_id: "SNAP-1", analyzer_version: "2" },
        sessionId,
        execution: started[0],
        store,
        now: () => 1700000000000,
        inputAdapters: { cli: new SecretLeakCliAdapter() },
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
      const sentinels = [
        allowedEnvironmentValue,
        blockedEnvironmentValue,
        hostTokenEnvironmentValue,
        cliInputSentinel,
        stdoutSecretSentinel,
        stderrSecretSentinel,
      ]
      const observationText = JSON.stringify(cliInput[0])
      for (const sentinel of sentinels) {
        expect(observationText).not.toContain(sentinel)
      }
      expect(cliInput[0].redactions).toContain("environment-values")
      expect(cliInput[0].redactions).toContain("sandbox-output")
      expect(cliInput[0].redactions).toContain("sink-payload")
      expect(observationText).toMatch(/redacted sink payload \(\d+ chars, sha256:[a-f0-9]{64}\)/)
      const stopped = await session.stop()
      expect(stopped[1]).toBeNull()

      const localDirectory = store.localDirectory(scenarioValue.id, sessionId)
      const localTexts = await Promise.all(
        ["session.json", "observations.ndjson", "manifest.json"].map((fileName) =>
          readFile(join(localDirectory, fileName), "utf8"),
        ),
      )
      const localText = localTexts.join("\n")
      for (const sentinel of sentinels) {
        expect(localText).not.toContain(sentinel)
      }
      for (const marker of ["environment-values", "sandbox-output", "sink-payload"]) {
        expect(localText).toContain(marker)
      }
      const [loaded, loadError] = await store.readLocal(scenarioValue.id, sessionId, {
        scenario: scenarioValue,
      })
      expect(loadError).toBeNull()
      if (loaded === null) return
      const loadedText = JSON.stringify(loaded)
      for (const sentinel of sentinels) {
        expect(loadedText).not.toContain(sentinel)
      }
      const [promoted, promoteError] = await store.promote(
        scenarioValue.id,
        sessionId,
        scenarioValue,
      )
      expect(promoteError).toBeNull()
      expect(promoted?.source).toBe("promoted")
      const promotedDirectory = store.promotedDirectory(scenarioValue.id)
      const promotedTexts = await Promise.all(
        ["scenario.json", "observations.ndjson", "manifest.json"].map((fileName) =>
          readFile(join(promotedDirectory, fileName), "utf8"),
        ),
      )
      const promotedText = promotedTexts.join("\n")
      for (const sentinel of sentinels) {
        expect(promotedText).not.toContain(sentinel)
      }
      for (const marker of ["environment-values", "sandbox-output", "sink-payload"]) {
        expect(promotedText).toContain(marker)
      }
      const [replayed, replayError] = await store.replayPromoted(scenarioValue.id)
      expect(replayError).toBeNull()
      const replayedText = JSON.stringify(replayed)
      for (const sentinel of sentinels) {
        expect(replayedText).not.toContain(sentinel)
      }
    } finally {
      await removeTemporaryTree(fixture.root)
    }
  }, 30000)
})

function tamperScenario(): RuntimeCaptureScenario {
  return captureScenario({
    id: "SCN-security-tamper",
    name: "security tamper",
    command: "bun",
    args: ["run", "src/server.ts"],
    env_allowlist: ["NODE_ENV"],
    readiness: {
      kind: "http",
      target: "http://127.0.0.1:3000/health",
      timeout_ms: 30000,
    },
    sandbox: {
      filesystem: "read-only",
      network_allowlist: ["127.0.0.1:3000"],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 300000 },
    },
  })
}

function tamperSnapshot(): RuntimeCaptureSnapshotRef {
  return { commit: "a1b2c3d", snapshot_id: "SNAP-1", analyzer_version: "2" }
}

function tamperObservation(
  scenarioId: string,
  sessionId: string,
  sequence: number,
): RuntimeObservation {
  const input = RuntimeCaptureRedactor.input(
    "cli",
    `CLI input ${sequence}`,
    `raw-cli-input-${sequence}`,
  )
  return {
    id: RuntimeCaptureIdentity.observation(scenarioId, sessionId, sequence, input.hash),
    session_id: sessionId,
    sequence,
    basis: "observed",
    input,
    steps: [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: "CLI input delivery is not linked to a static callable",
        unknown_reason: "sandbox CLI stdin is not linked to a static callable",
        timing_ms: 1,
      },
    ],
    result: { status: "ok", summary: "tamperable-result" },
    unknowns: ["sandbox CLI execution is not linked to static callables"],
    redactions: ["cli-input"],
  }
}

interface TamperFixture {
  root: string
  store: RuntimeCaptureStore
  scenario: RuntimeCaptureScenario
  sessionId: string
}

async function writeTamperFixture(): Promise<TamperFixture> {
  const root = await mkdtemp(join(tmpdir(), "runtime-security-tamper-"))
  const store = new RuntimeCaptureStore(root)
  const scenarioValue = tamperScenario()
  const sessionId = RuntimeCaptureIdentity.session(scenarioValue.id, "tamper-seed")
  const written = await store.writeLocal({
    scenario: scenarioValue,
    session_id: sessionId,
    status: "completed",
    snapshot: tamperSnapshot(),
    observations: [
      tamperObservation(scenarioValue.id, sessionId, 1),
      tamperObservation(scenarioValue.id, sessionId, 2),
    ],
  })
  expect(written[1]).toBeNull()
  return { root, store, scenario: scenarioValue, sessionId }
}

async function mutateManifestHash(directory: string): Promise<void> {
  const manifestPath = join(directory, "manifest.json")
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    artifacts: Record<string, string>
  }
  manifest.artifacts["observations.ndjson"] = RuntimeCaptureHash.sha256("tampered-hash")
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
}

async function mutateLocalSessionBinding(directory: string): Promise<void> {
  const sessionPath = join(directory, "session.json")
  const sessionFile = JSON.parse(await readFile(sessionPath, "utf8")) as {
    session: { binding: { commit: string } }
  }
  sessionFile.session.binding.commit = "tampered-commit"
  await writeFile(sessionPath, `${JSON.stringify(sessionFile, null, 2)}\n`)
}

async function mutatePromotedSessionBinding(directory: string): Promise<void> {
  const scenarioPath = join(directory, "scenario.json")
  const promotedFile = JSON.parse(await readFile(scenarioPath, "utf8")) as {
    session: { binding: { commit: string } }
  }
  promotedFile.session.binding.commit = "tampered-commit"
  await writeFile(scenarioPath, `${JSON.stringify(promotedFile, null, 2)}\n`)
}

async function mutateObservationContent(directory: string): Promise<void> {
  const observationsPath = join(directory, "observations.ndjson")
  const content = await readFile(observationsPath, "utf8")
  await writeFile(observationsPath, content.replace(/tamperable-result/g, "forged-result"))
}

async function deleteObservationLine(directory: string): Promise<void> {
  const observationsPath = join(directory, "observations.ndjson")
  const lines = (await readFile(observationsPath, "utf8")).trim().split("\n")
  await writeFile(observationsPath, `${lines[0] ?? ""}\n`)
}

async function reorderObservationLines(directory: string): Promise<void> {
  const observationsPath = join(directory, "observations.ndjson")
  const lines = (await readFile(observationsPath, "utf8")).trim().split("\n")
  await writeFile(observationsPath, `${[...lines].reverse().join("\n")}\n`)
}

async function truncateObservations(directory: string): Promise<void> {
  const observationsPath = join(directory, "observations.ndjson")
  const content = await readFile(observationsPath, "utf8")
  await writeFile(observationsPath, content.slice(0, 24))
}

async function expectLocalTampered(
  store: RuntimeCaptureStore,
  scenarioId: string,
  sessionId: string,
): Promise<void> {
  const [loaded, loadError] = await store.readLocal(scenarioId, sessionId)
  expect(loaded).toBeNull()
  expect(loadError).not.toBeNull()
  expect(loadError?.length ?? 0).toBeGreaterThan(0)
  const [listed, listError] = await store.listLocal()
  expect(listError).toBeNull()
  const inspection = listed?.find((entry) => entry.session_id === sessionId)
  expect(inspection?.integrity).toBe("tampered")
  expect(inspection?.reasons.length ?? 0).toBeGreaterThan(0)
  const [catalog, catalogError] = await store.catalogLocal()
  expect(catalogError).toBeNull()
  const catalogEntry = catalog?.find((entry) => entry.inspection.session_id === sessionId)
  expect(catalogEntry?.inspection.integrity).toBe("tampered")
  expect(catalogEntry?.session).toBeNull()
  expect(catalogEntry?.observations).toEqual([])
}

async function expectPromotedTampered(
  store: RuntimeCaptureStore,
  scenarioId: string,
): Promise<void> {
  const [replayed, replayError] = await store.replayPromoted(scenarioId)
  expect(replayed).toBeNull()
  expect(replayError).not.toBeNull()
  expect(replayError?.length ?? 0).toBeGreaterThan(0)
  const [listed, listError] = await store.listPromoted()
  expect(listError).toBeNull()
  const inspection = listed?.find((entry) => entry.scenario_id === scenarioId)
  expect(inspection?.integrity).toBe("tampered")
  expect(inspection?.reasons.length ?? 0).toBeGreaterThan(0)
  const [catalog, catalogError] = await store.catalogPromoted()
  expect(catalogError).toBeNull()
  const catalogEntry = catalog?.find((entry) => entry.inspection.scenario_id === scenarioId)
  expect(catalogEntry?.inspection.integrity).toBe("tampered")
  expect(catalogEntry?.session).toBeNull()
  expect(catalogEntry?.observations).toEqual([])
}

interface TamperCase {
  name: string
  mutateLocal: (directory: string) => Promise<void>
  mutatePromoted: (directory: string) => Promise<void>
}

const tamperCases: TamperCase[] = [
  { name: "manifest hash", mutateLocal: mutateManifestHash, mutatePromoted: mutateManifestHash },
  {
    name: "session binding",
    mutateLocal: mutateLocalSessionBinding,
    mutatePromoted: mutatePromotedSessionBinding,
  },
  {
    name: "observation content",
    mutateLocal: mutateObservationContent,
    mutatePromoted: mutateObservationContent,
  },
  {
    name: "observation deletion",
    mutateLocal: deleteObservationLine,
    mutatePromoted: deleteObservationLine,
  },
  {
    name: "observation reordering",
    mutateLocal: reorderObservationLines,
    mutatePromoted: reorderObservationLines,
  },
  {
    name: "observations truncation",
    mutateLocal: truncateObservations,
    mutatePromoted: truncateObservations,
  },
]

describe("artifact tampering", () => {
  for (const tamperCase of tamperCases) {
    test(`rejects a tampered local artifact: ${tamperCase.name}`, async () => {
      const fixture = await writeTamperFixture()
      try {
        await tamperCase.mutateLocal(
          fixture.store.localDirectory(fixture.scenario.id, fixture.sessionId),
        )
        await expectLocalTampered(fixture.store, fixture.scenario.id, fixture.sessionId)
      } finally {
        await removeTemporaryTree(fixture.root)
      }
    }, 10000)

    test(`rejects a tampered promoted artifact: ${tamperCase.name}`, async () => {
      const fixture = await writeTamperFixture()
      try {
        const [promoted, promoteError] = await fixture.store.promote(
          fixture.scenario.id,
          fixture.sessionId,
          fixture.scenario,
        )
        expect(promoteError).toBeNull()
        expect(promoted?.source).toBe("promoted")
        await tamperCase.mutatePromoted(fixture.store.promotedDirectory(fixture.scenario.id))
        await expectPromotedTampered(fixture.store, fixture.scenario.id)
      } finally {
        await removeTemporaryTree(fixture.root)
      }
    }, 10000)
  }
})
