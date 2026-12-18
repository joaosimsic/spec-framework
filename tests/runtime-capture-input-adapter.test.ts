import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { IrEntryPoint } from "../src/analysis/ir"
import { ok, type Result } from "../src/core/result"
import {
  RUNTIME_CAPTURE_ADAPTERS,
  RUNTIME_CAPTURE_DEFAULT_INPUT_ADAPTERS,
  RUNTIME_CAPTURE_SCHEMA_VERSION,
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureReconciliationEngine,
  RuntimeCaptureStaticIndex,
  RuntimeCaptureStore,
  type RuntimeCaptureAdapterKind,
  type RuntimeCaptureInput,
  type RuntimeCaptureInputAdapter,
  type RuntimeCaptureInputAdapterContext,
  type RuntimeCaptureInputAdapterRegistry,
  type RuntimeCaptureScenario,
  type RuntimeObservation,
  type RuntimeSandboxExecution,
  type RuntimeSandboxExit,
  type RuntimeSandboxFailure,
  type RuntimeSandboxOutput,
  type RuntimeSandboxOutputSlice,
  type RuntimeSandboxTextWait,
} from "../src/runtime"
import { RuntimeCaptureStaticLinker } from "../src/runtime/capture-static-linker"
import type { GeneratedSpec } from "../src/spec"
import { WorkbenchCaptureSession } from "../src/workbench/runtime-capture-session"

const validator = new RuntimeCaptureArtifactValidator()

class FakeSandboxOutput implements RuntimeSandboxOutput {
  private cursor = 0

  mark(): number {
    return this.cursor
  }

  since(): RuntimeSandboxOutputSlice {
    return {
      cursor: this.cursor,
      stdoutCharacters: 0,
      stderrCharacters: 0,
      truncated: false,
      sinkPayloadSummary: null,
    }
  }

  waitForText(): Promise<RuntimeSandboxTextWait> {
    return Promise.resolve("matched")
  }

  waitForOutput(): Promise<RuntimeSandboxOutputSlice> {
    return Promise.resolve(this.since())
  }
}

class FakeSandboxExecution implements RuntimeSandboxExecution {
  readonly scenarioId = "SCN-adapter-seam"
  readonly backend = "test-sandbox"
  readonly pid = 4242
  readonly output = new FakeSandboxOutput()
  readonly writtenInputs: string[] = []

  constructor(private readonly mappedEndpointPort: number | null = null) {}

  async writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.writtenInputs.push(value)
    return ok(true)
  }

  closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    if (port === 3000 && this.mappedEndpointPort !== null) {
      return { host, port: this.mappedEndpointPort }
    }
    return { host, port }
  }

  stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  wait(): Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>> {
    return Promise.resolve(ok({ exitCode: 0 }))
  }
}

class StubCaptureInputAdapter implements RuntimeCaptureInputAdapter {
  readonly adapter = "cli"
  readonly receivedInputs: RuntimeCaptureInput[] = []

  async send(
    context: RuntimeCaptureInputAdapterContext,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    this.receivedInputs.push(context.input)
    const inputHash = RuntimeCaptureHash.sha256("stub-input")
    return ok({
      id: RuntimeCaptureIdentity.observation(
        context.scenario.id,
        context.sessionId,
        context.sequence,
        inputHash,
      ),
      session_id: context.sessionId,
      sequence: context.sequence,
      basis: "observed",
      input: { adapter: "cli", summary: "Stub input", hash: inputHash },
      steps: [
        {
          kind: "call",
          ref: null,
          linked: false,
          summary: "Stub input delivered",
          unknown_reason: "stub input is not linked to a static callable",
          timing_ms: 0,
        },
      ],
      result: { status: "unknown", summary: "Stub input delivered; outcome is not observable" },
      unknowns: ["stub input is not linked to a static callable"],
      redactions: ["stub-input"],
    })
  }
}

