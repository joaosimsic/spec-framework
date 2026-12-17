import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import { GENERATED_SPEC_VERSION, GeneratedSpecValidator, type GeneratedSpec } from "../src/spec"
import type { LineageScaleLimits } from "../src/analysis/lineage-types"

const fixture = join(import.meta.dir, "fixtures", "repositories", "lineage-basic")

async function analyze(root: string, lineageLimits?: LineageScaleLimits) {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(
    root,
    scan.files,
    undefined,
    lineageLimits,
  )
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")

  return { scan, snapshot }
}

async function generateSpec(root: string, name: string): Promise<GeneratedSpec> {
  const { scan, snapshot: ir } = await analyze(root)
  const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: name,
    root,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const project: ProjectRecord = {
    id: "PROJ-1",
    name,
    repositoryPath: root,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const snapshot: SnapshotRecord = {
    id: "SNAP-1",
    projectId: project.id,
    runId: "RUN-1",
    commit: "abc",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "2",
    schemaVersion: 3,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    fingerprint: "fixture",
    nodeCount: ir.elements.length,
    edgeCount: ir.relationships.length,
    flowCount: flows.length,
    findingCount: ir.findings.length,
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
    createdAt: "2026-01-01T00:00:00.000Z",
  }

  return new GeneratedSpecBuilder().build({
    root,
    config,
    project,
    snapshot,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    files: scan.files.map((file) => ({ path: file.path })),
    flows,
    callables: ir.callables,
    behaviors: ir.behaviors,
    findings: ir.findings,
    boundaries: ir.boundaries,
    lineage: ir.lineage,
    architecture,
    hypotheses: [],
  })
}

describe("branch-aware lineage model", () => {
  test("emits explicit cutoff-limit truncated paths when configured lineage limits are reached", async () => {
    const { snapshot } = await analyze(fixture, {
      maxExpansionsPerEntry: 1,
      maxPathsPerEntry: 1,
      maxStepsPerPath: 2,
      maxPathsTotal: 2,
    })
    const truncated = snapshot.lineage.paths.filter((path) => path.status === "truncated")
    expect(truncated.length).toBeGreaterThan(0)
    expect(truncated.length).toBeLessThanOrEqual(8)
    for (const path of truncated) {
      expect(path.unknowns.some((unknown) => unknown.kind === "cutoff-limit")).toBe(true)
      expect(path.steps.length).toBeGreaterThan(0)
    }
  })

  test("derives branch-aware source to sink paths with state and explicit unknowns", async () => {
    const { snapshot } = await analyze(fixture)
    const { nodes, paths } = snapshot.lineage
    const nodeById = new Map(nodes.map((node) => [node.id, node]))

    expect(paths.length).toBeGreaterThan(0)
    expect(paths.every((path) => path.status !== "truncated")).toBe(true)
    expect(paths.some((path) => path.status === "complete")).toBe(true)
    expect(paths.some((path) => path.status === "unresolved")).toBe(true)

    const kinds = new Set(nodes.map((node) => node.kind))
    expect(kinds.has("crossing")).toBe(true)
    expect(kinds.has("callable")).toBe(true)
    expect(kinds.has("condition")).toBe(true)
    expect(kinds.has("loop")).toBe(true)
    expect(kinds.has("state")).toBe(true)
    expect(kinds.has("unknown")).toBe(true)

    const trueBranch = paths.find(
      (path) =>
        path.status === "complete" &&
        path.steps.some(
          (step) =>
            step.branch.condition === "input.length > 0" &&
            step.branch.edge === "true" &&
            step.branch.case === null,
        ),
    )
    expect(trueBranch).toBeDefined()
    expect(trueBranch?.sink_crossing_id).not.toBeNull()

    const falseBranch = paths.find(
      (path) =>
        path.status === "complete" &&
        path.steps.some(
          (step) =>
            step.branch.condition === "input.length > 0" &&
            step.branch.edge === "false" &&
            step.branch.case === null,
        ),
    )
    expect(falseBranch).toBeDefined()

    const caseBranch = paths.find((path) =>
      path.steps.some(
        (step) =>
          step.branch.condition === "value" &&
          step.branch.case === "special" &&
          step.branch.edge === "case",
      ),
    )
    expect(caseBranch).toBeDefined()
    expect(caseBranch?.sink_crossing_id).not.toBeNull()

    const defaultBranch = paths.find((path) =>
      path.steps.some(
        (step) =>
          step.branch.condition === "value" &&
          step.branch.case === "default" &&
          step.branch.edge === "default",
      ),
    )
    expect(defaultBranch).toBeDefined()

    const loopStep = paths
      .flatMap((path) => path.steps)
      .find(
        (step) =>
          step.branch.condition?.startsWith("for (const char of input)") === true &&
          step.branch.edge === "body",
      )
    expect(loopStep).toBeDefined()

    const stateSteps = paths.flatMap((path) =>
      path.steps.flatMap((step) => (step.state === null ? [] : [step.state])),
    )
    expect(
      stateSteps.some((state) => state.operation === "declare" && state.target === "raw"),
    ).toBe(true)
    expect(
      stateSteps.some((state) => state.operation === "declare" && state.target === "parsed"),
    ).toBe(true)
    expect(
      stateSteps.some((state) => state.operation === "mutate" && state.target === "counter"),
    ).toBe(true)

    const unknownKinds = new Set(
      paths.flatMap((path) => path.unknowns.map((unknown) => unknown.kind)),
    )
    expect(unknownKinds.has("unresolved-call")).toBe(true)
    expect(unknownKinds.has("unresolved-target")).toBe(true)
    expect(unknownKinds.has("unresolved-branch")).toBe(true)

    const unresolvedCall = paths.find((path) =>
      path.unknowns.some((unknown) => unknown.kind === "unresolved-call"),
    )
    expect(unresolvedCall?.status).toBe("unresolved")
    expect(
      unresolvedCall?.steps.some((step) => nodeById.get(step.node_id)?.kind === "unknown"),
    ).toBe(true)
    expect(
      unresolvedCall?.unknowns.some((unknown) => unknown.detail.includes("handlers[input]")),
    ).toBe(true)

    const cycle = paths.find(
      (path) =>
        path.unknowns.some(
          (unknown) =>
            unknown.kind === "unresolved-branch" && unknown.detail.startsWith("cycle detected"),
        ) && path.steps.at(-1)?.branch.edge === "repeat",
    )
    expect(cycle?.status).toBe("unresolved")
    expect(cycle?.sink_crossing_id).toBeNull()
    expect(cycle?.steps.at(-1)?.branch.condition).toContain("for (const char of input)")

    const noSink = paths.filter((path) => path.sink_crossing_id === null)
    expect(noSink.length).toBeGreaterThan(0)
    for (const path of noSink) {
      expect(path.status).toBe("unresolved")
      expect(path.unknowns.length).toBeGreaterThan(0)
    }
    for (const path of paths.filter((candidate) => candidate.status === "complete")) {
      expect(path.sink_crossing_id).not.toBeNull()
      expect(path.unknowns).toEqual([])
      expect(path.confidence).toBe("inferred")
    }
    for (const path of paths) {
      for (const step of path.steps) {
        expect(nodeById.has(step.node_id)).toBe(true)
      }
      expect(path.id).toStartWith("LIN-")
    }
    expect(nodes.every((node) => node.id.startsWith("LN-"))).toBe(true)
    expect(nodes.every((node) => node.evidence.length > 0)).toBe(true)

    const serialized = JSON.stringify(snapshot.lineage)
    expect(serialized).not.toContain("super-secret-lineage-token")
    expect(serialized).not.toContain("hidden-token")
    expect(serialized).not.toContain("token=")
  })

  test("keeps lineage identities stable when source lines move", async () => {
    const source = await readFile(join(fixture, "src", "pipeline.ts"), "utf8")
    const root = await mkdtemp(join(tmpdir(), "lineage-stability-"))
    const copy = join(root, "lineage-basic")
    await cp(fixture, copy, { recursive: true })
    await writeFile(join(copy, "src", "pipeline.ts"), `\n\n\n${source}`)

    const original = await analyze(fixture)
    const shifted = await analyze(copy)
    expect(shifted.snapshot.lineage.nodes.map((node) => node.id)).toEqual(
      original.snapshot.lineage.nodes.map((node) => node.id),
    )
    expect(shifted.snapshot.lineage.paths.map((path) => path.id)).toEqual(
      original.snapshot.lineage.paths.map((path) => path.id),
    )
    const originalSpec = await generateSpec(fixture, "lineage-basic")
    const shiftedSpec = await generateSpec(copy, "lineage-basic")
    expect(shiftedSpec.lineage.nodes.map((node) => node.id)).toEqual(
      originalSpec.lineage.nodes.map((node) => node.id),
    )
    expect(shiftedSpec.lineage.paths.map((path) => path.id)).toEqual(
      originalSpec.lineage.paths.map((path) => path.id),
    )
  })

  test("carries lineage into generated spec with evidence and path references", async () => {
    const spec = await generateSpec(fixture, "lineage-basic")
    expect(spec.version).toBe(GENERATED_SPEC_VERSION)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(spec)[1]).toBeNull()
    expect(validator.checkReferences(spec)[1]).toBeNull()
    expect(spec.unknowns.length).toBeGreaterThan(0)
    expect(spec.unknowns.every((unknown) => unknown.confidence === "unknown")).toBe(true)
    expect(spec.unknowns.some((unknown) => unknown.source.startsWith("LIN-"))).toBe(true)
    expect(spec.unknowns.some((unknown) => unknown.source.startsWith("BND-"))).toBe(true)
    expect(spec.unknowns.map((unknown) => unknown.id)).toEqual(
      [...spec.unknowns.map((unknown) => unknown.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )

    const evidence = new Set(spec.evidence.map((item) => item.id))
    const crossings = new Map(spec.boundaries.crossings.map((crossing) => [crossing.id, crossing]))
    const behaviorIds = new Set(spec.behaviors.map((behavior) => behavior.id))
    const behaviorNodeIds = new Set(
      spec.behaviors.flatMap((behavior) => behavior.nodes.map((node) => node.id)),
    )
    const nodeIds = new Set(spec.lineage.nodes.map((node) => node.id))
    expect(spec.lineage.nodes.every((node) => node.evidence.every((id) => evidence.has(id)))).toBe(
      true,
    )
    for (const node of spec.lineage.nodes) {
      if (node.ref !== null) {
        expect(
          node.ref.startsWith("BND-") ||
            node.ref.startsWith("CROSS-") ||
            node.ref.startsWith("SYM-") ||
            node.ref.startsWith("BEH-") ||
            node.ref.startsWith("ENTRY-"),
        ).toBe(true)
        expect(
          node.ref.startsWith("BEH-") ||
            node.ref.startsWith("SYM-") ||
            node.ref.startsWith("ENTRY-") ||
            node.ref.startsWith("BND-") ||
            node.ref.startsWith("CROSS-"),
        ).toBe(true)
      }
    }
    for (const path of spec.lineage.paths) {
      expect(crossings.get(path.source_crossing_id)?.role).toBe("source")
      if (path.sink_crossing_id !== null) {
        expect(crossings.get(path.sink_crossing_id)?.role).toBe("sink")
      }
      for (const step of path.steps) {
        expect(nodeIds.has(step.node_id)).toBe(true)
      }
      expect(
        path.evidence.every(
          (reference) =>
            reference.startsWith("CROSS-") ||
            behaviorIds.has(reference) ||
            behaviorNodeIds.has(reference) ||
            reference.startsWith("SYM-"),
        ),
      ).toBe(true)
    }
    expect(spec.lineage.nodes.map((node) => node.id)).toEqual(
      [...spec.lineage.nodes.map((node) => node.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )
    expect(spec.lineage.paths.map((path) => path.id)).toEqual(
      [...spec.lineage.paths.map((path) => path.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )
    expect(JSON.stringify(spec.lineage)).not.toContain("super-secret-lineage-token")
  })

  test("validates lineage structure, identities, references, and complete claims", async () => {
    const spec = await generateSpec(fixture, "lineage-basic")
    const validator = new GeneratedSpecValidator()

    const badKind = structuredClone(spec)
    const badNode = badKind.lineage.nodes[0]
    if (badNode === undefined) throw new Error("lineage node unavailable")
    badNode.kind = "invalid" as never
    expect(validator.check(badKind)[1]).not.toBeNull()

    const missingEvidence = structuredClone(spec)
    const missingNode = missingEvidence.lineage.nodes[0]
    if (missingNode === undefined) throw new Error("lineage node unavailable")
    missingNode.evidence = []
    expect(validator.check(missingEvidence)[1]).not.toBeNull()

    const duplicate = structuredClone(spec)
    const duplicateNode = duplicate.lineage.nodes[0]
    if (duplicateNode === undefined) throw new Error("lineage node unavailable")
    duplicate.lineage.nodes.push(structuredClone(duplicateNode))
    expect(validator.check(duplicate)[1]).toContain("duplicate")

    const missingStep = structuredClone(spec)
    const missingPath = missingStep.lineage.paths[0]
    if (missingPath === undefined) throw new Error("lineage path unavailable")
    missingPath.steps[0]!.node_id = "LN-missing"
    expect(validator.checkReferences(missingStep)[1]).not.toBeNull()

    const missingCrossing = structuredClone(spec)
    const crossingPath = missingCrossing.lineage.paths[0]
    if (crossingPath === undefined) throw new Error("lineage path unavailable")
    crossingPath.source_crossing_id = "CROSS-missing"
    expect(validator.checkReferences(missingCrossing)[1]).not.toBeNull()

    const completeWithoutSink = structuredClone(spec)
    const complete = completeWithoutSink.lineage.paths.find((path) => path.status === "complete")
    if (complete === undefined) throw new Error("complete lineage path unavailable")
    complete.sink_crossing_id = null
    expect(validator.check(completeWithoutSink)[1]).not.toBeNull()

    const nullWithoutUnknown = structuredClone(spec)
    const nullPath = nullWithoutUnknown.lineage.paths.find((path) => path.sink_crossing_id === null)
    if (nullPath === undefined) throw new Error("null sink lineage path unavailable")
    nullPath.unknowns = []
    expect(validator.check(nullWithoutUnknown)[1]).not.toBeNull()
  })
})
