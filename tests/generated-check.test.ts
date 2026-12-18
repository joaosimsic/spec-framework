import { describe, expect, test } from "bun:test"
import { execFileSync, spawnSync } from "node:child_process"
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GeneratedCheck, VerificationRunRecorder } from "../src/checks"
import type { GeneratedCheckResult } from "../src/checks"
import {
  AnalysisDatabase,
  ProjectRepository,
  SnapshotIdentityFactory,
  SnapshotRepository,
  VerificationRunRepository,
} from "../src/persistence"
import type { VerificationRunDetails } from "../src/persistence"
import { GENERATED_SPEC_VERSION, type GeneratedSpec } from "../src/spec"
import type { GeneratedFinding } from "../src/spec"
import {
  RuntimeCaptureIdentity,
  RuntimeCaptureRedactor,
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
  type RuntimeObservationInput,
  type RuntimeObservationStep,
} from "../src/runtime"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

function validSpec(): GeneratedSpec {
  return {
    version: GENERATED_SPEC_VERSION,
    snapshot: {
      id: "SNAP-1",
      project_id: "PROJ-1",
      commit: "abc123",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "1",
      schema_version: 2,
    },
    project: { id: "PROJ-1", name: "sample", root: ".", language: "typescript" },
    architecture: {
      system: {
        id: "SYS-SAMPLE",
        type: "system",
        label: "SYSTEM sample",
        label_role: "SYSTEM",
        label_anchor: "sample",
        label_evidence: ["spec-framework.json#project.name"],
        parent_id: null,
        summary: "Generated system boundary.",
        confidence: "observed",
        status: "observed",
        provenance: "test",
        evidence: ["test"],
        entry_points: [],
        public_surface: [],
        data_access: [],
        tests: [],
        unknowns: [],
      },
      subsystems: [],
      components: [],
      interfaces: [],
      data_stores: [],
      external_systems: [],
      relationships: [],
      coverage: {
        mapped: [],
        partial: [],
        unmapped: [],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
    },
    boundaries: { endpoints: [], crossings: [] },
    lineage: { nodes: [], paths: [] },
    implementation: { files: [], symbols: [] },
    mappings: [],
    hypotheses: [],
    requirements: [],
    behaviors: [],
    contracts: [],
    verification: [],
    flows: [],
    findings: [],
    evidence: [],
    unknowns: [],
  }
}

function currentRef(): RuntimeCaptureSnapshotRef {
  return { commit: "abc123", snapshot_id: "SNAP-1", analyzer_version: "1" }
}

function staleRef(): RuntimeCaptureSnapshotRef {
  return { commit: "other-commit", snapshot_id: "SNAP-0", analyzer_version: "0" }
}

function scenario(): RuntimeCaptureScenario {
  return {
    id: "SCN-checkout-smoke",
    name: "checkout smoke",
    kind: "start",
    command: "bun",
    args: ["run", "src/server.ts"],
    cwd: ".",
    env_allowlist: ["NODE_ENV", "PORT"],
    readiness: {
      kind: "http",
      target: "http://127.0.0.1:3000/health",
      timeout_ms: 30000,
    },
    stop: { signal: "SIGTERM", timeout_ms: 5000 },
    adapters: ["http", "cli", "queue"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: ["127.0.0.1:3000"],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 300000 },
    },
  }
}

function step(): RuntimeObservationStep {
  return {
    kind: "call",
    ref: "SYM-src/checkout.ts#handler",
    linked: true,
    summary: "checkoutHandler()",
    unknown_reason: null,
    timing_ms: 4,
  }
}

function observation(sessionId: string, input: RuntimeObservationInput): RuntimeObservation {
  return {
    id: RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 1, input.hash),
    session_id: sessionId,
    sequence: 1,
    basis: "observed",
    input,
    steps: [step()],
    result: { status: "ok", summary: "201 Created" },
    unknowns: [],
    redactions: ["authorization", "request-body"],
  }
}

function sessionIdFor(seed: string): string {
  return RuntimeCaptureIdentity.session("SCN-checkout-smoke", seed)
}

