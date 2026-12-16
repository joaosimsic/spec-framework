import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { InterviewGateService } from "../src/interview/gate-service"
import { InterviewService } from "../src/interview/service"
import { EquivalenceMatrix } from "../src/equivalence"
import { GATE_CRITERIA } from "../src/interview/criteria"
import { GENERATED_SPEC_VERSION, type GeneratedSpec } from "../src/spec"
import type {
  BlindPacket,
  PacketBuildRequest,
  PacketBuilder,
  SubjectAnalysis,
  WorkbenchAssetManager,
  WorkbenchAssetsView,
} from "../src/refinement"

class FakeAnalyzer implements SubjectAnalysis {
  async analyze(subjectRoot: string): Promise<Result<unknown, string>> {
    await writeSpec(subjectRoot, fixtureSpec())
    await writeAnalysis(subjectRoot, fixtureAnalysis())
    return ok(true)
  }
}

class NoopAnalyzer implements SubjectAnalysis {
  async analyze(_subjectRoot: string): Promise<Result<unknown, string>> {
    return ok(true)
  }
}

class FakePacketBuilder implements PacketBuilder {
  async build(request: PacketBuildRequest): Promise<Result<BlindPacket, string>> {
    await mkdir(request.outputDirectory, { recursive: true })
    const spec = await Bun.file(
      join(request.subjectRoot, "spec", "generated", "spec.gen.json"),
    ).text()
    const specHash = createHash("sha256").update(spec).digest("hex")
    await Bun.write(
      join(request.outputDirectory, "graph-depth-4.json"),
      `${JSON.stringify({ data: { nodes: [], edges: [] } })}\n`,
    )
    await Bun.write(
      join(request.outputDirectory, "findings.json"),
      `${JSON.stringify({ data: [] })}\n`,
    )
    await Bun.write(
      join(request.outputDirectory, "flows.json"),
      `${JSON.stringify({ data: [] })}\n`,
    )
    await Bun.write(
      join(request.outputDirectory, "architecture.json"),
      `${JSON.stringify({ data: { coverage: {}, summary: {} } })}\n`,
    )
    const manifestPath = join(request.outputDirectory, "packet.json")
    await Bun.write(manifestPath, "{}\n")
    return ok({
      directory: request.outputDirectory,
      manifestPath,
      files: [manifestPath],
      subjectName: request.subjectName,
      subjectCommit: request.subjectCommit,
      toolCommit: request.toolCommit,
      specHash,
    })
  }
}

class FakeAssets implements WorkbenchAssetManager {
  async check(): Promise<Result<WorkbenchAssetsView, string>> {
    return ok({ ready: true, built: false, directory: "/tmp", entry: "/tmp/index.html" })
  }

  async ensure(): Promise<Result<WorkbenchAssetsView, string>> {
    return this.check()
  }
}

async function writeSpec(root: string, value: unknown): Promise<void> {
  const path = join(root, "spec", "generated", "spec.gen.json")
  await mkdir(join(root, "spec", "generated"), { recursive: true })
  await writeFile(path, `${JSON.stringify(value)}\n`)
}

async function writeAnalysis(root: string, value: unknown): Promise<void> {
  const path = join(root, "spec", "generated", "analysis.gen.json")
  await mkdir(join(root, "spec", "generated"), { recursive: true })
  await writeFile(path, `${JSON.stringify(value)}\n`)
}

function fixtureAnalysis(): Record<string, unknown> {
  const anchor = {
    filePath: "src/math.ts",
    startLine: 2,
    startColumn: 3,
    endLine: 2,
    endColumn: 8,
  }
  return {
    version: 3,
    snapshot: { id: "SNAP-fixture", commit: "abc", dirty: false },
    nodes: [],
    edges: [],
    flows: [
      {
        id: "FLOW-fixture",
        entryPointId: "ENTRY-fixture",
        steps: [
          {
            nodeId: "IMP-fixture",
            filePath: "src/math.ts",
            line: 1,
            kind: "entry",
            resolution: "resolved",
            confidence: "observed",
          },
        ],
        sources: [],
        sinks: [],
        returns: [],
        errors: [],
        evidence: "static",
        confidence: "observed",
        unknowns: [],
        limitsReached: [],
      },
    ],
    callables: [
      {
        id: "SYM-fixture",
        symbolId: "SYM-fixture",
        ownerId: null,
        name: "add",
        qualifiedName: "add",
        kind: "function",
        scope: "production",
        filePath: "src/math.ts",
        startLine: 1,
        startColumn: 1,
        endLine: 3,
        endColumn: 2,
      },
    ],
    behaviors: [
      {
        id: "SRC-BEH-fixture",
        symbolId: "SYM-fixture",
        ownerId: null,
        entryPointIds: ["ENTRY-fixture"],
        parameters: [
          { name: "a", type: "number", optional: false, rest: false, defaultValue: null },
        ],
        returns: [{ text: "a + b", anchor, fingerprint: "return-hash", redacted: false }],
        throws: [{ text: 'new Error("bad")', anchor, fingerprint: "throw-hash", redacted: false }],
        sideEffects: [
          { text: "counter.increment()", anchor, fingerprint: "side-effect-hash", redacted: false },
        ],
        dataAccess: [{ kind: "read", channel: "database", target: "cache", line: 2 }],
        externalCalls: ["fetch"],
        nodes: [
          {
            id: "BEH-fixture#0",
            kind: "entry",
            text: null,
            anchor: {
              filePath: "src/math.ts",
              startLine: 1,
              startColumn: 1,
              endLine: 3,
              endColumn: 2,
            },
          },
          { id: "BEH-fixture#1", kind: "if", text: null, anchor },
          { id: "BEH-fixture#2", kind: "return", text: null, anchor },
          { id: "BEH-fixture#3", kind: "throw", text: null, anchor },
          { id: "BEH-fixture#4", kind: "read", text: null, anchor },
          { id: "BEH-fixture#5", kind: "external", text: null, anchor },
        ],
        edges: [
          { sourceId: "BEH-fixture#0", targetId: "BEH-fixture#1", label: null },
          { sourceId: "BEH-fixture#1", targetId: "BEH-fixture#2", label: null },
          { sourceId: "BEH-fixture#1", targetId: "BEH-fixture#3", label: null },
        ],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [anchor],
      },
    ],
  }
}

