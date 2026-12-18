import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { DiagnosticsConfigFactory } from "../src/diagnostics/config"
import { DiagnosticsEngine } from "../src/diagnostics/engine"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import {
  GeneratedSpecValidator,
  type GeneratedFinding,
  type GeneratedFindingScope,
  type GeneratedSpec,
} from "../src/spec"

const seededFixture = join(import.meta.dir, "fixtures", "repositories", "review-signals")
const cleanControlFixture = join(
  import.meta.dir,
  "fixtures",
  "repositories",
  "review-clean-control",
)

const CONFIDENCE_VALUES = new Set(["observed", "inferred", "ambiguous", "unknown"])

type CrossingSelector = {
  owner_symbol_id: string
  role: string
  channel: string
  target_identity: string | null
}

type LineageSelector = {
  entry_point_id: string
  status?: string
  source_crossing?: CrossingSelector | null
  sink_crossing?: CrossingSelector | null
}

type ScopeSelector = {
  component_owner_symbol_id?: string
  symbol_id?: string
  entry_point_id?: string
}

type AffectedSelector = {
  kind: string
  symbol_ids?: string[]
  crossings?: CrossingSelector[]
  lineage_paths?: LineageSelector[]
  file_ids?: string[]
}

type ExpectedDefect = {
  id: string
  rule_id: string
  category: string
  scope: ScopeSelector
  affected: AffectedSelector
}

type ExpectedDefectInventory = {
  version: number
  fixture: string
  description: string
  defects: ExpectedDefect[]
}

type ReviewerInventory = {
  version: number
  fixture: string
  source_dependent_fair_answers: number
  finding_family: string
  tasks: Array<{
    defect_id: string
    rule_id: string
    category: string
    rubric_topic_id: string
    required_unknowns: string[]
    requires_source: boolean
    finding_family: string
  }>
  crossings: Array<{
    owner_symbol_id: string
    role: string
    channel: string
    target_identity: string | null
    target_status: string
  }>
  lineage_paths: Array<{
    entry_point_id: string
    status: string | null
    source_crossing?: CrossingSelector | null
    sink_crossing?: CrossingSelector | null
  }>
  dynamic_io: Array<{ id: string; symbol_id: string; entry_point_id: string; handling: string }>
  clean_controls: Array<{
    fixture: string
    expected_deterministic_findings: number
    expected_runtime_findings: number
  }>
}