function captureScenario(): RuntimeCaptureScenario {
  return {
    id: "SCN-adapter-seam",
    name: "adapter seam",
    kind: "start",
    command: "adapter-test-command",
    args: ["status"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 3000 },
    stop: { signal: "SIGTERM", timeout_ms: 500 },
    adapters: ["http", "cli", "queue"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 10000 },
    },
  }
}

function cliEntryPoint(): IrEntryPoint {
  return {
    id: "ENTRY-cli-status",
    nodeId: "SYM-src/cli.ts#status",
    kind: "cli",
    label: "status",
    provenance: "test",
    confidence: "observed",
    metadata: { name: "status" },
  }
}

function cliStaticIndex(): RuntimeCaptureStaticIndex {
  const spec = {
    architecture: { subsystems: [], components: [] },
    boundaries: { endpoints: [], crossings: [] },
    lineage: { nodes: [], paths: [] },
    mappings: [],
    flows: [],
  } as unknown as GeneratedSpec
  return RuntimeCaptureStaticIndex.build({
    snapshot_id: "SNAP-1",
    entry_points: [cliEntryPoint()],
    spec,
  })
}

async function createSession(
  root: string,
  execution: FakeSandboxExecution,
  options: {
    scenario?: RuntimeCaptureScenario
    inputAdapters?: RuntimeCaptureInputAdapterRegistry
    staticIndex?: RuntimeCaptureStaticIndex | null
  } = {},
) {
  const scenarioValue = options.scenario ?? captureScenario()
  const store = new RuntimeCaptureStore(root)
  const sessionId = RuntimeCaptureIdentity.session(scenarioValue.id, "adapter-seam-seed")
  const created = await WorkbenchCaptureSession.create({
    scenario: scenarioValue,
    snapshot: { commit: "a1b2c3d", snapshot_id: "SNAP-1", analyzer_version: "2" },
    sessionId,
    execution,
    store,
    now: () => 1700000000000,
    staticIndex: options.staticIndex ?? null,
    inputAdapters: options.inputAdapters,
  })
  return { created, scenarioValue, sessionId, store }
}

function futureAdapterObservation(adapterKind: string, reason: string): RuntimeObservation {
  const inputHash = RuntimeCaptureHash.sha256(`future-${reason}`)
  return {
    id: RuntimeCaptureIdentity.observation(
      "SCN-adapter-seam",
      "CAP-0123456789abcdef",
      1,
      inputHash,
    ),
    session_id: "CAP-0123456789abcdef",
    sequence: 1,
    basis: "observed",
    input: {
      adapter: adapterKind as RuntimeCaptureAdapterKind,
      summary: "Future input",
      hash: inputHash,
    },
    steps: [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: "Future input delivered",
        unknown_reason: reason,
        timing_ms: 1,
      },
      {
        kind: "unknown",
        ref: null,
        linked: false,
        summary: "Future output",
        unknown_reason: "future output is not linked to a static callable",
        timing_ms: 0,
      },
    ],
    result: { status: "unknown", summary: "Future input delivered" },
    unknowns: ["future input is not linked to a static callable", "future extra unknown"],
    redactions: [],
  }
}