function fixtureSpec(): GeneratedSpec {
  return {
    version: GENERATED_SPEC_VERSION,
    snapshot: {
      id: "SNAP-fixture",
      project_id: "PROJ-fixture",
      commit: "abc",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "2",
      schema_version: 3,
    },
    project: { id: "PROJ-fixture", name: "fixture", root: ".", language: "typescript" },
    architecture: {
      system: {
        id: "SYS-fixture",
        type: "system",
        label: "Fixture",
        label_role: "SYSTEM",
        label_anchor: "fixture",
        label_evidence: ["EV-fixture"],
        parent_id: null,
        summary: "Fixture system.",
        confidence: "observed",
        status: "observed",
        provenance: "test",
        evidence: ["EV-fixture"],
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
    implementation: {
      files: [{ id: "FILE-fixture", path: "src/math.ts", language: "typescript" }],
      symbols: [
        {
          id: "SYM-fixture",
          file_id: "FILE-fixture",
          type: "function",
          name: "add",
          qualified_name: "add",
          signature: "add(a: number, b: number): number",
          start_line: 1,
          end_line: 3,
          visibility: "public",
          exported: true,
        },
      ],
    },
    mappings: [],
    hypotheses: [],
    requirements: [],
    behaviors: [
      {
        id: "BEH-fixture",
        symbol_id: "SYM-fixture",
        owner: null,
        entry_points: ["ENTRY-fixture"],
        parameters: [
          { name: "a", type: "number", optional: false, rest: false, default_value: null },
        ],
        returns: [
          {
            text: "a + b",
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
            fingerprint: "return-hash",
            redacted: false,
          },
        ],
        throws: [
          {
            text: 'new Error("bad")',
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
            fingerprint: "throw-hash",
            redacted: false,
          },
        ],
        side_effects: [
          {
            text: "counter.increment()",
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
            fingerprint: "side-effect-hash",
            redacted: false,
          },
        ],
        data_access: [{ kind: "read", channel: "database", target: "cache", evidence: [] }],
        external_calls: ["fetch"],
        nodes: [
          {
            id: "BEH-fixture#0",
            kind: "entry",
            text: null,
            anchor: {
              file: "src/math.ts",
              start_line: 1,
              start_column: 1,
              end_line: 3,
              end_column: 2,
            },
          },
          {
            id: "BEH-fixture#1",
            kind: "if",
            text: null,
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
          },
          {
            id: "BEH-fixture#2",
            kind: "return",
            text: null,
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
          },
          {
            id: "BEH-fixture#3",
            kind: "throw",
            text: null,
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
          },
          {
            id: "BEH-fixture#4",
            kind: "read",
            text: null,
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
          },
          {
            id: "BEH-fixture#5",
            kind: "external",
            text: null,
            anchor: {
              file: "src/math.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 8,
            },
          },
        ],
        edges: [
          { source_id: "BEH-fixture#0", target_id: "BEH-fixture#1", label: null },
          { source_id: "BEH-fixture#1", target_id: "BEH-fixture#2", label: null },
          { source_id: "BEH-fixture#1", target_id: "BEH-fixture#3", label: null },
        ],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: ["EV-fixture"],
      },
    ],
    contracts: [],
    verification: [],
    flows: [
      {
        id: "FLOW-fixture",
        entryPointId: "ENTRY-fixture",
        steps: [
          {
            nodeId: "IMP-fixture",
            filePath: "src/math.ts",
            line: 1,
            kind: "entry",
            resolution: "resolved",
            confidence: "observed",
          },
        ],
        sources: [],
        sinks: [],
        returns: [],
        errors: [],
        evidence: "static",
        confidence: "observed",
        unknowns: [],
        limitsReached: [],
      },
    ],
    findings: [],
    evidence: [],
    unknowns: [],
  }
}

async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "interview-service-"))
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "src", "math.ts"),
    "export function add(a: number, b: number) {\n  return a + b\n}\n",
  )
  return root
}

const baseQuestionPayload = {
  version: 1,
  questions: [
    {
      id: "Q1",
      category: "behavior",
      prompt: "How are numbers combined?",
      evidence: [{ path: "src/math.ts", start_line: 1, end_line: 3 }],
    },
    {
      id: "Q2",
      category: "composition",
      prompt: "Which capability owns arithmetic?",
      evidence: [{ path: "src/math.ts", start_line: 1, end_line: 3 }],
    },
    {
      id: "Q3",
      category: "boundaries",
      prompt: "Does arithmetic cross a data boundary?",
      evidence: [{ path: "src/math.ts", start_line: 1, end_line: 3 }],
    },
  ],
}

async function questionPayloadFor(
  service: InterviewService,
  reportId = "INTERVIEW-test",
): Promise<typeof baseQuestionPayload & { questions: Array<Record<string, unknown>> }> {
  const [matrix, error] = await service.equivalence(reportId)
  if (error !== null || matrix === null) throw new Error(error ?? "matrix unavailable")
  const rowIds = matrix.rows.map((row) => row.id)
  const composition = matrix.rows.find((row) => row.level === "A" && row.category === "element")
  const boundaries = matrix.rows.find(
    (row) => row.category.startsWith("data:") || row.category === "external",
  )
  return {
    ...baseQuestionPayload,
    questions: baseQuestionPayload.questions.map((question, index) => ({
      ...question,
      matrix_row_ids:
        index === 0
          ? rowIds
          : index === 1
            ? [composition?.id ?? rowIds[0] ?? question.id]
            : [boundaries?.id ?? rowIds[0] ?? question.id],
    })),
  }
}