describe("seeded review fixture validation", () => {
  test("inventory covers every static deterministic review detector and category", async () => {
    const inventory = await loadInventory()
    expect(inventory.version).toBe(1)
    expect(inventory.fixture).toBe("review-signals")
    const ruleIds = [...new Set(inventory.defects.map((defect) => defect.rule_id))].sort()
    expect(ruleIds).toEqual([
      "REV-001",
      "REV-002",
      "REV-003",
      "REV-005",
      "REV-006",
      "REV-007",
      "REV-008",
      "REV-009",
      "REV-010",
      "REV-011",
      "REV-012",
      "REV-013",
      "REV-014",
      "REV-015",
      "REV-016",
      "REV-017",
      "REV-018",
      "REV-019",
      "REV-020",
      "REV-021",
      "REV-022",
    ])
    const categories = [...new Set(inventory.defects.map((defect) => defect.category))].sort()
    expect(categories).toEqual([
      "boundary_bypass",
      "boundary_violation",
      "consistency_drift",
      "duplicate_behavior",
      "logic_inefficiency",
      "scattered_behavior",
      "unclear_ownership",
      "unexpected_lineage",
      "unknown_boundary",
    ])
    const defectIds = inventory.defects.map((defect) => defect.id)
    expect(new Set(defectIds).size).toBe(defectIds.length)
    const reviewerInventory = await loadReviewerInventory()
    expect(reviewerInventory.version).toBe(1)
    expect(reviewerInventory.fixture).toBe("review-signals")
    expect(reviewerInventory.source_dependent_fair_answers).toBe(0)
    expect(reviewerInventory.finding_family).toBe("deterministic")
    expect(reviewerInventory.tasks.map((task) => task.defect_id)).toEqual(defectIds)
    expect(reviewerInventory.tasks.every((task) => !task.requires_source)).toBe(true)
    expect(reviewerInventory.tasks.every((task) => task.finding_family === "deterministic")).toBe(
      true,
    )
    expect(reviewerInventory.clean_controls).toEqual([
      {
        fixture: "review-clean-control",
        expected_deterministic_findings: 0,
        expected_runtime_findings: 0,
      },
    ])
    expect(reviewerInventory.dynamic_io.map((entry) => entry.id)).toEqual([
      "dynamic-fetch-dispatch-ingest",
    ])
  })

  test("detects every inventoried defect at full precision with supported evidence", async () => {
    const generatedSpec = await generateSpec(seededFixture, false)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(generatedSpec)[1]).toBeNull()
    expect(validator.checkReferences(generatedSpec)[1]).toBeNull()

    const inventory = await loadInventory()
    const reviewFindings = deterministicReviewFindings(generatedSpec)
    const matchedFindingIds = new Set<string>()
    const missedDefects: string[] = []
    for (const defect of inventory.defects) {
      const matchedFindings = reviewFindings.filter((finding) =>
        matchesDefect(generatedSpec, defect, finding),
      )
      if (matchedFindings.length !== 1) {
        missedDefects.push(defect.id)
        continue
      }
      const matchedFinding = matchedFindings[0]
      if (matchedFinding === undefined) {
        missedDefects.push(defect.id)
        continue
      }
      matchedFindingIds.add(matchedFinding.id)
    }
    const unexpectedFindings = reviewFindings.filter(
      (finding) => !matchedFindingIds.has(finding.id),
    )
    const recall =
      inventory.defects.length === 0 ? 0 : matchedFindingIds.size / inventory.defects.length
    const precision =
      reviewFindings.length === 0 ? 0 : matchedFindingIds.size / reviewFindings.length

    expect(missedDefects).toEqual([])
    expect(unexpectedFindings.map((finding) => finding.id)).toEqual([])
    expect(matchedFindingIds.size).toBe(inventory.defects.length)
    expect(reviewFindings.length).toBe(inventory.defects.length)
    expect(recall).toBe(1)
    expect(precision).toBe(1)
    expect(overclaimViolations(generatedSpec, reviewFindings)).toEqual([])
    expect(generatedSpec.hypotheses).toEqual([])
    expect(generatedSpec.findings.filter((finding) => finding.family === "ai_hypothesis")).toEqual(
      [],
    )
    expect(reviewFindings.every((finding) => finding.family === "deterministic")).toBe(true)
    expect(reviewFindings.filter((finding) => finding.category.startsWith("runtime_"))).toEqual([])

    const reviewerInventory = await loadReviewerInventory()
    const reviewerViolations = reviewerInventoryViolations(
      generatedSpec,
      reviewerInventory,
      inventory,
    )
    expect(reviewerViolations).toEqual([])
  }, 20000)

  test("clean control fixture produces zero deterministic review findings", async () => {
    const generatedSpec = await generateSpec(cleanControlFixture, false)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(generatedSpec)[1]).toBeNull()
    expect(validator.checkReferences(generatedSpec)[1]).toBeNull()
    expect(deterministicReviewFindings(generatedSpec)).toEqual([])
    expect(overclaimViolations(generatedSpec, deterministicReviewFindings(generatedSpec))).toEqual(
      [],
    )
  }, 20000)

  test("repeated and reversed-file analysis yields identical deterministic review findings", async () => {
    const first = await generateSpec(seededFixture, false)
    const repeated = await generateSpec(seededFixture, false)
    const reversed = await generateSpec(seededFixture, true)
    const canonicalFirst = canonicalReviewFindings(deterministicReviewFindings(first))
    expect(canonicalReviewFindings(deterministicReviewFindings(repeated))).toBe(canonicalFirst)
    expect(canonicalReviewFindings(deterministicReviewFindings(reversed))).toBe(canonicalFirst)
  }, 30000)
})

async function loadInventory(): Promise<ExpectedDefectInventory> {
  const inventoryText = await readFile(join(seededFixture, "expected-review-defects.json"), "utf8")
  return JSON.parse(inventoryText) as ExpectedDefectInventory
}

async function loadReviewerInventory(): Promise<ReviewerInventory> {
  const inventoryText = await readFile(
    join(seededFixture, "expected-reviewer-inventory.json"),
    "utf8",
  )
  return JSON.parse(inventoryText) as ReviewerInventory
}