describe("runtime capture input-adapter seam", () => {
  test("default registry keys exactly match the persisted adapter kinds at schema version 1", () => {
    expect(RUNTIME_CAPTURE_ADAPTERS).toEqual(["http", "cli", "queue"])
    expect(RUNTIME_CAPTURE_SCHEMA_VERSION).toBe(1)
    expect(Object.keys(RUNTIME_CAPTURE_DEFAULT_INPUT_ADAPTERS).sort()).toEqual(
      [...RUNTIME_CAPTURE_ADAPTERS].sort(),
    )
    for (const adapterKind of RUNTIME_CAPTURE_ADAPTERS) {
      expect(RUNTIME_CAPTURE_DEFAULT_INPUT_ADAPTERS[adapterKind]?.adapter).toBe(adapterKind)
    }
  })

  test("each registered adapter produces a valid observed observation through session dispatch", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response("ok", { status: 200 })
      },
    })
    const serverPort = server.port
    expect(serverPort).toBeDefined()
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const root = await mkdtemp(join(tmpdir(), "runtime-capture-adapter-seam-"))
      const execution = new FakeSandboxExecution(serverPort)
      const { created, scenarioValue, sessionId, store } = await createSession(root, execution)
      expect(created[1]).toBeNull()
      if (created[0] === null) return
      const session = created[0]

      const cliInput = await session.recordInput({ adapter: "cli", input: "status please" })
      expect(cliInput[1]).toBeNull()
      if (cliInput[0] === null) return
      const httpInput = await session.recordInput({
        adapter: "http",
        request: { method: "GET", url: "http://127.0.0.1:3000/orders" },
      })
      expect(httpInput[1]).toBeNull()
      if (httpInput[0] === null) return
      const queueInput = await session.recordInput({
        adapter: "queue",
        event: { topic: "orders.created" },
      })
      expect(queueInput[1]).toBeNull()
      if (queueInput[0] === null) return

      const observations = [cliInput[0], httpInput[0], queueInput[0]]
      expect(observations.map((observation) => observation.input.adapter)).toEqual([
        "cli",
        "http",
        "queue",
      ])
      expect(observations.map((observation) => observation.sequence)).toEqual([1, 2, 3])
      for (const observation of observations) {
        expect(observation.basis).toBe("observed")
        expect(validator.observation(observation)[1]).toBeNull()
      }
      expect(httpInput[0].result).toEqual({ status: "ok", summary: "HTTP 200" })
      expect(execution.writtenInputs).toHaveLength(2)
      expect(execution.writtenInputs[0]).toBe("status please\n")
      expect(execution.writtenInputs[1]).toContain("orders.created")

      const stopped = await session.stop()
      expect(stopped[1]).toBeNull()

      const [loaded, loadError] = await store.readLocal(scenarioValue.id, sessionId, {
        scenario: scenarioValue,
      })
      expect(loadError).toBeNull()
      if (loaded === null) return
      expect(loaded.observations.map((observation) => observation.input.adapter)).toEqual([
        "cli",
        "http",
        "queue",
      ])
      expect(loaded.manifest.schema_version).toBe(1)
      expect(loaded.manifest.hash_chain).toHaveLength(3)
      expect(loaded.manifest.hash_chain.map((entry) => entry.sequence)).toEqual([1, 2, 3])
    } finally {
      server.stop(true)
    }
  })

  test("a stub adapter injected through the registry persists one observation and stays explicitly unlinked", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-adapter-stub-"))
    const execution = new FakeSandboxExecution()
    const stubAdapter = new StubCaptureInputAdapter()
    const stubAsAdapter: RuntimeCaptureInputAdapter = stubAdapter
    const { created, scenarioValue, sessionId, store } = await createSession(root, execution, {
      inputAdapters: { ...RUNTIME_CAPTURE_DEFAULT_INPUT_ADAPTERS, cli: stubAdapter },
      staticIndex: cliStaticIndex(),
    })
    expect(created[1]).toBeNull()
    if (created[0] === null) return
    const session = created[0]

    expect(
      stubAsAdapter.linkRequest?.({ adapter: "cli", input: "status" }, scenarioValue) ?? null,
    ).toBeNull()

    const recorded = await session.recordInput({ adapter: "cli", input: "status" })
    expect(recorded[1]).toBeNull()
    if (recorded[0] === null) return
    expect(recorded[0].basis).toBe("observed")
    expect(recorded[0].input).toMatchObject({ adapter: "cli", summary: "Stub input" })
    expect(recorded[0].steps[0]).toMatchObject({
      kind: "call",
      ref: null,
      linked: false,
      unknown_reason: "stub input is not linked to a static callable",
    })
    expect(recorded[0].unknowns).toContain("stub input is not linked to a static callable")
    expect(validator.observation(recorded[0])[1]).toBeNull()
    expect(stubAdapter.receivedInputs).toEqual([{ adapter: "cli", input: "status" }])
    expect(execution.writtenInputs).toEqual([])

    const stopped = await session.stop()
    expect(stopped[1]).toBeNull()
    const [loaded, loadError] = await store.readLocal(scenarioValue.id, sessionId, {
      scenario: scenarioValue,
    })
    expect(loadError).toBeNull()
    if (loaded === null) return
    expect(loaded.observations).toHaveLength(1)
    expect(loaded.observations[0]?.input.summary).toBe("Stub input")
    expect(loaded.manifest.hash_chain).toHaveLength(1)
  })

  test("session still rejects undeclared adapters and fails closed for unregistered adapters", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-adapter-reject-"))
    const execution = new FakeSandboxExecution()
    const cliOnlyScenario = { ...captureScenario(), adapters: ["cli" as const] }
    const declared = await createSession(root, execution, { scenario: cliOnlyScenario })
    expect(declared.created[1]).toBeNull()
    if (declared.created[0] === null) return
    const undeclared = await declared.created[0].recordInput({
      adapter: "queue",
      event: { topic: "orders.created" },
    })
    expect(undeclared[0]).toBeNull()
    expect(undeclared[1]?.kind).toBe("invalid")
    expect(undeclared[1]?.message).toContain("scenario does not declare queue adapter")
    expect(execution.writtenInputs).toEqual([])

    const unregisteredRoot = await mkdtemp(join(tmpdir(), "runtime-capture-adapter-missing-"))
    const unregisteredExecution = new FakeSandboxExecution()
    const unregistered = await createSession(unregisteredRoot, unregisteredExecution, {
      inputAdapters: {},
    })
    expect(unregistered.created[1]).toBeNull()
    if (unregistered.created[0] === null) return
    const missing = await unregistered.created[0].recordInput({
      adapter: "cli",
      input: "status",
    })
    expect(missing[0]).toBeNull()
    expect(missing[1]?.kind).toBe("invalid")
    expect(missing[1]?.message).toContain("capture input adapter cli is not registered")
    expect(unregisteredExecution.writtenInputs).toEqual([])
  })

  test("static linker and reconciliation fall back generically for an adapter without a known branch", () => {
    const reason = "no static entry point matches future input"
    const observation = futureAdapterObservation("unregistered-test-kind", reason)
    const unlinked = RuntimeCaptureStaticLinker.apply(observation, "unregistered-test-kind", {
      linked: false,
      reason,
    })
    expect(unlinked.steps[0]).toMatchObject({
      kind: "call",
      ref: null,
      linked: false,
      unknown_reason: reason,
    })
    expect(unlinked.steps[1]).toEqual(observation.steps[1])
    expect(unlinked.unknowns).toEqual([...observation.unknowns, reason])

    const linked = RuntimeCaptureStaticLinker.apply(observation, "unregistered-test-kind", {
      linked: true,
      entry_point: cliEntryPoint(),
    })
    expect(linked.steps[0]).toMatchObject({
      kind: "call",
      ref: "SYM-src/cli.ts#status",
      linked: true,
      unknown_reason: null,
    })
    expect(linked.steps[1]).toEqual(observation.steps[1])
    expect(linked.unknowns).toContain(
      "static entry-point linkage does not prove internal callable execution was observed",
    )

    const unmatched = futureAdapterObservation(
      "unregistered-test-kind",
      "no static http route matches GET /future",
    )
    const findings = new RuntimeCaptureReconciliationEngine().run({
      scenario_id: "SCN-adapter-seam",
      session_id: "CAP-0123456789abcdef",
      observations: [unmatched],
    })
    expect(findings).toHaveLength(1)
    expect(findings[0]?.explanation).toContain("Observed unregistered-test-kind input Future input")
    expect(findings[0]?.recommendation).toContain("observed unregistered-test-kind input")
  })
})
