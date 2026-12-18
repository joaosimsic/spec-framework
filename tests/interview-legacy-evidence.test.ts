import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { InterviewGateService } from "../src/interview/gate-service"
import { InterviewStore } from "../src/interview/store"
import type { InterviewReport } from "../src/interview/types"
import type { SubjectAnalysis } from "../src/refinement"

const LEGACY_REPORT_ID = "INTERVIEW-legacy-old-goal"
const CURRENT_REPORT_ID = "INTERVIEW-current-quality"
const INVALID_REPORT_ID = "INTERVIEW-invalid-current"
const CORRUPT_REPORT_ID = "INTERVIEW-corrupt-current"
const FIXED_NOW = "2026-01-01T00:00:00.000Z"

class NoopAnalyzer implements SubjectAnalysis {
  async analyze(_subjectRoot: string): Promise<Result<unknown, string>> {
    return ok(true)
  }
}

async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "interview-legacy-evidence-"))
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "src", "math.ts"),
    "export function add(left: number, right: number) {\n  return left + right\n}\n",
  )
  return root
}

function storeFor(root: string): InterviewStore {
  return new InterviewStore(root, () => FIXED_NOW)
}

async function writeStoredJson(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

function legacyReportValue(reportId: string): Record<string, unknown> {
  return {
    version: 1,
    report_id: reportId,
    created_at: "2025-01-01T00:00:00.000Z",
    subject_name: "legacy-subject",
    output_hash: "legacy-output-hash",
    packet: {
      directory: `.spec/interviews/${reportId}/packet`,
      manifestPath: `.spec/interviews/${reportId}/packet/packet.json`,
      files: [],
      subjectName: "legacy-subject",
      subjectCommit: "legacy-commit",
      toolCommit: "legacy-tool-commit",
      specHash: "legacy-output-hash",
    },
    equivalence: {
      matrix_path: `.spec/interviews/${reportId}/matrix.json`,
      hash: "legacy-matrix-hash",
      source_hash: "legacy-source-hash",
      inventory_hash: "legacy-inventory-hash",
      snapshot_id: "SNAP-legacy",
      commit: "legacy-commit",
      spec_version: 5,
      metrics: { total: 1, represented: 1 },
      coverage: { required_areas: 1, covered_areas: 1, percent: 100, passed: true },
      thresholds: { passed: true },
    },
    source_review: { path: "source-review.json", hash: "legacy-review-hash" },
    status: "validated",
    questions: [
      {
        id: "Q-legacy",
        kind: "anchor",
        category: "purpose",
        prompt: "What does the module do?",
        evidence: [{ path: "src/math.ts", start_line: 1, end_line: 3 }],
        matrix_row_ids: ["A:elements"],
      },
    ],
    answers: [],
    grades: [],
    suggestions: [],
    metrics: { output_awareness: 4, question_awareness: 4, coverage: 100, overall: 4 },
  }
}

function legacyStateValue(reportId: string): Record<string, unknown> {
  return {
    version: 1,
    report_id: reportId,
    subject_name: "legacy-subject",
    output_hash: "legacy-output-hash",
    packet: {
      directory: `.spec/interviews/${reportId}/packet`,
      manifestPath: `.spec/interviews/${reportId}/packet/packet.json`,
      files: [],
      subjectName: "legacy-subject",
      subjectCommit: "legacy-commit",
      toolCommit: "legacy-tool-commit",
      specHash: "legacy-output-hash",
    },
    matrix: { version: 4, rows: [] },
    source_review: null,
    phase: "reported",
    questions: [],
    answers: [],
    report_path: `.spec/interviews/${reportId}/report.json`,
  }
}

function legacyRegistryEntry(reportId: string): Record<string, unknown> {
  return {
    report_id: reportId,
    status: "validated",
    created_at: "2025-01-01T00:00:00.000Z",
    updated_at: "2025-01-01T00:00:00.000Z",
    subject_name: "legacy-subject",
    output_hash: "legacy-output-hash",
    packet_view_hash: "legacy-packet-view-hash",
    matrix_hash: "legacy-matrix-hash",
    source_review_hash: "legacy-review-hash",
    output_awareness: 4,
    question_awareness: 4,
    overall: 4,
    verdict: "validated",
    message: null,
  }
}

async function writeLegacyLayout(root: string): Promise<void> {
  const interviewsRoot = join(root, ".spec", "interviews")
  const reportDirectory = join(interviewsRoot, LEGACY_REPORT_ID)
  await writeStoredJson(join(interviewsRoot, "index.json"), {
    version: 1,
    reports: [legacyRegistryEntry(LEGACY_REPORT_ID)],
  })
  await writeStoredJson(join(reportDirectory, "report.json"), legacyReportValue(LEGACY_REPORT_ID))
  await writeStoredJson(join(reportDirectory, "state.json"), legacyStateValue(LEGACY_REPORT_ID))
  await writeStoredJson(join(reportDirectory, "matrix.json"), {
    version: 4,
    snapshot_id: "SNAP-legacy",
    rows: [
      {
        id: "A:elements",
        level: "A",
        category: "element",
        status: "represented",
      },
    ],
    thresholds: { passed: true },
  })
  await writeFile(join(reportDirectory, "validation.md"), "# Validation\n\nVerdict: validated\n")
  const equivalenceDirectory = join(root, ".spec", "equivalence", "latest")
  await writeStoredJson(join(equivalenceDirectory, "report.json"), {
    version: 4,
    snapshot_id: "SNAP-legacy",
    commit: "legacy-commit",
    spec_version: 5,
    source_hash: "legacy-source-hash",
    inventory_hash: "legacy-inventory-hash",
    rows: [
      {
        id: "B2:callable:add",
        level: "B2",
        category: "callable",
        status: "represented",
      },
    ],
    areas: [{ id: "B2:callables", level: "B2", required: true, row_ids: ["B2:callable:add"] }],
    metrics: { total: 1, represented: 1, missing: 0, wrong: 0, unknown: 0 },
    coverage: { required_areas: 1, covered_areas: 1, percent: 100, passed: true, uncovered: [] },
    thresholds: { passed: true },
    runtime: null,
  })
  await writeFile(join(equivalenceDirectory, "report.md"), "# Equivalence report\n")
}

function currentReportValue(reportId: string): InterviewReport {
  const categoryMetrics = {
    tasks: 0,
    fair_tasks: 0,
    completed_fair_tasks: 0,
    completion_percent: 0,
  }
  return {
    version: 2,
    report_id: reportId,
    created_at: FIXED_NOW,
    subject_name: "current-subject",
    scope: "legacy migration checks",
    output_hash: "current-output-hash",
    packet: {
      spec_hash: "current-output-hash",
      subject_name: "current-subject",
      subject_commit: "current-commit",
      tool_commit: "current-tool-commit",
    },
    source_verification: {
      path: `.spec/interviews/${reportId}/source-verification.json`,
      hash: "current-source-verification-hash",
      rows: 0,
      unsupported_claims: 0,
    },
    status: "evaluated",
    tasks: [],
    responses: [],
    assessments: [],
    suggestions: [],
    metrics: {
      fair_tasks: 0,
      completed_fair_tasks: 0,
      reviewer_task_completion: 0,
      by_category: {
        understanding: { ...categoryMetrics },
        "review-judgment": { ...categoryMetrics },
        lineage: { ...categoryMetrics },
        "runtime-capture": { ...categoryMetrics },
        "information-display": { ...categoryMetrics },
        "honesty-calibration": { ...categoryMetrics },
        "refinement-usefulness": { ...categoryMetrics },
      },
      lineage_clarity: 0,
      runtime_capture_clarity: 0,
      source_dependent_fair_answers: 0,
      unsupported_claims: 0,
      unverified_claims: 0,
      missing_information_gaps: 0,
      hidden_information_gaps: 0,
      information_gaps_total: 0,
      explicit_unknowns: 0,
      source_unknown_verdicts: 0,
      unknown_calibration: 0,
      refinement_actionability: 0,
      report_reproducible: true,
    },
  }
}

describe("legacy interview and equivalence evidence", () => {
  test("surfaces stored pre-v2 artifacts as legacy old-goal evidence and excludes them from listing", async () => {
    const root = await workspace()
    await writeLegacyLayout(root)
    const store = storeFor(root)
    const [evidence, evidenceError] = await store.legacyEvidence()
    expect(evidenceError).toBeNull()
    expect(evidence).toContainEqual(
      expect.objectContaining({
        kind: "interview-registry",
        path: join(".spec", "interviews", "index.json"),
        version: 1,
        classification: "legacy-old-goal-evidence",
      }),
    )
    expect(evidence).toContainEqual(
      expect.objectContaining({
        kind: "interview-report",
        identifier: LEGACY_REPORT_ID,
        path: join(".spec", "interviews", LEGACY_REPORT_ID, "report.json"),
        version: 1,
        classification: "legacy-old-goal-evidence",
      }),
    )
    expect(evidence).toContainEqual(
      expect.objectContaining({
        kind: "interview-state",
        identifier: LEGACY_REPORT_ID,
        path: join(".spec", "interviews", LEGACY_REPORT_ID, "state.json"),
        version: 1,
        classification: "legacy-old-goal-evidence",
      }),
    )
    expect(evidence).toContainEqual(
      expect.objectContaining({
        kind: "equivalence-report",
        identifier: "latest",
        path: join(".spec", "equivalence", "latest", "report.json"),
        version: 4,
        classification: "legacy-old-goal-evidence",
      }),
    )
    for (const entry of evidence ?? []) {
      expect(entry.message).toContain("excluded from the output-quality gate")
    }
    const [listed, listedError] = await store.list()
    expect(listedError).toBeNull()
    expect(listed).toEqual([])
    const [report, reportError] = await store.readReport(LEGACY_REPORT_ID)
    expect(report).toBeNull()
    expect(reportError).toContain("legacy old-goal evidence")
    const [state, stateError] = await store.readState(LEGACY_REPORT_ID)
    expect(state).toBeNull()
    expect(stateError).toContain("legacy old-goal evidence")
  })

  test("keeps invalid version 2 reports distinct from legacy evidence", async () => {
    const root = await workspace()
    const interviewsRoot = join(root, ".spec", "interviews")
    await writeStoredJson(join(interviewsRoot, INVALID_REPORT_ID, "report.json"), {
      version: 2,
      report_id: "INTERVIEW-someone-else",
      status: "evaluated",
    })
    await mkdir(join(interviewsRoot, CORRUPT_REPORT_ID), { recursive: true })
    await writeFile(join(interviewsRoot, CORRUPT_REPORT_ID, "report.json"), "{not json\n")
    const store = storeFor(root)
    const [invalidReport, invalidError] = await store.readReport(INVALID_REPORT_ID)
    expect(invalidReport).toBeNull()
    expect(invalidError).toBe("interview report is not a version 2 quality report")
    expect(invalidError).not.toContain("legacy old-goal evidence")
    const [corruptReport, corruptError] = await store.readReport(CORRUPT_REPORT_ID)
    expect(corruptReport).toBeNull()
    expect(corruptError).not.toContain("legacy old-goal evidence")
    const [evidence, evidenceError] = await store.legacyEvidence()
    expect(evidenceError).toBeNull()
    expect(evidence?.map((entry) => entry.identifier)).not.toContain(INVALID_REPORT_ID)
    expect(evidence?.map((entry) => entry.identifier)).not.toContain(CORRUPT_REPORT_ID)
  })

  test("excludes legacy artifacts from gate pending and stale views and never gates them", async () => {
    const root = await workspace()
    await writeLegacyLayout(root)
    await writeStoredJson(join(root, "spec", "generated", "spec.gen.json"), {
      version: 5,
      implementation: { files: [{ path: "src/math.ts" }] },
    })
    const gate = new InterviewGateService(root, {
      analyzer: new NoopAnalyzer(),
      now: () => FIXED_NOW,
    })
    const [started, startError] = await gate.start()
    expect(startError).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale).toEqual([])
    expect(started?.legacy.map((entry) => entry.kind)).toEqual(
      expect.arrayContaining([
        "interview-registry",
        "interview-report",
        "interview-state",
        "equivalence-report",
      ]),
    )
    const [context, contextError] = await gate.context(LEGACY_REPORT_ID)
    expect(context).toBeNull()
    expect(contextError).toContain("legacy old-goal evidence")
    const [recorded, recordError] = await gate.record(LEGACY_REPORT_ID, {})
    expect(recorded).toBeNull()
    expect(recordError).toContain("legacy old-goal evidence")
    const [validationText, validationError] = await gate.report(LEGACY_REPORT_ID)
    expect(validationText).toBeNull()
    expect(validationError).toContain("legacy old-goal evidence")
  })

  test("preserves legacy evidence while creating and listing a current version 2 report", async () => {
    const root = await workspace()
    await writeLegacyLayout(root)
    const legacyReportPath = join(root, ".spec", "interviews", LEGACY_REPORT_ID, "report.json")
    const legacyReportTextBefore = await readFile(legacyReportPath, "utf8")
    const store = storeFor(root)
    const [created, createError] = await store.createReport(currentReportValue(CURRENT_REPORT_ID))
    expect(createError).toBeNull()
    expect(created).toBe(true)
    const [currentReport, currentReportError] = await store.readReport(CURRENT_REPORT_ID)
    expect(currentReportError).toBeNull()
    expect(currentReport?.version).toBe(2)
    const [listed, listedError] = await store.list()
    expect(listedError).toBeNull()
    expect(listed?.map((entry) => entry.report_id)).toEqual([CURRENT_REPORT_ID])
    const [evidence, evidenceError] = await store.legacyEvidence()
    expect(evidenceError).toBeNull()
    expect(evidence).toContainEqual(
      expect.objectContaining({
        kind: "interview-registry",
        path: join(".spec", "interviews", "index.legacy.json"),
        version: 1,
        classification: "legacy-old-goal-evidence",
      }),
    )
    expect(evidence).toContainEqual(
      expect.objectContaining({ kind: "interview-report", identifier: LEGACY_REPORT_ID }),
    )
    expect(evidence).toContainEqual(
      expect.objectContaining({ kind: "equivalence-report", identifier: "latest" }),
    )
    const preservedRegistry = JSON.parse(
      await readFile(join(root, ".spec", "interviews", "index.legacy.json"), "utf8"),
    ) as { version: number; reports: Array<{ report_id: string }> }
    expect(preservedRegistry.version).toBe(1)
    expect(preservedRegistry.reports.map((entry) => entry.report_id)).toEqual([LEGACY_REPORT_ID])
    const currentRegistry = JSON.parse(
      await readFile(join(root, ".spec", "interviews", "index.json"), "utf8"),
    ) as { version: number }
    expect(currentRegistry.version).toBe(2)
    expect(await readFile(legacyReportPath, "utf8")).toBe(legacyReportTextBefore)
  })

  test("excludes a legacy report even when a version 2 registry lists it beside a current report", async () => {
    const root = await workspace()
    const store = storeFor(root)
    const [created, createError] = await store.createReport(currentReportValue(CURRENT_REPORT_ID))
    expect(createError).toBeNull()
    expect(created).toBe(true)
    const registryPath = join(root, ".spec", "interviews", "index.json")
    const registry = JSON.parse(await readFile(registryPath, "utf8")) as {
      version: number
      reports: Array<Record<string, unknown>>
    }
    registry.reports.push(legacyRegistryEntry(LEGACY_REPORT_ID))
    await writeStoredJson(registryPath, registry)
    await writeStoredJson(
      join(root, ".spec", "interviews", LEGACY_REPORT_ID, "report.json"),
      legacyReportValue(LEGACY_REPORT_ID),
    )
    const [listed, listedError] = await store.list()
    expect(listedError).toBeNull()
    expect(listed?.map((entry) => entry.report_id)).toEqual([CURRENT_REPORT_ID])
  })
})