function reviewerInventoryViolations(
  generatedSpec: GeneratedSpec,
  reviewerInventory: ReviewerInventory,
  inventory: ExpectedDefectInventory,
): string[] {
  const violations: string[] = []
  const defectIds = new Set(inventory.defects.map((defect) => defect.id))
  for (const task of reviewerInventory.tasks) {
    if (!defectIds.has(task.defect_id)) {
      violations.push(`${task.defect_id} reviewer task has no seeded defect`)
    }
    if (task.requires_source) {
      violations.push(`${task.defect_id} reviewer task depends on source`)
    }
  }
  const componentIds = new Set(
    generatedSpec.architecture.components.map((component) => component.id),
  )
  const endpointsById = new Map(
    generatedSpec.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint]),
  )
  const crossingsById = new Map(
    generatedSpec.boundaries.crossings.map((crossing) => [crossing.id, crossing]),
  )
  for (const crossingSelector of reviewerInventory.crossings) {
    const crossingId = resolveCrossingId(generatedSpec, {
      owner_symbol_id: crossingSelector.owner_symbol_id,
      role: crossingSelector.role,
      channel: crossingSelector.channel,
      target_identity: crossingSelector.target_identity,
    })
    const crossing = crossingsById.get(crossingId)
    const endpoint = crossing === undefined ? undefined : endpointsById.get(crossing.endpoint_id)
    if (crossing === undefined || endpoint === undefined) {
      violations.push(`${crossingSelector.owner_symbol_id} crossing is unavailable`)
      continue
    }
    if (componentIds.has(endpoint.id) || componentIds.has(crossing.id)) {
      violations.push(`${crossing.id} boundary role is recorded as an internal component`)
    }
    if (crossingSelector.target_identity === null && crossing.resolution === "resolved") {
      violations.push(`${crossing.id} claims a resolved target for an unresolved channel`)
    }
    if (crossingSelector.target_identity !== null && endpoint.target.status !== "resolved") {
      violations.push(`${crossing.id} resolved target identity is not recorded as resolved`)
    }
    if (
      crossingSelector.target_status === "unresolved" &&
      crossingSelector.target_identity === null &&
      endpoint.target.identity !== null
    ) {
      violations.push(`${crossing.id} unresolved target invents a resolved identity`)
    }
  }
  for (const lineageEntry of reviewerInventory.lineage_paths) {
    const selector: LineageSelector = { entry_point_id: lineageEntry.entry_point_id }
    if (lineageEntry.status !== null) selector.status = lineageEntry.status
    if (lineageEntry.source_crossing !== undefined && lineageEntry.source_crossing !== null) {
      selector.source_crossing = lineageEntry.source_crossing
    }
    if (lineageEntry.sink_crossing !== undefined && lineageEntry.sink_crossing !== null) {
      selector.sink_crossing = lineageEntry.sink_crossing
    }
    const matchedIds = resolveLineagePathIds(generatedSpec, selector)
    if (matchedIds.length === 0) {
      violations.push(`${lineageEntry.entry_point_id} inventoried lineage path is unavailable`)
      continue
    }
    for (const pathId of matchedIds) {
      const path = generatedSpec.lineage.paths.find((candidate) => candidate.id === pathId)
      if (path === undefined) continue
      if (lineageEntry.status !== null && path.status !== lineageEntry.status) {
        violations.push(`${path.id} status differs from the inventoried lineage status`)
      }
      if (path.status === "unresolved" && path.unknowns.length === 0) {
        violations.push(`${path.id} is unresolved without an explicit unknown`)
      }
      if (
        path.status === "truncated" &&
        !path.unknowns.some((unknown) => unknown.kind === "cutoff-limit")
      ) {
        violations.push(`${path.id} is truncated without a cutoff-limit unknown`)
      }
    }
  }
  for (const path of generatedSpec.lineage.paths) {
    if (
      path.status === "truncated" &&
      !path.unknowns.some((unknown) => unknown.kind === "cutoff-limit")
    ) {
      violations.push(`${path.id} is truncated without a cutoff-limit unknown`)
    }
    if (path.status === "unresolved" && path.unknowns.length === 0) {
      violations.push(`${path.id} is unresolved without an explicit unknown`)
    }
  }
  const dynamicEntry = reviewerInventory.dynamic_io[0]
  if (dynamicEntry !== undefined) {
    const dynamicCrossingId = resolveCrossingId(generatedSpec, {
      owner_symbol_id: dynamicEntry.symbol_id,
      role: "source",
      channel: "unknown",
      target_identity: null,
    })
    const dynamicPaths = generatedSpec.lineage.paths.filter(
      (path) =>
        path.entry_point_id === dynamicEntry.entry_point_id &&
        path.source_crossing_id === dynamicCrossingId,
    )
    if (dynamicPaths.length === 0) {
      violations.push(`${dynamicEntry.id} dynamic path is dropped from generated lineage`)
    }
    for (const dynamicPath of dynamicPaths) {
      if (dynamicPath.status === "complete") {
        violations.push(
          `${dynamicPath.id} dynamic path is recorded complete over an unresolved target`,
        )
      }
    }
  }
  const unresolvedTasks = reviewerInventory.tasks.filter(
    (task) => task.rule_id === "REV-002" || task.rule_id === "REV-003",
  )
  for (const task of unresolvedTasks) {
    if (task.required_unknowns.length === 0) {
      violations.push(`${task.defect_id} unresolved task has no required explicit unknown`)
    }
  }
  return violations
}

