import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import type { IrEntryPoint } from "../src/analysis/ir"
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
import {
  RUNTIME_CAPTURE_SCHEMA_VERSION,
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureHash,
  RuntimeCaptureStaticIndex,
  RuntimeCaptureStore,
  type RuntimeCaptureLoaded,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
} from "../src/runtime"

const seededFixture = join(import.meta.dir, "fixtures", "repositories", "review-capture")
const cleanCaptureFixture = join(
  import.meta.dir,
  "fixtures",
  "repositories",
  "review-capture-clean",
)
const cleanControlFixture = join(
  import.meta.dir,
  "fixtures",
  "repositories",
  "review-clean-control",
)
const seededScenarioId = "SCN-review-capture"
const cleanScenarioId = "SCN-review-capture-clean"
const defaultBinding: RuntimeCaptureSnapshotRef = {
  commit: "abc",
  snapshot_id: "SNAP-1",
  analyzer_version: "2",
}

const CONFIDENCE_VALUES = new Set(["observed", "inferred", "ambiguous", "unknown"])
const LINKAGE_SCOPE_UNKNOWN =
  "static entry-point linkage does not prove internal callable execution was observed"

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
  scenario_id?: string
}

type AffectedSelector = {
  kind: string
  symbol_ids?: string[]
  crossings?: CrossingSelector[]
  lineage_paths?: LineageSelector[]
  file_ids?: string[]
  input_summaries?: string[]
}

type ExpectedDefect = {
  id: string
  rule_id: string
  category: string
  scope: ScopeSelector
  affected: AffectedSelector
}

type ExpectedObservation = {
  sequence: number
  topic: string
  linkage: string
  symbol_id?: string
  entry_point_id?: string
  unknown_reason?: string
}

type ExpectedCaptureInventory = {
  version: number
  fixture: string
  description: string
  scenario_id: string
  defects: ExpectedDefect[]
  observations: ExpectedObservation[]
}

type ReviewerCaptureInventory = {
  version: number
  fixture: string
  scope: string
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
  clean_controls: Array<{
    fixture: string
    expected_deterministic_findings: number
    expected_runtime_findings: number
  }>
  runtime_capture: {
    scenario_id: string
    replay: string
    claims_no_internal_observation: boolean
    observations: ExpectedObservation[]
  } | null
}

interface UnifiedFinding {
  id: string
  rule_id: string
  category: string
  family: string
  confidence: string
  scope: GeneratedFindingScope
  affected_ids: string[]
  evidence: Array<{ ref: string | null; anchor: unknown; note: string }>
  unknowns: string[]
}

interface FixtureAnalysis {
  spec: GeneratedSpec
  entryPoints: IrEntryPoint[]
}