async function sourceReviewPayloadFor(
  service: InterviewService,
  reportId = "INTERVIEW-test",
): Promise<{
  version: 1
  matrix_hash: string
  sample_policy: "bounded-discrepancies-and-area-sample"
  rows: Array<Record<string, unknown>>
}> {
  const [rows, rowError] = await service.sourceReviewRows(reportId)
  if (rowError !== null || rows === null) throw new Error(rowError ?? "source rows unavailable")
  const [matrix, matrixError] = await service.equivalence(reportId)
  if (matrixError !== null || matrix === null) throw new Error(matrixError ?? "matrix unavailable")
  const byId = new Map(matrix.rows.map((row) => [row.id, row]))
  const payloadRows: Array<Record<string, unknown>> = []
  for (const row of rows) {
    const expected = byId.get(row.row_id)
    if (expected === undefined) throw new Error(`matrix row unavailable: ${row.row_id}`)
    const evidence = {
      path: row.source_anchor?.file ?? "src/math.ts",
      start_line: row.source_anchor?.start_line ?? 1,
      end_line: row.source_anchor?.end_line ?? 1,
    }
    const [sourceView, sourceError] = await service.sourceRead(
      reportId,
      evidence.path,
      evidence.start_line,
      evidence.end_line,
    )
    if (sourceError !== null || sourceView === null) {
      throw new Error(sourceError ?? "source view unavailable")
    }
    const observed = sourceView.text
      .split("\n")
      .map((line) => line.replace(/^\d+: /, ""))
      .join("\n")
      .slice(0, 200)
    const verdict =
      expected.status === "redacted_equivalent" || expected.status === "represented"
        ? "represented"
        : expected.status
    const comparison =
      verdict === "represented"
        ? "match"
        : verdict === "wrong"
          ? "mismatch"
          : verdict === "missing"
            ? "absent"
            : verdict === "not_applicable"
              ? "not_applicable"
              : "unknown"
    payloadRows.push({
      row_id: row.row_id,
      verdict,
      expected_excerpt: expected.expected.slice(0, 80),
      observed_excerpt: observed,
      comparison,
      answer: "Source matches the frozen row.",
      evidence: [evidence],
    })
  }
  return {
    version: 1,
    matrix_hash: EquivalenceMatrix.fingerprint(matrix),
    sample_policy: "bounded-discrepancies-and-area-sample",
    rows: payloadRows,
  }
}

async function recordSourceReviewFor(
  service: InterviewService,
  reportId = "INTERVIEW-test",
): Promise<void> {
  const [, error] = await service.recordSourceReview(
    reportId,
    await sourceReviewPayloadFor(service, reportId),
  )
  if (error !== null) throw new Error(error)
}

const questionIds = [
  "purpose",
  "composition",
  "responsibilities",
  "interactions",
  "boundaries",
  "Q1",
  "Q2",
  "Q3",
]

function anchorClaims(
  questionId: string,
): Array<{ key: string; value: string; section_id: string }> {
  const values: Record<string, Record<string, string>> = {
    purpose: { "system.label": "Fixture", "system.confidence": "observed", "elements.total": "1" },
    composition: { "subsystems.count": "0", "components.count": "0", "interfaces.count": "0" },
    responsibilities: { "components.count": "0", "interfaces.count": "0" },
    interactions: { "relationships.total": "0" },
    boundaries: { "data_stores.count": "0", "external_systems.count": "0", "unknowns.total": "0" },
  }
  return Object.entries(values[questionId] ?? {}).map(([key, value]) => ({
    key,
    value,
    section_id: "census",
  }))
}

function answerPayload() {
  return {
    version: 1,
    answers: questionIds.map((questionId) => ({
      question_id: questionId,
      answer:
        questionId === "Q1" ? "The output does not explain this." : "Supported by the output.",
      clear: questionId !== "Q1",
      answerable_from_output: true,
      evidence_sections: ["census"],
      claims: anchorClaims(questionId),
    })),
  }
}

function assessmentPayload() {
  return {
    version: 1,
    grades: questionIds.map((questionId) => ({
      question_id: questionId,
      correctness: questionId === "Q1" ? "incorrect" : "correct",
      fair: true,
      score: questionId === "Q1" ? 0 : 4,
      why: questionId === "Q1" ? "The flow is missing." : "The answer matches the source.",
      evidence: [{ path: "src/math.ts", start_line: 1, end_line: 3 }],
      evidence_sections: ["census"],
    })),
    suggestions: [
      {
        id: "S1",
        question_id: "Q1",
        title: "Show arithmetic flow",
        change: "Emit a flow from the arithmetic entry point.",
        expected_output: "The packet shows the arithmetic behavior and its relation.",
        target: "flows",
        effort: "small",
        risk: "low",
        evidence: [{ path: "src/math.ts", start_line: 1, end_line: 3 }],
      },
    ],
  }
}

function gatePayload(
  verdict: "validated" | "rejected",
  packetViewHash: string,
  matrixHash: string,
) {
  return {
    version: 1,
    verdict,
    packet_view_hash: packetViewHash,
    matrix_hash: matrixHash,
    summary: verdict === "validated" ? "Worth implementing." : "Not worth implementing.",
    criteria: GATE_CRITERIA.map((name) => ({
      name,
      score: verdict === "validated" ? 3 : 1,
      note: "Evidence check.",
    })),
    reasons: ["The report cites source evidence."],
    suggestions: [
      {
        suggestion_id: "S1",
        improve: verdict === "validated",
        worth_implementing: verdict === "validated",
        note: "The suggestion addresses a real gap.",
      },
    ],
  }
}

async function readValidationPacket(gate: InterviewGateService, reportId: string): Promise<void> {
  const [context, contextError] = await gate.context(reportId)
  if (contextError !== null || context === null) throw new Error(contextError ?? "context failed")
  const required = context.manifest.sections
    .filter((section) => section.required)
    .map((section) => section.id)
  const [, sectionError] = await gate.packetSection(reportId, required)
  if (sectionError !== null) throw new Error(sectionError)
}

async function interview(root: string, reportId = "INTERVIEW-test"): Promise<InterviewService> {
  return new InterviewService(root, {
    analyzer: new FakeAnalyzer(),
    packetBuilder: new FakePacketBuilder(),
    assets: new FakeAssets(),
    now: () => "2026-01-01T00:00:00.000Z",
    reportId: () => reportId,
  })
}

async function serveRequired(service: InterviewService, reportId: string): Promise<void> {
  const [index, indexError] = await service.packetIndex(reportId)
  if (indexError !== null || index === null) throw new Error(indexError ?? "packet index failed")
  const required = index.manifest.sections
    .filter((section) => section.required)
    .map((section) => section.id)
  const [, sectionError] = await service.packetSection(reportId, required)
  if (sectionError !== null) throw new Error(sectionError)
}

async function completedInterview(
  root: string,
  reportId = "INTERVIEW-test",
): Promise<InterviewService> {
  const service = await interview(root, reportId)
  await service.start()
  await service.recordQuestions(reportId, await questionPayloadFor(service, reportId))
  await serveRequired(service, reportId)
  await service.recordAnswers(reportId, answerPayload())
  await recordSourceReviewFor(service, reportId)
  await service.recordAssessment(reportId, assessmentPayload())
  return service
}