function observationsFor(sessionId: string): RuntimeObservation[] {
  const input = RuntimeCaptureRedactor.input(
    "http",
    "POST /checkout",
    JSON.stringify({ authorization: "Bearer secret-token" }),
  )

  return [observation(sessionId, input)]
}

function finding(overrides: Partial<GeneratedFinding> = {}): GeneratedFinding {
  return {
    id: "FIND-REV-001-duplicate-handler",
    rule_id: "REV-001",
    category: "duplicate_behavior",
    family: "deterministic",
    title: "Duplicated handler behavior",
    severity: "warning",
    scope: {
      entry_point_id: null,
      component_id: "SYS-SAMPLE",
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: null,
      session_id: null,
    },
    affected_ids: ["SYS-SAMPLE"],
    evidence: [{ ref: "SYS-SAMPLE", anchor: null, note: "system evidence" }],
    explanation: "The same behavior is implemented twice.",
    recommendation: "Share one implementation.",
    confidence: "inferred",
    unknowns: [],
    comparative: null,
    ...overrides,
  }
}

async function createRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "generated-check-"))
  await writeFile(
    join(root, "spec-framework.json"),
    `${JSON.stringify(
      {
        version: 2,
        checks: [
          {
            id: "pass",
            kind: "test",
            command: ["bun", "-e", "process.exit(0)"],
            workingDirectory: ".",
            timeoutMs: 5000,
          },
        ],
        runtime: { scenarios: [scenario()] },
      },
      null,
      2,
    )}\n`,
  )

  return root
}

async function runCheck(root: string, specimen: GeneratedSpec): Promise<GeneratedCheckResult> {
  const [result, checkError] = await new GeneratedCheck().run(root, specimen)
  expect(checkError).toBeNull()
  if (result === null) throw new Error("generated check unavailable")

  return result
}

async function recordCheck(
  root: string,
  specimen: GeneratedSpec,
  checkResult: GeneratedCheckResult,
): Promise<VerificationRunDetails> {
  const [database, databaseError] = AnalysisDatabase.open(root)
  expect(databaseError).toBeNull()
  if (database === null) throw new Error("analysis database unavailable")
  const [project, projectError] = new ProjectRepository(database).save("sample", root, {
    staticAnalysis: true,
    semanticAnalysis: true,
    flowAnalysis: true,
  })
  expect(projectError).toBeNull()
  if (project === null) throw new Error("project unavailable")
  const identity = SnapshotIdentityFactory.create({
    projectId: project.id,
    commit: "abc123",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "1",
    schemaVersion: 2,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    inputHashes: ["hash-a"],
  })
  const [snapshot, snapshotError] = new SnapshotRepository(database).create({
    id: identity.id,
    projectId: project.id,
    runId: "RUN-1",
    commit: "abc123",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "1",
    schemaVersion: 2,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    fingerprint: identity.fingerprint,
    nodeCount: 0,
    edgeCount: 0,
    flowCount: 0,
    findingCount: 0,
    mapping: null,
    coverage: {
      mapped: [],
      partial: [],
      unmapped: [],
      unassigned: [],
      stale: [],
      ambiguous: [],
      entry_points_without_sinks: [],
      behavior_without_implementation: [],
      external_systems: [],
    },
    createdAt: "2026-12-18T00:00:00.000Z",
  })
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("snapshot unavailable")
  const [details, recordError] = await new VerificationRunRecorder(
    new VerificationRunRepository(database),
  ).record(root, {
    project,
    snapshot,
    spec: specimen,
    check: checkResult,
    now: "2026-12-18T00:00:00.000Z",
  })
  database.close()
  expect(recordError).toBeNull()
  if (details === null) throw new Error("verification run unavailable")

  return details
}

async function writeCapture(
  root: string,
  snapshotRef: RuntimeCaptureSnapshotRef,
  seed: string,
): Promise<{ scenarioId: string; sessionId: string }> {
  const sessionId = sessionIdFor(seed)
  const [written, writeError] = await new RuntimeCaptureStore(root).writeLocal({
    scenario: scenario(),
    session_id: sessionId,
    status: "completed",
    snapshot: snapshotRef,
    observations: observationsFor(sessionId),
  })
  expect(writeError).toBeNull()
  if (written === null) throw new Error("runtime capture unavailable")

  return { scenarioId: written.scenario_id, sessionId }
}