describe("seeded capture review fixture validation", () => {
  test("inventory covers duplicated behavior, boundary defects, and the runtime defect", async () => {
    const inventory = await loadInventory()
    expect(inventory.version).toBe(1)
    expect(inventory.fixture).toBe("review-capture")
    expect(inventory.scenario_id).toBe(seededScenarioId)
    const ruleIds = [...new Set(inventory.defects.map((defect) => defect.rule_id))].sort()
    expect(ruleIds).toEqual(["REV-001", "REV-003", "REV-004", "REV-010", "REV-011"])
    const categories = [...new Set(inventory.defects.map((defect) => defect.category))].sort()
    expect(categories).toEqual([
      "boundary_bypass",
      "boundary_violation",
      "duplicate_behavior",
      "runtime_unexpected_path",
      "unknown_boundary",
    ])
    const defectIds = inventory.defects.map((defect) => defect.id)
    expect(new Set(defectIds).size).toBe(defectIds.length)
    expect(inventory.observations.map((observation) => observation.sequence)).toEqual([1, 2])
    expect(inventory.observations.map((observation) => observation.linkage)).toEqual([
      "matched",
      "unmatched",
    ])
    const reviewerInventory = await loadReviewerInventory()
    expect(reviewerInventory.version).toBe(1)
    expect(reviewerInventory.fixture).toBe("review-capture")
    expect(reviewerInventory.source_dependent_fair_answers).toBe(0)
    expect(reviewerInventory.finding_family).toBe("deterministic")
    expect(reviewerInventory.tasks.map((task) => task.defect_id)).toEqual(
      inventory.defects.map((defect) => defect.id),
    )
    expect(reviewerInventory.tasks.every((task) => !task.requires_source)).toBe(true)
    expect(
      reviewerInventory.tasks.find((task) => task.rule_id === "REV-004")?.rubric_topic_id,
    ).toBe("runtime-capture-interpretation")
    expect(reviewerInventory.runtime_capture?.scenario_id).toBe(seededScenarioId)
    expect(reviewerInventory.runtime_capture?.replay).toContain("without a live process")
    expect(reviewerInventory.runtime_capture?.claims_no_internal_observation).toBe(true)
    expect(reviewerInventory.runtime_capture?.observations).toEqual(inventory.observations)
    expect(reviewerInventory.clean_controls.map((control) => control.fixture)).toEqual([
      "review-capture-clean",
      "review-clean-control",
    ])
    expect(
      reviewerInventory.clean_controls.every(
        (control) =>
          control.expected_deterministic_findings === 0 && control.expected_runtime_findings === 0,
      ),
    ).toBe(true)
  })

  test("detects every inventoried defect at full precision from captured evidence", async () => {
    const inventory = await loadInventory()
    const loaded = await loadPromotedCapture(seededFixture, seededScenarioId)
    expect(loaded.integrity).toBe("valid")
    expect(loaded.manifest.scenario_id).toBe(seededScenarioId)
    expect(loaded.manifest.session_id).toBe(loaded.session.id)
    expect(loaded.manifest.commit).toBe(loaded.session.binding.commit)
    expect(loaded.manifest.snapshot_id).toBe(loaded.session.binding.snapshot_id)
    expect(loaded.manifest.analyzer_version).toBe(loaded.session.binding.analyzer_version)
    expect(loaded.manifest.scenario_hash).toBe(loaded.session.binding.scenario_hash)
    expect(loaded.manifest.session_hash).toBe(loaded.session.binding.session_hash)
    expect(RuntimeCaptureHash.isSha256(loaded.manifest.scenario_hash)).toBe(true)
    expect(RuntimeCaptureHash.isSha256(loaded.manifest.session_hash)).toBe(true)
    const validator = new RuntimeCaptureArtifactValidator()
    expect(
      validator.dataset({
        version: RUNTIME_CAPTURE_SCHEMA_VERSION,
        sessions: [loaded.session],
        observations: loaded.observations,
      })[1],
    ).toBeNull()
    expect(validator.manifest(loaded.manifest)[1]).toBeNull()
    expect(
      captureHonestyViolations(loaded, await artifactText(seededFixture, seededScenarioId)),
    ).toEqual([])

    const binding = snapshotBinding(loaded)
    const analysis = await generateSpec(seededFixture, false, binding)
    const specValidator = new GeneratedSpecValidator()
    expect(specValidator.check(analysis.spec)[1]).toBeNull()
    expect(specValidator.checkReferences(analysis.spec)[1]).toBeNull()

    const index = RuntimeCaptureStaticIndex.build({
      snapshot_id: binding.snapshot_id,
      entry_points: analysis.entryPoints,
      spec: analysis.spec,
    })
    expect(index.matchesSnapshot(loaded.session.binding.snapshot_id)).toBe(true)

    const linkedObservations: RuntimeObservation[] = []
    for (const expectation of inventory.observations) {
      const storedObservation = loaded.observations.find(
        (observation) => observation.sequence === expectation.sequence,
      )
      if (storedObservation === undefined) throw new Error("captured observation unavailable")
      expect(storedObservation.input.adapter).toBe("queue")
      expect(storedObservation.input.summary).toBe(`Event ${expectation.topic}`)
      const relinked = index.linkObservation(storedObservation, {
        adapter: "queue",
        topic: expectation.topic,
      })
      expect(relinked.observation).toEqual(storedObservation)
      linkedObservations.push(relinked.observation)
      if (expectation.linkage === "matched") {
        if (relinked.link === null) throw new Error("expected a matched capture link")
        if (expectation.symbol_id === undefined || expectation.entry_point_id === undefined) {
          throw new Error("matched observation expectation is incomplete")
        }
        expect(relinked.link.ref).toBe(expectation.symbol_id)
        expect(relinked.link.entry_point_ids).toContain(expectation.entry_point_id)
        expect(relinked.link.component_ids.length).toBeGreaterThan(0)
        expect(relinked.link.flow_ids.length).toBeGreaterThan(0)
        expect(relinked.link.lineage_path_ids.length).toBeGreaterThan(0)
        expect(relinked.link.boundary_crossing_ids.length).toBeGreaterThan(0)
        expect(relinked.observation.steps.every((step) => step.linked && step.ref !== null)).toBe(
          true,
        )
        expect(relinked.observation.unknowns).toContain(LINKAGE_SCOPE_UNKNOWN)
        expect(index.observationLinks([relinked.observation])).toEqual([relinked.link])
        continue
      }
      if (expectation.unknown_reason === undefined) {
        throw new Error("unmatched observation expectation is incomplete")
      }
      expect(relinked.link).toBeNull()
      expect(relinked.observation.steps[0]?.unknown_reason).toBe(expectation.unknown_reason)
      expect(relinked.observation.unknowns).toContain(expectation.unknown_reason)
    }

    const runtimeFindings = index.reconcile(loaded.session, linkedObservations)
    const findings = [
      ...deterministicReviewFindings(analysis.spec).map(toUnifiedFinding),
      ...runtimeFindings.map(toUnifiedFinding),
    ]
    const matchedFindingIds = new Set<string>()
    const missedDefects: string[] = []
    for (const defect of inventory.defects) {
      const matchedFindings = findings.filter((finding) =>
        matchesDefect(analysis.spec, loaded, defect, finding),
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
    const unexpectedFindings = findings.filter((finding) => !matchedFindingIds.has(finding.id))
    const recall =
      inventory.defects.length === 0 ? 0 : matchedFindingIds.size / inventory.defects.length
    const precision = findings.length === 0 ? 0 : matchedFindingIds.size / findings.length

    expect(missedDefects).toEqual([])
    expect(unexpectedFindings.map((finding) => finding.id)).toEqual([])
    expect(matchedFindingIds.size).toBe(inventory.defects.length)
    expect(findings.length).toBe(inventory.defects.length)
    expect(recall).toBe(1)
    expect(precision).toBe(1)
    expect(overclaimViolations(analysis.spec, loaded, findings)).toEqual([])
    expect(analysis.spec.hypotheses).toEqual([])
    expect(findings.every((finding) => finding.family === "deterministic")).toBe(true)
    expect(findings.filter((finding) => finding.rule_id === "REV-004")).toHaveLength(1)

    const reviewerInventory = await loadReviewerInventory()
    expect(reviewerInventoryViolations(analysis.spec, reviewerInventory, inventory)).toEqual([])
    const runtimeTask = reviewerInventory.tasks.find((task) => task.rule_id === "REV-004")
    expect(runtimeTask?.required_unknowns).toEqual([
      "unmatched orders.missing observation remains explicitly unlinked within SCN-review-capture",
    ])
    const runtimeFinding = findings.find((finding) => finding.rule_id === "REV-004")
    expect(runtimeFinding?.scope.scenario_id).toBe(seededScenarioId)
    expect(runtimeFinding?.scope.session_id).toBe(loaded.session.id)
  }, 30000)

  test("clean capture and clean control produce zero review and runtime findings", async () => {
    const loaded = await loadPromotedCapture(cleanCaptureFixture, cleanScenarioId)
    expect(
      captureHonestyViolations(loaded, await artifactText(cleanCaptureFixture, cleanScenarioId)),
    ).toEqual([])
    const binding = snapshotBinding(loaded)
    const analysis = await generateSpec(cleanCaptureFixture, false, binding)
    const specValidator = new GeneratedSpecValidator()
    expect(specValidator.check(analysis.spec)[1]).toBeNull()
    expect(specValidator.checkReferences(analysis.spec)[1]).toBeNull()
    expect(deterministicReviewFindings(analysis.spec)).toEqual([])

    const index = RuntimeCaptureStaticIndex.build({
      snapshot_id: binding.snapshot_id,
      entry_points: analysis.entryPoints,
      spec: analysis.spec,
    })
    const linkedObservations = loaded.observations.map((observation) => {
      const topic = observation.input.summary.replace(/^Event /, "")
      const relinked = index.linkObservation(observation, { adapter: "queue", topic })
      expect(relinked.link).not.toBeNull()
      expect(relinked.observation).toEqual(observation)
      return relinked.observation
    })
    expect(index.reconcile(loaded.session, linkedObservations)).toEqual([])
    expect(
      overclaimViolations(
        analysis.spec,
        loaded,
        deterministicReviewFindings(analysis.spec).map(toUnifiedFinding),
      ),
    ).toEqual([])

    const controlAnalysis = await generateSpec(cleanControlFixture, false, defaultBinding)
    expect(specValidator.check(controlAnalysis.spec)[1]).toBeNull()
    expect(specValidator.checkReferences(controlAnalysis.spec)[1]).toBeNull()
    expect(deterministicReviewFindings(controlAnalysis.spec)).toEqual([])
  }, 30000)

  test("repeated and reversed-file analysis yields identical findings, linkage, and runtime findings", async () => {
    const inventory = await loadInventory()
    const loaded = await loadPromotedCapture(seededFixture, seededScenarioId)
    const binding = snapshotBinding(loaded)
    const first = await generateSpec(seededFixture, false, binding)
    const repeated = await generateSpec(seededFixture, false, binding)
    const reversed = await generateSpec(seededFixture, true, binding)
    const canonicalFirst = canonicalFindings(deterministicReviewFindings(first.spec))
    expect(canonicalFindings(deterministicReviewFindings(repeated.spec))).toBe(canonicalFirst)
    expect(canonicalFindings(deterministicReviewFindings(reversed.spec))).toBe(canonicalFirst)

    const linkageFor = (analysis: FixtureAnalysis): string => {
      const index = RuntimeCaptureStaticIndex.build({
        snapshot_id: binding.snapshot_id,
        entry_points: analysis.entryPoints,
        spec: analysis.spec,
      })
      const linked = inventory.observations.map((expectation) => {
        const storedObservation = loaded.observations.find(
          (observation) => observation.sequence === expectation.sequence,
        )
        if (storedObservation === undefined) throw new Error("captured observation unavailable")
        return index.linkObservation(storedObservation, {
          adapter: "queue",
          topic: expectation.topic,
        })
      })
      const runtimeFindings = index.reconcile(
        loaded.session,
        linked.map((linkedObservation) => linkedObservation.observation),
      )
      return JSON.stringify({ linked, runtimeFindings })
    }
    expect(linkageFor(repeated)).toBe(linkageFor(first))
    expect(linkageFor(reversed)).toBe(linkageFor(first))
  }, 30000)
})

async function loadInventory(): Promise<ExpectedCaptureInventory> {
  const inventoryText = await readFile(join(seededFixture, "expected-capture-defects.json"), "utf8")
  return JSON.parse(inventoryText) as ExpectedCaptureInventory
}

async function loadReviewerInventory(): Promise<ReviewerCaptureInventory> {
  const inventoryText = await readFile(
    join(seededFixture, "expected-reviewer-inventory.json"),
    "utf8",
  )
  return JSON.parse(inventoryText) as ReviewerCaptureInventory
}

function reviewerInventoryViolations(
  generatedSpec: GeneratedSpec,
  reviewerInventory: ReviewerCaptureInventory,
  inventory: ExpectedCaptureInventory,
): string[] {
  const violations: string[] = []
  const defectIds = new Set(inventory.defects.map((defect) => defect.id))
  for (const task of reviewerInventory.tasks) {
    if (!defectIds.has(task.defect_id)) {
      violations.push(`${task.defect_id} reviewer task has no seeded defect`)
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
    if (crossingSelector.target_identity !== null && endpoint.target.status !== "resolved") {
      violations.push(`${crossing.id} resolved target identity is not recorded as resolved`)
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
  }
  return violations
}

async function loadPromotedCapture(
  fixtureRoot: string,
  scenarioId: string,
): Promise<RuntimeCaptureLoaded> {
  const store = new RuntimeCaptureStore(fixtureRoot)
  const [loaded, loadError] = await store.replayPromoted(scenarioId)
  expect(loadError).toBeNull()
  if (loaded === null) throw new Error("promoted capture unavailable")
  return loaded
}

async function artifactText(fixtureRoot: string, scenarioId: string): Promise<string> {
  const directory = join(fixtureRoot, "scenarios", scenarioId)
  const fileNames = ["scenario.json", "manifest.json", "observations.ndjson"]
  const contents = await Promise.all(
    fileNames.map((fileName) => readFile(join(directory, fileName), "utf8")),
  )
  return contents.join("\n")
}

function snapshotBinding(loaded: RuntimeCaptureLoaded): RuntimeCaptureSnapshotRef {
  return {
    commit: loaded.session.binding.commit,
    snapshot_id: loaded.session.binding.snapshot_id,
    analyzer_version: loaded.session.binding.analyzer_version,
  }
}

function captureHonestyViolations(loaded: RuntimeCaptureLoaded, artifactsText: string): string[] {
  const violations: string[] = []
  if (artifactsText.includes("queue-secret")) {
    violations.push("capture artifacts persist a raw queue secret value")
  }
  for (const observation of loaded.observations) {
    if (!RuntimeCaptureHash.isSha256(observation.input.hash)) {
      violations.push(`${observation.id} input hash is not a sha256 summary`)
    }
    if (!/^Event [A-Za-z0-9._-]+$/.test(observation.input.summary)) {
      violations.push(`${observation.id} input summary is not a redacted event summary`)
    }
    if (!observation.redactions.includes("queue-event-headers")) {
      violations.push(`${observation.id} is missing queue header redaction`)
    }
    if (!observation.redactions.includes("queue-event-body")) {
      violations.push(`${observation.id} is missing queue body redaction`)
    }
    if (observation.result.status !== "unknown") {
      violations.push(`${observation.id} claims an observable worker outcome`)
    }
    for (const step of observation.steps) {
      if (step.kind !== "call") {
        violations.push(`${observation.id} claims internal ${step.kind} observation`)
      }
      if (step.linked && !observation.unknowns.includes(LINKAGE_SCOPE_UNKNOWN)) {
        violations.push(`${observation.id} hides the entry-surface linkage scope`)
      }
      if (!step.linked && step.unknown_reason === null) {
        violations.push(`${observation.id} is unlinked without an explicit reason`)
      }
    }
  }
  return violations
}

function deterministicReviewFindings(generatedSpec: GeneratedSpec): GeneratedFinding[] {
  return generatedSpec.findings.filter(
    (finding) =>
      finding.family === "deterministic" &&
      finding.rule_id.startsWith("REV-") &&
      finding.rule_id !== "REV-004",
  )
}

function toUnifiedFinding(finding: GeneratedFinding): UnifiedFinding
function toUnifiedFinding(finding: {
  id: string
  rule_id: string
  category: string
  family: string
  confidence: string
  scope: GeneratedFindingScope
  affected_ids: string[]
  evidence: Array<{ ref: string | null; anchor: unknown; note: string }>
  unknowns: string[]
}): UnifiedFinding {
  return {
    id: finding.id,
    rule_id: finding.rule_id,
    category: finding.category,
    family: finding.family,
    confidence: finding.confidence,
    scope: finding.scope,
    affected_ids: [...finding.affected_ids].sort(),
    evidence: finding.evidence,
    unknowns: [...finding.unknowns],
  }
}

function canonicalFindings(findings: GeneratedFinding[]): string {
  const canonical = findings
    .map(toUnifiedFinding)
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
  loaded: RuntimeCaptureLoaded,
  defect: ExpectedDefect,
  finding: UnifiedFinding,
): boolean {
  if (finding.rule_id !== defect.rule_id) return false
  if (finding.category !== defect.category) return false
  if (!scopeEquals(resolveScope(generatedSpec, loaded, defect.scope), finding.scope)) return false
  const expectedAffectedIds = resolveAffectedIds(generatedSpec, loaded, defect.affected)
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
  loaded: RuntimeCaptureLoaded,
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
  if (selector.scenario_id !== undefined) {
    return {
      ...emptyScope,
      scenario_id: selector.scenario_id,
      session_id: loaded.session.id,
    }
  }
  return emptyScope
}

function behaviorForSymbol(generatedSpec: GeneratedSpec, symbolId: string) {
  const behavior = generatedSpec.behaviors.find((candidate) => candidate.symbol_id === symbolId)
  if (behavior === undefined) throw new Error(`behavior unavailable for ${symbolId}`)
  return behavior
}

function resolveAffectedIds(
  generatedSpec: GeneratedSpec,
  loaded: RuntimeCaptureLoaded,
  affected: AffectedSelector,
): string[] {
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
    case "observations":
      return (affected.input_summaries ?? [])
        .map((inputSummary) => {
          const observation = loaded.observations.find(
            (candidate) => candidate.input.summary === inputSummary,
          )
          if (observation === undefined) {
            throw new Error(`captured observation unavailable for ${inputSummary}`)
          }
          return observation.id
        })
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

function knownIdentityIds(generatedSpec: GeneratedSpec, loaded: RuntimeCaptureLoaded): Set<string> {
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
    loaded.session.id,
    ...loaded.observations.map((observation) => observation.id),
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

function overclaimViolations(
  generatedSpec: GeneratedSpec,
  loaded: RuntimeCaptureLoaded,
  findings: UnifiedFinding[],
): string[] {
  const knownIds = knownIdentityIds(generatedSpec, loaded)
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
    if (finding.category.startsWith("runtime_")) {
      if (finding.scope.scenario_id === null || finding.scope.session_id === null) {
        violations.push(`${finding.id} is a runtime finding without scenario and session scope`)
      }
      if (finding.unknowns.length === 0) {
        violations.push(`${finding.id} is a runtime finding without explicit unknowns`)
      }
      if (finding.confidence === "observed") {
        violations.push(`${finding.id} claims observed certainty for runtime divergence`)
      }
    }
  }
  return violations
}

async function generateSpec(
  fixtureRoot: string,
  reversedFiles: boolean,
  binding: RuntimeCaptureSnapshotRef,
): Promise<FixtureAnalysis> {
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
    id: binding.snapshot_id,
    projectId: project.id,
    runId: "RUN-1",
    commit: binding.commit,
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: binding.analyzer_version,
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
  const spec = await new GeneratedSpecBuilder().build({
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
  return { spec, entryPoints: snapshot.entryPoints }
}