function deterministicReviewFindings(generatedSpec: GeneratedSpec): GeneratedFinding[] {
  return generatedSpec.findings.filter(
    (finding) => finding.family === "deterministic" && finding.rule_id.startsWith("REV-"),
  )
}

function canonicalReviewFindings(findings: GeneratedFinding[]): string {
  const canonical = [...findings]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((finding) => ({
      id: finding.id,
      rule_id: finding.rule_id,
      category: finding.category,
      family: finding.family,
      confidence: finding.confidence,
      scope: finding.scope,
      affected_ids: [...finding.affected_ids].sort(),
      evidence: finding.evidence,
      unknowns: finding.unknowns,
    }))
  return JSON.stringify(canonical)
}

function matchesDefect(
  generatedSpec: GeneratedSpec,
  defect: ExpectedDefect,
  finding: GeneratedFinding,
): boolean {
  if (finding.rule_id !== defect.rule_id) return false
  if (finding.category !== defect.category) return false
  if (!scopeEquals(resolveScope(generatedSpec, defect.scope), finding.scope)) return false
  const expectedAffectedIds = resolveAffectedIds(generatedSpec, defect.affected)
  return JSON.stringify([...finding.affected_ids].sort()) === JSON.stringify(expectedAffectedIds)
}

function scopeEquals(left: GeneratedFindingScope, right: GeneratedFindingScope): boolean {
  return (
    left.entry_point_id === right.entry_point_id &&
    left.component_id === right.component_id &&
    left.symbol_id === right.symbol_id &&
    left.lineage_path_id === right.lineage_path_id &&
    left.scenario_id === right.scenario_id &&
    left.session_id === right.session_id
  )
}

function resolveScope(
  generatedSpec: GeneratedSpec,
  selector: ScopeSelector,
): GeneratedFindingScope {
  const emptyScope: GeneratedFindingScope = {
    entry_point_id: null,
    component_id: null,
    symbol_id: null,
    lineage_path_id: null,
    scenario_id: null,
    session_id: null,
  }
  if (selector.component_owner_symbol_id !== undefined) {
    const ownerBehavior = behaviorForSymbol(generatedSpec, selector.component_owner_symbol_id)
    if (ownerBehavior.owner === null) {
      throw new Error(`component owner unavailable for ${selector.component_owner_symbol_id}`)
    }
    return { ...emptyScope, component_id: ownerBehavior.owner }
  }
  if (selector.symbol_id !== undefined) {
    return { ...emptyScope, symbol_id: selector.symbol_id }
  }
  if (selector.entry_point_id !== undefined) {
    return { ...emptyScope, entry_point_id: selector.entry_point_id }
  }
  return emptyScope
}

function behaviorForSymbol(generatedSpec: GeneratedSpec, symbolId: string) {
  const behavior = generatedSpec.behaviors.find((candidate) => candidate.symbol_id === symbolId)
  if (behavior === undefined) throw new Error(`behavior unavailable for ${symbolId}`)
  return behavior
}

function resolveAffectedIds(generatedSpec: GeneratedSpec, affected: AffectedSelector): string[] {
  switch (affected.kind) {
    case "symbols":
      return [...(affected.symbol_ids ?? [])].sort()
    case "files":
      return [...(affected.file_ids ?? [])].sort()
    case "behaviors":
      return (affected.symbol_ids ?? [])
        .map((symbolId) => behaviorForSymbol(generatedSpec, symbolId).id)
        .sort()
    case "crossings":
      return (affected.crossings ?? [])
        .map((selector) => resolveCrossingId(generatedSpec, selector))
        .sort()
    case "lineage_paths":
      return (affected.lineage_paths ?? [])
        .flatMap((selector) => resolveLineagePathIds(generatedSpec, selector))
        .sort()
    default:
      throw new Error(`unknown affected kind ${affected.kind}`)
  }
}

