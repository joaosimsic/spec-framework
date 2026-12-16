import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { SnapshotComparator, type SnapshotData } from "../src/analysis/comparison"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { GeneratedBundleWriter } from "../src/bundle"
import { SpecFrameworkConfigLoader } from "../src/config"
import { CanonicalJson } from "../src/core/canonical-json"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import { AnalysisArtifactExporter } from "../src/persistence"
import type { AnnotationRecord } from "../src/persistence"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import {
  GENERATED_SPEC_VERSION,
  GeneratedSpecIdentity,
  GeneratedSpecValidator,
  GeneratedSpecWriter,
  type GeneratedBoundaries,
  type GeneratedFinding,
  type GeneratedFindingEvidence,
  type GeneratedLineage,
  type GeneratedSpec,
} from "../src/spec"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixture = join(import.meta.dir, "fixtures", "repositories", "lineage-basic")
const runtimeFixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

async function analyze(root: string) {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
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

function finding(id: string, overrides: Partial<GeneratedFinding> = {}): GeneratedFinding {
  return {
    id,
    rule_id: "REV-001",
    category: "duplicate_behavior",
    family: "deterministic",
    title: "Finding",
    severity: "warning",
    scope: {
      entry_point_id: null,
      component_id: null,
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: null,
      session_id: null,
    },
    affected_ids: ["CMP-1"],
    evidence: [{ ref: "CMP-1", anchor: null, note: "evidence" }],
    explanation: "Explanation.",
    recommendation: "Recommendation.",
    confidence: "inferred",
    unknowns: [],
    comparative: null,
    ...overrides,
  }
}

function snapshotData(
  id: string,
  findings: GeneratedFinding[],
  boundaries: GeneratedBoundaries,
  lineage: GeneratedLineage,
): SnapshotData {
  return {
    id,
    commit: id,
    elements: [],
    relationships: [],
    flows: [],
    entryPoints: [],
    findings,
    boundaries,
    lineage,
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
  }
}

describe("review findings contract", () => {
  test("emits evidence-bound deterministic findings with stable identities and enum confidence", async () => {
    const spec = await generateSpec(fixture, "lineage-basic")
    expect(spec.version).toBe(GENERATED_SPEC_VERSION)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(spec)[1]).toBeNull()
    expect(validator.checkReferences(spec)[1]).toBeNull()
    expect(spec.findings.length).toBeGreaterThan(0)

    const evidenceIds = new Set([
      ...spec.architecture.components.map((component) => component.id),
      ...spec.implementation.files.map((file) => file.id),
      ...spec.implementation.symbols.map((symbol) => symbol.id),
      ...spec.architecture.relationships.map((relationship) => relationship.id),
    ])
    for (const item of spec.findings) {
      expect(item.family).toBe("deterministic")
      expect(item.id).toStartWith(`FIND-${item.rule_id}-`)
      expect(["observed", "inferred", "ambiguous", "unknown"]).toContain(item.confidence)
      expect(typeof item.confidence).toBe("string")
      expect(item.evidence.length).toBeGreaterThan(0)
      expect(item.comparative).toBeNull()
      for (const evidence of item.evidence) {
        expect(evidence.ref !== null || evidence.anchor !== null).toBe(true)
        if (evidence.ref !== null) {
          expect(
            evidenceIds.has(evidence.ref) ||
              evidence.ref.startsWith("SYM-") ||
              evidence.ref.startsWith("ENTRY-") ||
              evidence.ref.startsWith("BEH-") ||
              evidence.ref.startsWith("BND-") ||
              evidence.ref.startsWith("CROSS-") ||
              evidence.ref.startsWith("LIN-"),
          ).toBe(true)
        }
      }
    }

    const source = await readFile(join(fixture, "src", "pipeline.ts"), "utf8")
    const root = await mkdtemp(join(tmpdir(), "review-finding-stability-"))
    const copy = join(root, "lineage-basic")
    await cp(fixture, copy, { recursive: true })
    await writeFile(join(copy, "src", "pipeline.ts"), `\n\n\n${source}`)
    const shifted = await generateSpec(copy, "lineage-basic")
    expect(shifted.findings.map((item) => item.id)).toEqual(spec.findings.map((item) => item.id))
    expect(
      Math.max(
        ...shifted.findings.flatMap((item) =>
          item.evidence.flatMap((evidence) => evidence.anchor?.line ?? 0),
        ),
      ),
    ).toBeGreaterThan(
      Math.max(
        ...spec.findings.flatMap((item) =>
          item.evidence.flatMap((evidence) => evidence.anchor?.line ?? 0),
        ),
      ),
    )
  })

  test("rejects invalid finding records, numeric confidence, bad references, and runtime scope gaps", async () => {
    const spec = await generateSpec(fixture, "lineage-basic")
    const validator = new GeneratedSpecValidator()

    const numericConfidence = structuredClone(spec)
    numericConfidence.findings[0]!.confidence = 0.8 as never
    expect(validator.check(numericConfidence)[1]).toContain("confidence")

    const emptyEvidence = structuredClone(spec)
    emptyEvidence.findings[0]!.evidence = [{ ref: null, anchor: null, note: "nothing" }]
    expect(validator.check(emptyEvidence)[1]).not.toBeNull()

    const runtimeWithoutScope = structuredClone(spec)
    runtimeWithoutScope.findings[0]!.category = "runtime_dead_behavior"
    expect(validator.check(runtimeWithoutScope)[1]).toContain("runtime")

    const runtimeWithScope = structuredClone(spec)
    runtimeWithScope.findings[0]!.category = "runtime_dead_behavior"
    runtimeWithScope.findings[0]!.scope.scenario_id = "SCN-checkout-smoke"
    runtimeWithScope.findings[0]!.scope.session_id = "CAP-0123456789abcdef"
    expect(validator.check(runtimeWithScope)[1]).toBeNull()

    const runtimeHalfScope = structuredClone(spec)
    runtimeHalfScope.findings[0]!.scope.scenario_id = "SCN-checkout-smoke"
    expect(validator.check(runtimeHalfScope)[1]).toContain("paired")

    const missingRef = structuredClone(spec)
    missingRef.findings[0]!.evidence = [{ ref: "CMP-missing", anchor: null, note: "missing" }]
    expect(validator.checkReferences(missingRef)[1]).toContain("missing evidence identity")

    const missingScope = structuredClone(spec)
    missingScope.findings[0]!.scope.component_id = "CMP-missing"
    expect(validator.checkReferences(missingScope)[1]).toContain("missing component")

    const badComparative = structuredClone(spec)
    badComparative.findings[0]!.comparative = {
      base_snapshot_id: "SNAP-0",
      base_finding_id: badComparative.findings[0]!.id,
      change: "moved" as never,
      evidence_delta: [],
    }
    expect(validator.check(badComparative)[1]).toContain("comparative")

    const aiFinding = finding("HYP-test", {
      family: "ai_hypothesis",
      provider: "fake",
      model: "fake-model",
      prompt_version: "1",
      input_hashes: ["hash"],
    })
    const validAi = structuredClone(spec)
    validAi.findings.push(aiFinding)
    expect(validator.check(validAi)[1]).toBeNull()

    const aiWithoutMetadata = structuredClone(validAi)
    delete aiWithoutMetadata.findings.at(-1)?.model
    expect(validator.check(aiWithoutMetadata)[1]).toContain("provider, model")

    const aiWrongIdentity = structuredClone(validAi)
    aiWrongIdentity.findings.at(-1)!.id = `${GeneratedSpecIdentity.digest("x").slice(0, 16)}`
    expect(validator.check(aiWrongIdentity)[1]).toContain("HYP-")
  })

  test("compares findings by stable identity and lineage boundaries and paths", () => {
    const baseEvidence: GeneratedFindingEvidence = {
      ref: "CMP-1",
      anchor: null,
      note: "same",
    }
    const boundary = (label: string) =>
      ({
        id: "BND-1",
        kind: "network",
        channel: "https",
        target: { status: "resolved", identity: "https://example.test", reason: null },
        roles: ["source"],
        label,
        evidence: ["EVD-1"],
        confidence: "inferred",
        unknowns: [],
      }) as GeneratedBoundaries["endpoints"][number]
    const crossing = {
      id: "CROSS-1",
      endpoint_id: "BND-1",
      role: "source",
      direction: "in",
      owner: { component_id: "CMP-1", symbol_id: null, interface_id: null },
      operation: "read",
      resolution: "resolved",
      basis: "static-inferred",
      evidence: ["EVD-1"],
      confidence: "inferred",
      unknowns: [],
    } as GeneratedBoundaries["crossings"][number]
    const path = {
      id: "LIN-1",
      entry_point_id: "ENTRY-1",
      source_crossing_id: "CROSS-1",
      sink_crossing_id: null,
      status: "unresolved",
      steps: [],
      unknowns: [],
      evidence: [],
      confidence: "ambiguous",
    } as GeneratedLineage["paths"][number]
    const boundaries = (label: string): GeneratedBoundaries => ({
      endpoints: [boundary(label)],
      crossings: [crossing],
    })
    const lineage = (status: "unresolved" | "complete"): GeneratedLineage => ({
      nodes: [],
      paths: [{ ...path, status }],
    })
    const base = snapshotData(
      "SNAP-1",
      [
        finding("FIND-1", { evidence: [baseEvidence] }),
        finding("FIND-2", { evidence: [{ ref: "CMP-1", anchor: null, note: "old" }] }),
        finding("FIND-3"),
      ],
      boundaries("Old label"),
      lineage("unresolved"),
    )
    const current = snapshotData(
      "SNAP-2",
      [
        finding("FIND-1", { evidence: [baseEvidence] }),
        finding("FIND-2", {
          title: "Changed title",
          evidence: [{ ref: "CMP-1", anchor: null, note: "new" }],
        }),
        finding("FIND-4"),
      ],
      { endpoints: [], crossings: [crossing] },
      lineage("complete"),
    )
    const before = JSON.stringify(base)
    const comparison = SnapshotComparator.compare(base, current)
    expect(comparison.findings.added).toEqual(["FIND-4"])
    expect(comparison.findings.resolved).toEqual(["FIND-3"])
    expect(comparison.findings.changed).toEqual(["FIND-2"])
    expect(comparison.findings.persisted).toEqual(["FIND-1"])
    const entries = new Map(comparison.findings.comparative.map((entry) => [entry.id, entry]))
    expect(entries.get("FIND-4")?.comparative?.change).toBe("new")
    expect(entries.get("FIND-2")?.comparative?.change).toBe("changed")
    expect(entries.get("FIND-2")?.comparative?.evidence_delta).toEqual([
      { change: "added", evidence: { ref: "CMP-1", anchor: null, note: "new" } },
      { change: "removed", evidence: { ref: "CMP-1", anchor: null, note: "old" } },
    ])
    expect(entries.get("FIND-3")?.comparative?.change).toBe("resolved")
    expect(entries.get("FIND-3")?.comparative?.evidence_delta).toHaveLength(1)
    expect(comparison.boundaries.endpoints.removed).toEqual(["BND-1"])
    expect(comparison.boundaries.crossings.added).toEqual([])
    expect(comparison.boundaries.crossings.removed).toEqual([])
    expect(comparison.boundaries.crossings.changed).toEqual([])
    expect(comparison.lineage.paths.changed).toEqual(["LIN-1"])
    expect(JSON.stringify(base)).toBe(before)
  })

  test("writes and exports new records canonically for the same fixture snapshot", async () => {
    const spec = await generateSpec(fixture, "lineage-basic")
    expect(spec.boundaries.endpoints.length).toBeGreaterThan(0)
    expect(spec.lineage.paths.length).toBeGreaterThan(0)
    expect(spec.findings.length).toBeGreaterThan(0)
    const shuffledSpec = structuredClone(spec)
    shuffledSpec.boundaries.endpoints.reverse()
    shuffledSpec.boundaries.crossings.reverse()
    for (const endpoint of shuffledSpec.boundaries.endpoints) {
      endpoint.roles.reverse()
      endpoint.evidence.reverse()
      endpoint.unknowns.reverse()
    }
    for (const crossing of shuffledSpec.boundaries.crossings) {
      crossing.evidence.reverse()
      crossing.unknowns.reverse()
    }
    shuffledSpec.lineage.nodes.reverse()
    shuffledSpec.lineage.paths.reverse()
    for (const node of shuffledSpec.lineage.nodes) {
      node.evidence.reverse()
      node.unknowns.reverse()
    }
    for (const path of shuffledSpec.lineage.paths) {
      path.unknowns.reverse()
      path.evidence.reverse()
    }
    shuffledSpec.findings.reverse()
    for (const finding of shuffledSpec.findings) {
      finding.affected_ids.reverse()
      finding.evidence.reverse()
      finding.unknowns.reverse()
    }

    const writerRoot = await mkdtemp(join(tmpdir(), "canonical-writer-"))
    const shuffledRoot = await mkdtemp(join(tmpdir(), "canonical-writer-shuffled-"))
    const [originalPath, originalError] = await new GeneratedSpecWriter(writerRoot).write(spec)
    const [shuffledPath, shuffledError] = await new GeneratedSpecWriter(shuffledRoot).write(
      shuffledSpec,
    )
    expect(originalError).toBeNull()
    expect(shuffledError).toBeNull()
    if (originalPath === null || shuffledPath === null) return
    const originalText = await readFile(originalPath, "utf8")
    const shuffledText = await readFile(shuffledPath, "utf8")
    expect(shuffledText).toBe(originalText)
    expect(originalText).toBe(CanonicalJson.document(JSON.parse(originalText)))
    const canonical = JSON.parse(originalText) as GeneratedSpec
    expect(canonical.boundaries.endpoints.map((endpoint) => endpoint.id)).toEqual(
      [...canonical.boundaries.endpoints.map((endpoint) => endpoint.id)].sort(),
    )
    expect(canonical.lineage.paths.map((path) => path.id)).toEqual(
      [...canonical.lineage.paths.map((path) => path.id)].sort(),
    )
    expect(canonical.findings.map((finding) => finding.id)).toEqual(
      [...canonical.findings.map((finding) => finding.id)].sort(),
    )

    const bundleRoot = await mkdtemp(join(tmpdir(), "canonical-bundle-"))
    const shuffledBundleRoot = await mkdtemp(join(tmpdir(), "canonical-bundle-shuffled-"))
    const [bundle, bundleError] = await new GeneratedBundleWriter().write(bundleRoot, spec)
    const [shuffledBundle, shuffledBundleError] = await new GeneratedBundleWriter().write(
      shuffledBundleRoot,
      shuffledSpec,
    )
    expect(bundleError).toBeNull()
    expect(shuffledBundleError).toBeNull()
    if (bundle === null || shuffledBundle === null) return
    for (const name of [
      "spec.gen.json",
      "boundaries.json",
      "lineage.json",
      "flows.json",
      "findings.json",
      "evidence.json",
      "evidence-labels.json",
      "manifest.json",
    ]) {
      expect(await readFile(join(shuffledBundle.path, name), "utf8")).toBe(
        await readFile(join(bundle.path, name), "utf8"),
      )
    }

    const { snapshot: ir } = await analyze(fixture)
    const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
    const snapshotRecord: SnapshotRecord = {
      id: "SNAP-export",
      projectId: "PROJ-1",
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
    const annotations: AnnotationRecord[] = [
      {
        id: "ANN-2",
        projectId: "PROJ-1",
        snapshotId: "SNAP-export",
        targetKind: "finding",
        targetId: "FIND-2",
        status: "open",
        rationale: "second",
        author: "test",
        createdAt: "2026-01-02T00:00:00.000Z",
      },
      {
        id: "ANN-1",
        projectId: "PROJ-1",
        snapshotId: "SNAP-export",
        targetKind: "finding",
        targetId: "FIND-1",
        status: "open",
        rationale: "first",
        author: "test",
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]
    const shuffledBoundaries = structuredClone(ir.boundaries)
    shuffledBoundaries.endpoints.reverse()
    shuffledBoundaries.crossings.reverse()
    for (const endpoint of shuffledBoundaries.endpoints) {
      endpoint.roles.reverse()
      endpoint.evidence.reverse()
      endpoint.unknowns.reverse()
    }
    for (const crossing of shuffledBoundaries.crossings) {
      crossing.evidence.reverse()
      crossing.unknowns.reverse()
    }
    const shuffledLineage = structuredClone(ir.lineage)
    shuffledLineage.nodes.reverse()
    shuffledLineage.paths.reverse()
    for (const node of shuffledLineage.nodes) {
      node.evidence.reverse()
      node.unknowns.reverse()
    }
    for (const path of shuffledLineage.paths) {
      path.unknowns.reverse()
      path.evidence.reverse()
    }
    const shuffledFindings = structuredClone(ir.findings).reverse()
    for (const finding of shuffledFindings) {
      finding.affected_ids.reverse()
      finding.evidence.reverse()
      finding.unknowns.reverse()
    }
    const exportRoot = await mkdtemp(join(tmpdir(), "canonical-export-"))
    const shuffledExportRoot = await mkdtemp(join(tmpdir(), "canonical-export-shuffled-"))
    const [exportPath, exportError] = await AnalysisArtifactExporter.write(exportRoot, {
      snapshot: snapshotRecord,
      artifacts: [],
      nodes: ir.elements,
      edges: ir.relationships,
      flows,
      callables: ir.callables,
      behaviors: ir.behaviors,
      findings: ir.findings,
      boundaries: ir.boundaries,
      lineage: ir.lineage,
      annotations,
    })
    const [shuffledExportPath, shuffledExportError] = await AnalysisArtifactExporter.write(
      shuffledExportRoot,
      {
        snapshot: snapshotRecord,
        artifacts: [],
        nodes: [...ir.elements].reverse(),
        edges: [...ir.relationships].reverse(),
        flows: [...flows].reverse(),
        callables: [...ir.callables].reverse(),
        behaviors: [...ir.behaviors].reverse(),
        findings: shuffledFindings,
        boundaries: shuffledBoundaries,
        lineage: shuffledLineage,
        annotations: [...annotations].reverse(),
      },
    )
    expect(exportError).toBeNull()
    expect(shuffledExportError).toBeNull()
    if (exportPath === null || shuffledExportPath === null) return
    const exportText = await readFile(exportPath, "utf8")
    const shuffledExportText = await readFile(shuffledExportPath, "utf8")
    expect(shuffledExportText).toBe(exportText)
    expect(exportText).toBe(CanonicalJson.document(JSON.parse(exportText)))
    const exported = JSON.parse(exportText) as {
      findings: GeneratedSpec["findings"]
      boundaries: GeneratedSpec["boundaries"]
      lineage: GeneratedSpec["lineage"]
      annotations: AnnotationRecord[]
    }
    expect(exported.findings.map((finding) => finding.id)).toEqual(
      [...exported.findings.map((finding) => finding.id)].sort(),
    )
    expect(exported.boundaries.endpoints.map((endpoint) => endpoint.id)).toEqual(
      [...exported.boundaries.endpoints.map((endpoint) => endpoint.id)].sort(),
    )
    expect(exported.lineage.paths.map((path) => path.id)).toEqual(
      [...exported.lineage.paths.map((path) => path.id)].sort(),
    )
    expect(exported.annotations.map((annotation) => annotation.id)).toEqual(["ANN-1", "ANN-2"])
  })

  test("keeps local human annotations when findings are replaced", async () => {
    const target = await mkdtemp(join(tmpdir(), "finding-annotations-"))
    await cp(runtimeFixture, target, { recursive: true })
    execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
    execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
    execFileSync("git", ["add", "."], { cwd: target })
    execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })
    const [runtime, runtimeError] = await AnalysisRuntime.create(target)
    expect(runtimeError).toBeNull()
    if (runtime === null) return
    const project = runtime.currentProject()
    expect(project).not.toBeNull()
    if (project === null) return
    const [job] = runtime.jobs.start(project)
    if (job === null) throw new Error("job unavailable")
    for (let attempt = 0; attempt < 200; attempt++) {
      const current = runtime.jobs.get(job.id)
      if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) break
      await Bun.sleep(50)
    }
    const snapshot = runtime.latest(project)
    expect(snapshot).not.toBeNull()
    if (snapshot === null) return
    const findings = runtime.findings.list(snapshot.id)
    expect(findings.length).toBeGreaterThan(0)
    const first = findings[0]!
    runtime.annotations.save({
      id: "ANN-1",
      projectId: project.id,
      snapshotId: snapshot.id,
      targetKind: "finding",
      targetId: first.id,
      status: "confirmed",
      rationale: "Checked by reviewer",
      author: "test",
      createdAt: "2026-01-01T00:00:00.000Z",
    })
    expect(runtime.findings.replace(snapshot.id, findings)[1]).toBeNull()
    const view = runtime.findingsView(snapshot).find((item) => item.id === first.id)
    expect(view?.status).toBe("confirmed")
    expect(view?.annotation).toBe("Checked by reviewer")
    runtime.close()
  }, 20000)
})