describe("generated check", () => {
  test("passes a valid generated spec with no captures", async () => {
    const root = await createRoot()
    const result = await runCheck(root, validSpec())

    expect(result.errors).toBe(0)
    expect(result.warnings).toBe(0)
    expect(result.findings).toEqual([])
    expect(result.warningFindings).toEqual([])
    expect(result.executions.map((execution) => execution.result)).toEqual(["passed"])
  })

  test("fails on a boundary crossing that references a missing endpoint", async () => {
    const root = await createRoot()
    const specimen = validSpec()
    specimen.boundaries.endpoints.push({
      id: "BND-1",
      kind: "network",
      channel: "https",
      target: { status: "resolved", identity: "https://example.test", reason: null },
      roles: ["source"],
      label: "HTTPS example source",
      evidence: ["SYS-SAMPLE"],
      confidence: "observed",
      unknowns: [],
    })
    specimen.boundaries.crossings.push({
      id: "CROSS-1",
      endpoint_id: "BND-missing",
      role: "source",
      direction: "in",
      owner: { component_id: "SYS-SAMPLE", symbol_id: null, interface_id: null },
      operation: "receive",
      resolution: "resolved",
      basis: "static-inferred",
      evidence: ["SYS-SAMPLE"],
      confidence: "inferred",
      unknowns: [],
    })
    const result = await runCheck(root, specimen)

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain(
      "boundary crossing CROSS-1 references missing endpoint BND-missing",
    )
    const details = await recordCheck(root, specimen, result)
    expect(details.run.result).toBe("failed")
    expect(details.run.errors).toBe(result.errors)
  })

  test("fails on a lineage path that references a missing entry point", async () => {
    const root = await createRoot()
    const specimen = validSpec()
    specimen.lineage.paths.push({
      id: "LIN-1",
      entry_point_id: "ENTRY-missing",
      source_crossing_id: "CROSS-missing",
      sink_crossing_id: null,
      status: "unresolved",
      steps: [
        {
          node_id: "LN-missing",
          branch: { condition: null, case: null, edge: null },
          state: null,
        },
      ],
      unknowns: [{ kind: "unresolved-call", node_id: null, detail: "handler is unresolved" }],
      evidence: [],
      confidence: "unknown",
    })
    const result = await runCheck(root, specimen)

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain(
      "lineage path LIN-1 references missing entry point ENTRY-missing",
    )
    const details = await recordCheck(root, specimen, result)
    expect(details.run.result).toBe("failed")
  })

  test("fails on a finding that references missing evidence", async () => {
    const root = await createRoot()
    const specimen = validSpec()
    specimen.findings.push(
      finding({ evidence: [{ ref: "EVD-missing", anchor: null, note: "missing evidence" }] }),
    )
    const result = await runCheck(root, specimen)

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain(
      "finding FIND-REV-001-duplicate-handler references missing evidence identity EVD-missing",
    )
    const details = await recordCheck(root, specimen, result)
    expect(details.run.result).toBe("failed")
  })

  test("fails on a finding with an invalid evidence family", async () => {
    const root = await createRoot()
    const specimen = validSpec()
    specimen.findings.push(finding({ family: "bogus" as never }))
    const result = await runCheck(root, specimen)

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain("family")
  })

  test("keeps current local and promoted captures silent and leaves files unchanged", async () => {
    const root = await createRoot()
    const { scenarioId, sessionId } = await writeCapture(root, currentRef(), "current-seed")
    const [promoted, promoteError] = await new RuntimeCaptureStore(root).promote(
      scenarioId,
      sessionId,
      scenario(),
    )
    expect(promoteError).toBeNull()
    expect(promoted?.source).toBe("promoted")
    const generatedSpecPath = join(root, "spec", "generated", "spec.gen.json")
    await mkdir(join(root, "spec", "generated"), { recursive: true })
    await writeFile(generatedSpecPath, "sentinel\n")
    const manifestPath = join(root, ".spec", "runtime", scenarioId, sessionId, "manifest.json")
    const manifestBefore = await readFile(manifestPath, "utf8")
    const result = await runCheck(root, validSpec())

    expect(result.errors).toBe(0)
    expect(result.warnings).toBe(0)
    expect(result.findings).toEqual([])
    expect(result.warningFindings).toEqual([])
    expect(await readFile(manifestPath, "utf8")).toBe(manifestBefore)
    expect(await readFile(generatedSpecPath, "utf8")).toBe("sentinel\n")
  })

  test("fails on a tampered local capture artifact", async () => {
    const root = await createRoot()
    const { scenarioId, sessionId } = await writeCapture(root, currentRef(), "tampered-seed")
    const observationsPath = join(
      root,
      ".spec",
      "runtime",
      scenarioId,
      sessionId,
      "observations.ndjson",
    )
    const observationsText = await readFile(observationsPath, "utf8")
    await writeFile(observationsPath, observationsText.replace("201 Created", "200 OK"))
    const specimen = validSpec()
    const result = await runCheck(root, specimen)

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain(`runtime local ${scenarioId}/${sessionId}`)
    expect(result.findings.join("\n")).toContain("manifest hash")
    const details = await recordCheck(root, specimen, result)
    expect(details.run.result).toBe("failed")
    expect(details.run.errors).toBe(result.errors)
  })

  test("fails on a local capture with a missing manifest", async () => {
    const root = await createRoot()
    const sessionId = sessionIdFor("missing-seed")
    await mkdir(join(root, ".spec", "runtime", "SCN-checkout-smoke", sessionId), {
      recursive: true,
    })
    const result = await runCheck(root, validSpec())

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain(
      `runtime local SCN-checkout-smoke/${sessionId}: manifest.json is missing`,
    )
  })

  test("warns on a stale local capture without failing the run", async () => {
    const root = await createRoot()
    const { scenarioId, sessionId } = await writeCapture(root, staleRef(), "stale-seed")
    const specimen = validSpec()
    const result = await runCheck(root, specimen)

    expect(result.errors).toBe(0)
    expect(result.warnings).toBe(1)
    expect(result.warningFindings).toEqual([
      `runtime local ${scenarioId}/${sessionId} is stale for the current snapshot`,
    ])
    const details = await recordCheck(root, specimen, result)
    expect(details.run.result).toBe("passed")
    expect(details.run.errors).toBe(0)
    expect(details.run.warnings).toBe(1)
    expect(details.run.findings.join("\n")).toContain("is stale for the current snapshot")
  })

  test("warns on a stale promoted capture without an error", async () => {
    const root = await createRoot()
    const { scenarioId, sessionId } = await writeCapture(root, staleRef(), "stale-promoted-seed")
    const store = new RuntimeCaptureStore(root)
    const [, promoteError] = await store.promote(scenarioId, sessionId, scenario())
    expect(promoteError).toBeNull()
    const [, deleteError] = await store.deleteLocal(scenarioId, sessionId)
    expect(deleteError).toBeNull()
    const result = await runCheck(root, validSpec())

    expect(result.errors).toBe(0)
    expect(result.warnings).toBe(1)
    expect(result.warningFindings.join("\n")).toContain(`runtime promoted ${scenarioId}/`)
    expect(result.warningFindings.join("\n")).toContain("is stale for the current snapshot")
  })

  test("fails on a tampered promoted capture artifact", async () => {
    const root = await createRoot()
    const { scenarioId, sessionId } = await writeCapture(root, currentRef(), "promoted-seed")
    const [, promoteError] = await new RuntimeCaptureStore(root).promote(
      scenarioId,
      sessionId,
      scenario(),
    )
    expect(promoteError).toBeNull()
    const observationsPath = join(root, "scenarios", scenarioId, "observations.ndjson")
    const observationsText = await readFile(observationsPath, "utf8")
    await writeFile(observationsPath, observationsText.replace("201 Created", "200 OK"))
    const result = await runCheck(root, validSpec())

    expect(result.errors).toBeGreaterThan(0)
    expect(result.findings.join("\n")).toContain(`runtime promoted ${scenarioId}/`)
    expect(result.findings.join("\n")).toContain("manifest hash")
  })
})