function resolveCrossingId(generatedSpec: GeneratedSpec, selector: CrossingSelector): string {
  const endpoints = new Map(
    generatedSpec.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint]),
  )
  const matches = generatedSpec.boundaries.crossings.filter((crossing) => {
    const endpoint = endpoints.get(crossing.endpoint_id)
    if (endpoint === undefined) return false
    if (crossing.owner.symbol_id !== selector.owner_symbol_id) return false
    if (crossing.role !== selector.role) return false
    if (endpoint.channel !== selector.channel) return false
    return endpoint.target.identity === selector.target_identity
  })
  if (matches.length !== 1) {
    throw new Error(
      `expected one crossing for ${selector.owner_symbol_id} ${selector.role} ${selector.channel}, got ${matches.length}`,
    )
  }
  const match = matches[0]
  if (match === undefined) throw new Error("crossing match unavailable")
  return match.id
}

function resolveLineagePathIds(generatedSpec: GeneratedSpec, selector: LineageSelector): string[] {
  const sourceCrossingId =
    selector.source_crossing === undefined
      ? undefined
      : selector.source_crossing === null
        ? null
        : resolveCrossingId(generatedSpec, selector.source_crossing)
  const sinkCrossingId =
    selector.sink_crossing === undefined
      ? undefined
      : selector.sink_crossing === null
        ? null
        : resolveCrossingId(generatedSpec, selector.sink_crossing)
  return generatedSpec.lineage.paths
    .filter((path) => {
      if (path.entry_point_id !== selector.entry_point_id) return false
      if (selector.status !== undefined && path.status !== selector.status) return false
      if (sourceCrossingId !== undefined && path.source_crossing_id !== sourceCrossingId)
        return false
      if (sinkCrossingId !== undefined && path.sink_crossing_id !== sinkCrossingId) return false
      return true
    })
    .map((path) => path.id)
    .sort()
}

function knownIdentityIds(generatedSpec: GeneratedSpec): Set<string> {
  const conceptual = [
    generatedSpec.architecture.system.id,
    ...generatedSpec.architecture.subsystems.map((element) => element.id),
    ...generatedSpec.architecture.components.map((element) => element.id),
    ...generatedSpec.architecture.interfaces.map((element) => element.id),
    ...generatedSpec.architecture.data_stores.map((element) => element.id),
    ...generatedSpec.architecture.external_systems.map((element) => element.id),
  ]
  const implementation = [
    ...generatedSpec.implementation.files.map((file) => file.id),
    ...generatedSpec.implementation.symbols.map((symbol) => symbol.id),
  ]
  const entryPoints = [
    ...generatedSpec.requirements.flatMap((record) =>
      record.entry_point === null ? [] : [record.entry_point],
    ),
    ...generatedSpec.flows.map((flow) => flow.entryPointId),
  ]
  return new Set([
    ...conceptual,
    ...implementation,
    ...entryPoints,
    ...generatedSpec.evidence.map((item) => item.id),
    ...generatedSpec.lineage.paths.map((path) => path.id),
    ...generatedSpec.lineage.nodes.map((node) => node.id),
    ...generatedSpec.behaviors.map((behavior) => behavior.id),
    ...generatedSpec.boundaries.endpoints.map((endpoint) => endpoint.id),
    ...generatedSpec.boundaries.crossings.map((crossing) => crossing.id),
    ...generatedSpec.mappings.map((mapping) => mapping.id),
    ...generatedSpec.architecture.relationships.map((relationship) => relationship.id),
    ...generatedSpec.requirements.map((record) => record.id),
    ...generatedSpec.contracts.map((record) => record.id),
    ...generatedSpec.verification.map((record) => record.id),
    ...generatedSpec.flows.map((flow) => flow.id),
    ...generatedSpec.unknowns.map((unknown) => unknown.id),
    ...generatedSpec.hypotheses.map((hypothesis) => hypothesis.id),
    ...generatedSpec.findings.map((finding) => finding.id),
  ])
}

function unresolvedIdentityIds(generatedSpec: GeneratedSpec): Set<string> {
  return new Set([
    ...generatedSpec.lineage.paths
      .filter((path) => path.status !== "complete")
      .map((path) => path.id),
    ...generatedSpec.boundaries.crossings
      .filter((crossing) => crossing.resolution !== "resolved")
      .map((crossing) => crossing.id),
    ...generatedSpec.boundaries.endpoints
      .filter((endpoint) => endpoint.target.status !== "resolved")
      .map((endpoint) => endpoint.id),
  ])
}