describe("interview service", () => {
  test("runs questions, answers, grading, and writes one report", async () => {
    const root = await workspace()
    const service = await interview(root)
    const [started, startError] = await service.start()
    expect(startError).toBeNull()
    expect(started?.phase).toBe("questions")
    expect((await service.sourceList("INTERVIEW-test"))[0]?.files).toEqual(["src/math.ts"])
    expect(
      (await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service)))[0]
        ?.phase,
    ).toBe("answers")
    const [packet, packetError] = await service.packetIndex("INTERVIEW-test")
    expect(packetError).toBeNull()
    expect(packet?.questions.map((question) => question.id)).toContain("Q1")
    expect(packet?.manifest.sections.map((section) => section.id)).toContain("census")
    await serveRequired(service, "INTERVIEW-test")
    expect((await service.recordAnswers("INTERVIEW-test", answerPayload()))[0]?.phase).toBe(
      "assessment",
    )
    await recordSourceReviewFor(service)
    const [report, reportError] = await service.recordAssessment(
      "INTERVIEW-test",
      assessmentPayload(),
    )
    expect(reportError).toBeNull()
    expect(report?.status).toBe("interviewed")
    expect(report?.report).toContain("How are numbers combined?")
    expect(report?.report).toContain("Show arithmetic flow")
    expect(report?.report).toContain("## Source agreement")
    expect(report?.report).toContain("Matched:")
    expect(await Bun.file(report?.path ?? "").exists()).toBe(true)
    const index = await Bun.file(join(root, ".spec", "interviews", "index.json")).text()
    expect(index).toContain("INTERVIEW-test")
  })

  test("rejects question recording when generated output changed", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await writeSpec(root, { changed: true })
    const [recorded, error] = await service.recordQuestions(
      "INTERVIEW-test",
      await questionPayloadFor(service),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("generated output changed during the interview")
  })

  test("rejects answer recording when generated output changed", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    await writeSpec(root, { changed: true })
    const [recorded, error] = await service.recordAnswers("INTERVIEW-test", answerPayload())
    expect(recorded).toBeNull()
    expect(error).toContain("generated output changed during the interview")
  })

  test("rejects assessment when generated output changed", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    await service.recordAnswers("INTERVIEW-test", answerPayload())
    await recordSourceReviewFor(service)
    await writeSpec(root, { changed: true })
    const [report, error] = await service.recordAssessment("INTERVIEW-test", assessmentPayload())
    expect(report).toBeNull()
    expect(error).toContain("generated output changed during the interview")
    expect(
      await Bun.file(join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")).exists(),
    ).toBe(false)
  })

  test("requires source review before assessment", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    await service.recordAnswers("INTERVIEW-test", answerPayload())
    const [report, error] = await service.recordAssessment("INTERVIEW-test", assessmentPayload())
    expect(report).toBeNull()
    expect(error).toContain("source review is required")
  })

  test("rejects a source review with the wrong matrix hash", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const review = await sourceReviewPayloadFor(service)
    review.matrix_hash = "wrong-matrix"
    const [recorded, error] = await service.recordSourceReview("INTERVIEW-test", review)
    expect(recorded).toBeNull()
    expect(error).toContain("matrix hash")
  })

  test("rejects a source review that omits a required row", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const review = await sourceReviewPayloadFor(service)
    review.rows = review.rows.slice(1)
    const [recorded, error] = await service.recordSourceReview("INTERVIEW-test", review)
    expect(recorded).toBeNull()
    expect(error).toContain("source review row is missing")
  })

  test("rejects an unknown source review verdict without full anchor evidence", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const review = await sourceReviewPayloadFor(service)
    const row = review.rows.find((candidate) => {
      const evidence = candidate["evidence"] as Array<{ start_line: number }>
      return evidence.some((item) => item.start_line > 1)
    })
    if (row === undefined) throw new Error("long source row missing")
    row["verdict"] = "unknown"
    row["comparison"] = "unknown"
    const evidence = row["evidence"] as Array<{
      path: string
      start_line: number
      end_line: number
    }>
    const first = evidence[0]
    if (first === undefined) throw new Error("source evidence missing")
    first.start_line = 1
    first.end_line = 1
    const [sourceView, sourceError] = await service.sourceRead("INTERVIEW-test", first.path, 1, 1)
    if (sourceError !== null || sourceView === null)
      throw new Error(sourceError ?? "source missing")
    row["observed_excerpt"] = sourceView.text.replace(/^\d+: /, "")
    const [recorded, error] = await service.recordSourceReview("INTERVIEW-test", review)
    expect(recorded).toBeNull()
    expect(error).toContain("unknown verdict requires full anchor evidence")
  })

  test("rejects an observed excerpt that is not in the cited source", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const review = await sourceReviewPayloadFor(service)
    const row = review.rows[0]
    if (row === undefined) throw new Error("source row missing")
    row["observed_excerpt"] = "this text is not present in the source"
    const [recorded, error] = await service.recordSourceReview("INTERVIEW-test", review)
    expect(recorded).toBeNull()
    expect(error).toContain("observed excerpt is not in the cited source")
  })

  test("rejects an expected excerpt that is not in the matrix row", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const review = await sourceReviewPayloadFor(service)
    const row = review.rows[0]
    if (row === undefined) throw new Error("source row missing")
    row["expected_excerpt"] = "this expected text is not in the matrix row"
    const [recorded, error] = await service.recordSourceReview("INTERVIEW-test", review)
    expect(recorded).toBeNull()
    expect(error).toContain("expected excerpt does not match the matrix row")
  })

  test("rejects a comparison that disagrees with the verdict", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const review = await sourceReviewPayloadFor(service)
    const row = review.rows[0]
    if (row === undefined) throw new Error("source row missing")
    row["comparison"] = "mismatch"
    const [recorded, error] = await service.recordSourceReview("INTERVIEW-test", review)
    expect(recorded).toBeNull()
    expect(error).toContain("comparison mismatch does not match verdict")
  })

  test("marks a report stale when its frozen source review changes", async () => {
    const root = await workspace()
    await completedInterview(root)
    const path = join(root, ".spec", "interviews", "INTERVIEW-test", "source-review.json")
    const review = JSON.parse(await Bun.file(path).text()) as Record<string, unknown>
    review["rows"] = []
    await writeFile(path, `${JSON.stringify(review, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")
  })

  test("rejects report coverage rewritten without its question mappings", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      questions: Array<{ matrix_row_ids: string[] }>
      equivalence: { coverage: { passed: boolean; percent: number } }
    }
    const index = report.questions.findIndex((question) => question.matrix_row_ids.length > 0)
    report.questions[index] = { ...report.questions[index], matrix_row_ids: [] }
    report.equivalence.coverage.passed = true
    report.equivalence.coverage.percent = 100
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("report coverage does not match")
  })

  test("rejects a rewritten source agreement", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      source_review: { agreement: number }
    }
    report.source_review.agreement = 0
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("source agreement does not match")
  })

  test("rejects a validated gate when source review contradicts a represented row", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    await service.recordAnswers("INTERVIEW-test", answerPayload())
    const [matrix] = await service.equivalence("INTERVIEW-test")
    const represented = new Set(
      (matrix?.rows ?? []).filter((row) => row.status === "represented").map((row) => row.id),
    )
    const review = await sourceReviewPayloadFor(service)
    const row = review.rows.find((candidate) => represented.has(String(candidate["row_id"])))
    if (row === undefined) throw new Error("represented source row missing")
    row["verdict"] = "missing"
    row["comparison"] = "absent"
    await service.recordSourceReview("INTERVIEW-test", review)
    await service.recordAssessment("INTERVIEW-test", assessmentPayload())
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("source contradictions")
  })

  test("requires cited packet sections that were served", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    const answers = answerPayload()
    answers.answers[0] = {
      ...answers.answers[0],
      evidence_sections: ["unknown"],
    }
    const [recorded, error] = await service.recordAnswers("INTERVIEW-test", answers)
    expect(recorded).toBeNull()
    expect(error).toContain("unread packet section")
  })

  test("rejects answer claims that contradict the generated output", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    const answers = answerPayload()
    answers.answers[0] = {
      ...answers.answers[0],
      claims: [
        { key: "system.label", value: "Fixture", section_id: "census" },
        { key: "system.confidence", value: "observed", section_id: "census" },
        { key: "elements.total", value: "99", section_id: "census" },
      ],
    }
    const [recorded, error] = await service.recordAnswers("INTERVIEW-test", answers)
    expect(recorded).toBeNull()
    expect(error).toContain("expected 1")
  })

  test("rejects conflicting values for the same answer claim", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    const answers = answerPayload()
    answers.answers[5] = {
      ...answers.answers[5],
      claims: [{ key: "elements.total", value: "2", section_id: "census" }],
    }
    const [recorded, error] = await service.recordAnswers("INTERVIEW-test", answers)
    expect(recorded).toBeNull()
    expect(error).toContain("conflicts with purpose")
  })

  test("rejects answers above the delivery length cap", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    const answers = answerPayload()
    answers.answers[0] = {
      ...answers.answers[0],
      answer: "x".repeat(4001),
    }
    const [recorded, error] = await service.recordAnswers("INTERVIEW-test", answers)
    expect(recorded).toBeNull()
    expect(error).toContain("schema")
  })

  test("freezes the packet view and marks a view change stale", async () => {
    const root = await workspace()
    await completedInterview(root)
    const report = JSON.parse(
      await Bun.file(join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")).text(),
    ) as { packet_view?: { hash: string } }
    expect(report.packet_view?.hash).toBeString()
    const manifestPath = join(
      root,
      ".spec",
      "interviews",
      "INTERVIEW-test",
      "packet",
      "presented",
      "manifest.json",
    )
    expect(await Bun.file(manifestPath).exists()).toBe(true)
    await writeFile(
      join(root, ".spec", "interviews", "INTERVIEW-test", "packet", "architecture.json"),
      `${JSON.stringify({
        data: { coverage: { unassigned: ["FILE-changed"] }, summary: {} },
      })}\n`,
    )
    const gate = new InterviewGateService(root, {
      analyzer: new FakeAnalyzer(),
      now: () => "2026-01-02T00:00:00.000Z",
    })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")
  })

  test("recovers a stale report when its frozen bindings match again", async () => {
    const root = await workspace()
    await completedInterview(root)
    const indexPath = join(root, ".spec", "interviews", "index.json")
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const index = JSON.parse(await Bun.file(indexPath).text()) as {
      reports: Array<{
        report_id: string
        status: string
        verdict: string | null
        message: string | null
      }>
    }
    const entry = index.reports.find((candidate) => candidate.report_id === "INTERVIEW-test")
    if (entry === undefined) throw new Error("registry entry missing")
    entry.status = "stale"
    entry.verdict = "stale"
    entry.message = "generated packet view changed since the interview"
    await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`)
    const report = JSON.parse(await Bun.file(reportPath).text()) as { status: string }
    report.status = "stale"
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)

    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending.map((candidate) => candidate.report_id)).toEqual(["INTERVIEW-test"])
    expect(started?.stale).toEqual([])

    const recoveredIndex = JSON.parse(await Bun.file(indexPath).text()) as {
      reports: Array<{ status: string; verdict: string | null; message: string | null }>
    }
    expect(recoveredIndex.reports[0]?.status).toBe("interviewed")
    expect(recoveredIndex.reports[0]?.verdict).toBeNull()
    expect(recoveredIndex.reports[0]?.message).toBeNull()
    const recoveredReport = JSON.parse(await Bun.file(reportPath).text()) as { status: string }
    expect(recoveredReport.status).toBe("interviewed")
  })

  test("keeps a stale report stale while its frozen view still differs", async () => {
    const root = await workspace()
    await completedInterview(root)
    await writeFile(
      join(root, ".spec", "interviews", "INTERVIEW-test", "packet", "architecture.json"),
      `${JSON.stringify({
        data: { coverage: { unassigned: ["FILE-changed"] }, summary: {} },
      })}\n`,
    )
    const first = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [started, startError] = await first.start()
    expect(startError).toBeNull()
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")

    const second = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [again, againError] = await second.start()
    expect(againError).toBeNull()
    expect(again?.pending).toEqual([])
    const index = JSON.parse(
      await Bun.file(join(root, ".spec", "interviews", "index.json")).text(),
    ) as { reports: Array<{ status: string; message: string | null }> }
    expect(index.reports[0]?.status).toBe("stale")
    expect(index.reports[0]?.message).toBe("generated packet view changed since the interview")
  })

  test("refreshes the stale reason when a different binding fails", async () => {
    const root = await workspace()
    await completedInterview(root)
    const indexPath = join(root, ".spec", "interviews", "index.json")
    const index = JSON.parse(await Bun.file(indexPath).text()) as {
      reports: Array<{
        report_id: string
        status: string
        verdict: string | null
        message: string | null
      }>
    }
    const entry = index.reports.find((candidate) => candidate.report_id === "INTERVIEW-test")
    if (entry === undefined) throw new Error("registry entry missing")
    entry.status = "stale"
    entry.verdict = "stale"
    entry.message = "generated packet view changed since the interview"
    await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`)
    await writeSpec(root, { implementation: { files: [{ path: "src/math.ts" }] }, changed: true })

    const gate = new InterviewGateService(root, { analyzer: new NoopAnalyzer() })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    const refreshed = JSON.parse(await Bun.file(indexPath).text()) as {
      reports: Array<{ status: string; message: string | null }>
    }
    expect(refreshed.reports[0]?.status).toBe("stale")
    expect(refreshed.reports[0]?.message).toBe("generated output changed since the interview")
  })

  test("returns a recovered validated report to pending validation", async () => {
    const root = await workspace()
    await completedInterview(root)
    const architecturePath = join(
      root,
      ".spec",
      "interviews",
      "INTERVIEW-test",
      "packet",
      "architecture.json",
    )
    const original = await Bun.file(architecturePath).text()
    const validatedGate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await validatedGate.start()
    await readValidationPacket(validatedGate, "INTERVIEW-test")
    const [context, contextError] = await validatedGate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    const [, validationError] = await validatedGate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(validationError).toBeNull()

    await writeFile(
      architecturePath,
      `${JSON.stringify({
        data: { coverage: { unassigned: ["FILE-changed"] }, summary: {} },
      })}\n`,
    )
    const staleGate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [staled, staleError] = await staleGate.start()
    expect(staleError).toBeNull()
    expect(staled?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")

    await writeFile(architecturePath, original)
    const recoveryGate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [recovered, recoveryError] = await recoveryGate.start()
    expect(recoveryError).toBeNull()
    expect(recovered?.pending.map((entry) => entry.report_id)).toEqual(["INTERVIEW-test"])
    expect(recovered?.stale).toEqual([])
    const index = JSON.parse(
      await Bun.file(join(root, ".spec", "interviews", "index.json")).text(),
    ) as { reports: Array<{ status: string; verdict: string | null; message: string | null }> }
    expect(index.reports[0]?.status).toBe("interviewed")
    expect(index.reports[0]?.verdict).toBeNull()
    expect(index.reports[0]?.message).toBeNull()
  })

  test("marks a legacy report without a frozen view stale", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as Record<string, unknown>
    delete report["packet_view"]
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const indexPath = join(root, ".spec", "interviews", "index.json")
    const index = JSON.parse(await Bun.file(indexPath).text()) as {
      reports: Array<Record<string, unknown>>
    }
    for (const entry of index.reports) delete entry["packet_view_hash"]
    await writeFile(indexPath, `${JSON.stringify(index, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toEqual(["INTERVIEW-test"])
  })

  test("accepts JSON-string payloads from the tool layer", async () => {
    const root = await workspace()
    const service = await interview(root, "INTERVIEW-json")
    await service.start()
    expect(
      (
        await service.recordQuestions(
          "INTERVIEW-json",
          JSON.stringify(await questionPayloadFor(service, "INTERVIEW-json")),
        )
      )[1],
    ).toBeNull()
    await serveRequired(service, "INTERVIEW-json")
    expect(
      (await service.recordAnswers("INTERVIEW-json", JSON.stringify(answerPayload())))[1],
    ).toBeNull()
    await recordSourceReviewFor(service, "INTERVIEW-json")
    const [report, reportError] = await service.recordAssessment(
      "INTERVIEW-json",
      JSON.stringify(assessmentPayload()),
    )
    expect(reportError).toBeNull()
    expect(report?.status).toBe("interviewed")

    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-json")
    const [context] = await gate.context("INTERVIEW-json")
    const [validated, validationError] = await gate.record(
      "INTERVIEW-json",
      JSON.stringify(
        gatePayload(
          "validated",
          context?.manifest.hash ?? "",
          context?.report.equivalence.hash ?? "",
        ),
      ),
    )
    expect(validationError).toBeNull()
    expect(validated?.status).toBe("validated")
    expect(validated?.actionable_suggestions).toEqual(["S1"])
  })

  test("reports invalid payload strings as parse failures", async () => {
    const root = await workspace()
    const service = await interview(root, "INTERVIEW-bad-json")
    await service.start()
    const [recorded, error] = await service.recordQuestions("INTERVIEW-bad-json", "not json")
    expect(recorded).toBeNull()
    expect(error).toContain("payload does not contain a JSON object")
  })

  test("requires complete answers and a suggestion for every fair failure", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    const [missing, missingError] = await service.recordAnswers("INTERVIEW-test", {
      ...answerPayload(),
      answers: answerPayload().answers.slice(0, 5),
    })
    expect(missing).toBeNull()
    expect(missingError).toContain("missing")
    const [unserved, unservedError] = await service.recordAnswers("INTERVIEW-test", answerPayload())
    expect(unserved).toBeNull()
    expect(unservedError).toContain("require every packet section")
    await serveRequired(service, "INTERVIEW-test")
    const [incomplete, incompleteError] = await service.recordAnswers("INTERVIEW-test", {
      ...answerPayload(),
      answers: answerPayload().answers.slice(0, 5),
    })
    expect(incomplete).toBeNull()
    expect(incompleteError).toContain("missing")
    expect((await service.recordAnswers("INTERVIEW-test", answerPayload()))[1]).toBeNull()
    await recordSourceReviewFor(service)
    const [invalid, invalidError] = await service.recordAssessment("INTERVIEW-test", {
      ...assessmentPayload(),
      suggestions: [],
    })
    expect(invalid).toBeNull()
    expect(invalidError).toContain("no improvement suggestion")
  })

  test("rejects a fair grade for a question marked unanswerable from output", async () => {
    const root = await workspace()
    const service = await interview(root, "INTERVIEW-unfair")
    await service.start()
    await service.recordQuestions(
      "INTERVIEW-unfair",
      await questionPayloadFor(service, "INTERVIEW-unfair"),
    )
    await serveRequired(service, "INTERVIEW-unfair")
    const answers = answerPayload()
    answers.answers = answers.answers.map((answer) =>
      answer.question_id === "Q1" ? { ...answer, answerable_from_output: false } : answer,
    )
    await service.recordAnswers("INTERVIEW-unfair", answers)
    await recordSourceReviewFor(service, "INTERVIEW-unfair")
    const [report, error] = await service.recordAssessment("INTERVIEW-unfair", assessmentPayload())
    expect(report).toBeNull()
    expect(error).toContain("not answerable from output but is marked fair")
  })

  test("rejects source leakage in dynamic questions", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    const payload = await questionPayloadFor(service)
    const [recorded, error] = await service.recordQuestions("INTERVIEW-test", {
      ...payload,
      questions: [
        {
          ...payload.questions[0],
          prompt: "What does src/math.ts do?",
        },
        ...payload.questions.slice(1),
      ],
    })
    expect(recorded).toBeNull()
    expect(error).toContain("leaks source detail")
  })

  test("rejects unknown equivalence rows in questions", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    const payload = await questionPayloadFor(service)
    payload.questions[0] = { ...payload.questions[0], matrix_row_ids: ["B2:unknown:row"] }
    const [recorded, error] = await service.recordQuestions("INTERVIEW-test", payload)
    expect(recorded).toBeNull()
    expect(error).toContain("unknown equivalence row")
  })

  test("rejects questions that leave a required matrix area uncovered", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    const [matrix] = await service.equivalence("INTERVIEW-test")
    if (matrix === null) throw new Error("matrix unavailable")
    const area = matrix.areas.find((candidate) => candidate.id === "B2:branches") ?? matrix.areas[0]
    if (area === undefined) throw new Error("area unavailable")
    const allowed = matrix.rows.map((row) => row.id).filter((id) => !area.row_ids.includes(id))
    const payload = await questionPayloadFor(service)
    const composition = matrix.rows.find(
      (row) => row.level === "A" && row.category === "element" && allowed.includes(row.id),
    )
    const boundaries = matrix.rows.find(
      (row) =>
        allowed.includes(row.id) &&
        (row.category.startsWith("data:") || row.category === "external"),
    )
    payload.questions = payload.questions.map((question, index) => ({
      ...question,
      matrix_row_ids:
        index === 0
          ? allowed
          : index === 1
            ? [composition?.id ?? allowed[0] ?? question.id]
            : [boundaries?.id ?? allowed[0] ?? question.id],
    }))
    const [recorded, error] = await service.recordQuestions("INTERVIEW-test", payload)
    expect(recorded).toBeNull()
    expect(error).toContain("do not cover every required equivalence area")
  })

  test("marks a report stale when its frozen matrix changes", async () => {
    const root = await workspace()
    await completedInterview(root)
    const path = join(root, ".spec", "interviews", "INTERVIEW-test", "matrix.json")
    const matrix = JSON.parse(await Bun.file(path).text()) as Record<string, unknown>
    matrix["rows"] = []
    await writeFile(path, `${JSON.stringify(matrix, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")
  })

  test("validates a pending report and marks changed output stale", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, {
      analyzer: new FakeAnalyzer(),
      now: () => "2026-01-02T00:00:00.000Z",
    })
    const [started, startError] = await gate.start()
    expect(startError).toBeNull()
    expect(started?.pending.map((entry) => entry.report_id)).toEqual(["INTERVIEW-test"])
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    expect(context?.report.report_id).toBe("INTERVIEW-test")
    expect(context?.manifest.sections.length).toBeGreaterThan(0)
    const [stored, storedError] = await gate.packetSection("INTERVIEW-test", ["census"])
    expect(storedError).toBeNull()
    expect(stored?.[0]?.text).toContain("- nodes: 0")
    const [validated, validationError] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(validationError).toBeNull()
    expect(validated?.status).toBe("validated")
    const report = await Bun.file(
      join(root, ".spec", "interviews", "INTERVIEW-test", "report.json"),
    ).text()
    expect(report).toContain('"status": "validated"')

    const staleGate = new InterviewGateService(root, {
      analyzer: new NoopAnalyzer(),
      now: () => "2026-01-03T00:00:00.000Z",
    })
    await completedInterview(root, "INTERVIEW-stale")
    await writeSpec(root, {
      implementation: { files: [{ path: "src/math.ts" }] },
      changed: true,
    })
    const [stale, staleError] = await staleGate.start()
    expect(staleError).toBeNull()
    expect(stale?.pending).toEqual([])
    expect(stale?.stale.map((entry) => entry.report_id).sort()).toEqual([
      "INTERVIEW-stale",
      "INTERVIEW-test",
    ])
  })

  test("marks a validated report stale when generated output changes", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    const [validated, validationError] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(validationError).toBeNull()
    expect(validated?.status).toBe("validated")

    await writeSpec(root, { implementation: { files: [{ path: "src/math.ts" }] }, changed: true })
    const later = new InterviewGateService(root, { analyzer: new NoopAnalyzer() })
    const [started, startError] = await later.start()
    expect(startError).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toEqual(["INTERVIEW-test"])
  })

  test("rejects an inconsistent validated gate and keeps the report pending", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [before] = await gate.context("INTERVIEW-test")
    const invalid = gatePayload(
      "validated",
      before?.manifest.hash ?? "",
      before?.report.equivalence.hash ?? "",
    )
    invalid.criteria[0] = { ...invalid.criteria[0], score: 1 }
    const [recorded, error] = await gate.record("INTERVIEW-test", invalid)
    expect(recorded).toBeNull()
    expect(error).toContain("below the pass score")
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    expect(context?.report.status).toBe("interviewed")
  })

  test("rejects a validated gate when required matrix coverage is missing", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      equivalence: { coverage: { passed: boolean; percent: number; covered_areas: number } }
    }
    report.equivalence.coverage.passed = false
    report.equivalence.coverage.percent = 50
    report.equivalence.coverage.covered_areas = 1
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("report coverage does not match")
  })

  test("rejects a validated gate when matrix thresholds fail", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      equivalence: { thresholds: { passed: boolean } }
    }
    report.equivalence.thresholds.passed = false
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("report matrix thresholds do not match")
  })

  test("rejects a validated gate with source-dependent answers", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      answers: Array<{ answerable_from_output: boolean }>
    }
    const firstAnswer = report.answers[0]
    expect(firstAnswer).toBeDefined()
    if (firstAnswer === undefined) return
    firstAnswer.answerable_from_output = false
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("source-dependent answers")
  })

  test("rejects a gate before every cited section is read", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("requires every cited packet section")
  })

  test("records a gate after reading only cited sections", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    const cited = [
      ...new Set([
        ...(context?.report.answers.flatMap((answer) => answer.evidence_sections ?? []) ?? []),
        ...(context?.report.grades.flatMap((grade) => grade.evidence_sections ?? []) ?? []),
      ]),
    ]
    const [, sectionError] = await gate.packetSection("INTERVIEW-test", cited)
    expect(sectionError).toBeNull()
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(error).toBeNull()
    expect(recorded?.status).toBe("validated")
  })

  test("rejects a gate when a cited section is unread", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      answers: Array<{ evidence_sections: string[] }>
    }
    report.answers[0] = { ...report.answers[0], evidence_sections: ["census", "system"] }
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)

    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    const [, sectionError] = await gate.packetSection("INTERVIEW-test", ["census"])
    expect(sectionError).toBeNull()
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("cited packet section")
    expect(error).toContain("system")
  })

  test("rejects a gate when the answerer receipt is incomplete", async () => {
    const root = await workspace()
    await completedInterview(root)
    const receiptPath = join(
      root,
      ".spec",
      "interviews",
      "INTERVIEW-test",
      "packet",
      "presented",
      "served.json",
    )
    const receipt = JSON.parse(await Bun.file(receiptPath).text()) as { sections: string[] }
    receipt.sections = receipt.sections.filter((id) => id !== "census")
    await writeFile(receiptPath, `${JSON.stringify(receipt)}\n`)

    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    const [, sectionError] = await gate.packetSection("INTERVIEW-test", ["census"])
    expect(sectionError).toBeNull()
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("answerer did not read every required packet section")
    expect(error).toContain("census")
  })

  test("rejects a gate for a different packet view", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload("validated", "wrong-view", context?.report.equivalence.hash ?? ""),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("packet view hash")
  })

  test("rejects answer tools in the questions phase", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    const [answered, error] = await service.recordAnswers("INTERVIEW-test", answerPayload())
    expect(answered).toBeNull()
    expect(error).toContain("phase questions")
    expect((await service.packetIndex("INTERVIEW-test"))[1]).not.toBeNull()
  })

  test("marks a rejected report with reasons", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [rejected, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload("rejected", context?.manifest.hash ?? "", context?.report.equivalence.hash ?? ""),
    )
    expect(error).toBeNull()
    expect(rejected?.status).toBe("rejected")
    expect(rejected?.summary).toContain("Not worth")
    expect(rejected?.actionable_suggestions).toEqual([])
  })

  test("resumes an interrupted interview from persisted state", async () => {
    const root = await workspace()
    const first = await interview(root, "INTERVIEW-resume")
    await first.start()
    await first.recordQuestions(
      "INTERVIEW-resume",
      await questionPayloadFor(first, "INTERVIEW-resume"),
    )
    const second = await interview(root, "INTERVIEW-resume")
    const [resumed, resumedError] = await second.status("INTERVIEW-resume")
    expect(resumedError).toBeNull()
    expect(resumed?.phase).toBe("answers")
    await serveRequired(second, "INTERVIEW-resume")
    expect((await second.recordAnswers("INTERVIEW-resume", answerPayload()))[1]).toBeNull()
    await recordSourceReviewFor(second, "INTERVIEW-resume")
    const [report, reportError] = await second.recordAssessment(
      "INTERVIEW-resume",
      assessmentPayload(),
    )
    expect(reportError).toBeNull()
    expect(report?.report_id).toBe("INTERVIEW-resume")
  })

  test("serves grading context from sections cited by answers", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", await questionPayloadFor(service))
    await serveRequired(service, "INTERVIEW-test")
    await service.recordAnswers("INTERVIEW-test", answerPayload())
    const [context, contextError] = await service.gradingContext("INTERVIEW-test")
    expect(contextError).toBeNull()
    expect(context?.answers[0]?.evidence_sections).toEqual(["census"])
    const [sections, sectionError] = await service.gradingSection("INTERVIEW-test", ["census"])
    expect(sectionError).toBeNull()
    expect(sections?.[0]?.id).toBe("census")
    expect((await service.gradingSection("INTERVIEW-test", ["system"]))[1]).toContain("not cited")
  })

  test("persists validation read receipts across gate restarts", async () => {
    const root = await workspace()
    await completedInterview(root)
    const first = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await first.start()
    await readValidationPacket(first, "INTERVIEW-test")
    const second = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await second.start()
    const [context] = await second.context("INTERVIEW-test")
    const [validated, validationError] = await second.record(
      "INTERVIEW-test",
      gatePayload(
        "validated",
        context?.manifest.hash ?? "",
        context?.report.equivalence.hash ?? "",
      ),
    )
    expect(validationError).toBeNull()
    expect(validated?.status).toBe("validated")
  })

  test("rejects an invalid report id before filesystem access", async () => {
    const root = await workspace()
    const service = await interview(root)
    const [report, reportError] = await service.report("../outside")
    expect(report).toBeNull()
    expect(reportError).toContain("not valid")
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    const [text, textError] = await gate.report("../outside")
    expect(text).toBeNull()
    expect(textError).toContain("not valid")
  })

  test("rejects a gate whose report hash was changed outside the service", async () => {
    const root = await workspace()
    await completedInterview(root)
    const reportPath = join(root, ".spec", "interviews", "INTERVIEW-test", "report.json")
    const report = JSON.parse(await Bun.file(reportPath).text()) as {
      packet_view?: { hash: string }
    }
    if (report.packet_view === undefined) throw new Error("packet view missing")
    report.packet_view.hash = "forged-view"
    await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload("validated", "forged-view", context?.report.equivalence.hash ?? ""),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("stored packet view does not match")
  })
})