interface CliCheckPayload {
  errors: number
  warnings: number
  findings: string[]
  warningFindings: string[]
  verification: { run: { result: string; warnings: number; errors: number } }
}

async function createRepository(): Promise<string> {
  const target = await mkdtemp(join(tmpdir(), "generated-check-cli-"))
  await cp(fixture, target, { recursive: true })
  execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
  execFileSync("git", ["add", "."], { cwd: target })
  execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })

  return target
}

async function analyze(runtime: AnalysisRuntime) {
  const project = runtime.currentProject()
  expect(project).not.toBeNull()
  if (project === null) throw new Error("project unavailable")
  const [job, startError] = runtime.jobs.start(project)
  expect(startError).toBeNull()
  if (job === null) throw new Error("job unavailable")
  for (let attempt = 0; attempt < 200; attempt++) {
    const current = runtime.jobs.get(job.id)
    if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) {
      return { project, job: current }
    }
    await Bun.sleep(50)
  }

  throw new Error("analysis did not finish")
}

function runCli(target: string, args: string[]) {
  return spawnSync("bun", [join(import.meta.dir, "..", "bin", "spec.ts"), ...args], {
    cwd: target,
    encoding: "utf8",
    timeout: 60000,
  })
}

describe("spec check CLI", () => {
  test("shows stale warnings without failing and tampered captures as exit 1", async () => {
    const target = await createRepository()
    await writeFile(
      join(target, "spec-framework.json"),
      `${JSON.stringify(
        {
          version: 2,
          checks: [
            {
              id: "pass",
              kind: "test",
              command: ["bun", "-e", "process.exit(0)"],
              workingDirectory: ".",
              timeoutMs: 5000,
            },
          ],
          runtime: { scenarios: [scenario()] },
        },
        null,
        2,
      )}\n`,
    )
    const [runtime, runtimeError] = await AnalysisRuntime.create(target)
    expect(runtimeError).toBeNull()
    if (runtime === null) return
    const { project, job } = await analyze(runtime)
    expect(job.state).toBe("succeeded")
    const specimen = runtime.spec(project)
    expect(specimen).not.toBeNull()
    if (specimen === null) return
    runtime.close()

    const sessionId = sessionIdFor("cli-stale-seed")
    const staleSnapshot: RuntimeCaptureSnapshotRef = {
      commit: "stale-commit",
      snapshot_id: specimen.snapshot.id,
      analyzer_version: specimen.snapshot.analyzer_version,
    }
    const [written, writeError] = await new RuntimeCaptureStore(target).writeLocal({
      scenario: scenario(),
      session_id: sessionId,
      status: "completed",
      snapshot: staleSnapshot,
      observations: observationsFor(sessionId),
    })
    expect(writeError).toBeNull()
    if (written === null) return

    const jsonRun = runCli(target, ["check", "--json"])
    expect(jsonRun.status).toBe(0)
    const payload = JSON.parse(jsonRun.stdout) as CliCheckPayload
    expect(payload.errors).toBe(0)
    expect(payload.warnings).toBe(1)
    expect(payload.warningFindings.join("\n")).toContain("is stale for the current snapshot")
    expect(payload.verification.run.result).toBe("passed")
    expect(payload.verification.run.warnings).toBe(1)

    const humanRun = runCli(target, ["check"])
    expect(humanRun.status).toBe(0)
    expect(humanRun.stdout).toContain("warnings: 1")
    expect(humanRun.stdout).toContain("warning: runtime local")
    expect(humanRun.stdout).toContain("is stale for the current snapshot")

    const observationsPath = join(
      target,
      ".spec",
      "runtime",
      written.scenario_id,
      sessionId,
      "observations.ndjson",
    )
    const observationsText = await readFile(observationsPath, "utf8")
    await writeFile(observationsPath, observationsText.replace("201 Created", "200 OK"))
    const tamperedRun = runCli(target, ["check", "--json"])
    expect(tamperedRun.status).toBe(1)
    const tamperedPayload = JSON.parse(tamperedRun.stdout) as CliCheckPayload
    expect(tamperedPayload.errors).toBeGreaterThan(0)
    expect(tamperedPayload.findings.join("\n")).toContain("runtime local")
    expect(tamperedPayload.verification.run.result).toBe("failed")
  }, 60000)
})