function overclaimViolations(generatedSpec: GeneratedSpec, findings: GeneratedFinding[]): string[] {
  const knownIds = knownIdentityIds(generatedSpec)
  const unresolvedIds = unresolvedIdentityIds(generatedSpec)
  const violations: string[] = []
  for (const finding of findings) {
    if (!finding.id.startsWith(`FIND-${finding.rule_id}-`)) {
      violations.push(`${finding.id} does not use the deterministic finding identity`)
    }
    if (finding.family !== "deterministic") {
      violations.push(`${finding.id} is not a deterministic finding`)
    }
    if (!CONFIDENCE_VALUES.has(finding.confidence)) {
      violations.push(`${finding.id} has a non-enum confidence`)
    }
    if (finding.evidence.length === 0) {
      violations.push(`${finding.id} has no evidence`)
    }
    if (finding.affected_ids.length === 0) {
      violations.push(`${finding.id} has no affected identities`)
    }
    for (const evidenceItem of finding.evidence) {
      if (evidenceItem.ref === null || !knownIds.has(evidenceItem.ref)) {
        violations.push(`${finding.id} cites unresolvable evidence ${evidenceItem.ref}`)
      }
    }
    for (const affectedId of finding.affected_ids) {
      if (!knownIds.has(affectedId)) {
        violations.push(`${finding.id} affects missing identity ${affectedId}`)
      }
    }
    const evidenceRefs = finding.evidence.flatMap((item) => (item.ref === null ? [] : [item.ref]))
    const touchesUnresolved =
      evidenceRefs.some((reference) => unresolvedIds.has(reference)) ||
      finding.affected_ids.some((affectedId) => unresolvedIds.has(affectedId))
    if (touchesUnresolved && finding.unknowns.length === 0) {
      violations.push(`${finding.id} hides unresolved evidence without explicit unknowns`)
    }
    if (finding.confidence === "observed" && (finding.unknowns.length > 0 || touchesUnresolved)) {
      violations.push(`${finding.id} claims observed certainty over unresolved evidence`)
    }
    if (
      finding.category.startsWith("runtime_") &&
      (finding.scope.scenario_id === null || finding.scope.session_id === null)
    ) {
      violations.push(`${finding.id} is a runtime finding without scenario and session scope`)
    }
  }
  return violations
}

async function generateSpec(fixtureRoot: string, reversedFiles: boolean): Promise<GeneratedSpec> {
  const [scan, scanError] = await new RepositoryScanner().scan(fixtureRoot)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const files = reversedFiles ? [...scan.files].reverse() : scan.files
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(fixtureRoot, files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")
  const flows = new FlowAnalyzer().analyze(
    snapshot.elements,
    snapshot.relationships,
    snapshot.entryPoints,
  )
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: basename(fixtureRoot),
    root: fixtureRoot,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(fixtureRoot).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const coverage = architecture.architecture.coverage
  const diagnostics = new DiagnosticsEngine().run({
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    coverage,
    components: architecture.architecture.components,
    architecture: architecture.architecture,
    implementation: architecture.implementation,
    mappings: architecture.mappings,
    behaviors: snapshot.behaviors,
    boundaries: snapshot.boundaries,
    lineage: snapshot.lineage,
    config: DiagnosticsConfigFactory.fromRecord(config.diagnostics),
  })
  const project: ProjectRecord = {
    id: "PROJ-1",
    name: basename(fixtureRoot),
    repositoryPath: fixtureRoot,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const snapshotRecord: SnapshotRecord = {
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
    nodeCount: snapshot.elements.length,
    edgeCount: snapshot.relationships.length,
    flowCount: flows.length,
    findingCount: snapshot.findings.length + diagnostics.length,
    mapping: null,
    coverage,
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  return new GeneratedSpecBuilder().build({
    root: fixtureRoot,
    config,
    project,
    snapshot: snapshotRecord,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    files: scan.files.map((file) => ({ path: file.path })),
    flows,
    callables: snapshot.callables,
    behaviors: snapshot.behaviors,
    findings: [...snapshot.findings, ...diagnostics],
    boundaries: snapshot.boundaries,
    lineage: snapshot.lineage,
    architecture,
    hypotheses: [],
  })
}
