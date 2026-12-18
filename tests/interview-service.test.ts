import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { InterviewGateService } from "../src/interview/gate-service"
import { QualityMetricsCalculator } from "../src/interview/metrics"
import { ReviewerTaskRubric, type ReviewerTaskTopicId } from "../src/interview/quality"
import { InterviewService } from "../src/interview/service"
import { GENERATED_SPEC_VERSION, type GeneratedSpec } from "../src/spec"
import type {
  InterviewAssessment,
  InterviewReport,
  InterviewResponse,
  InterviewSourceVerification,
  InterviewSuggestion,
  QualityMetricsInput,
  ReviewerTask,
} from "../src/interview/types"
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
const evidence = [{ path: "src/math.ts", start_line: 1, end_line: 3 }]

function tasksPayload(scope = "arithmetic module and its displayed behavior") {
  return {
    version: 2,
    scope,
    tasks: ReviewerTaskRubric.requiredTopics(scope).map((topic) => ({
      id: `T-${topic.id}`,
      topic: topic.id,
      category: topic.category,
      prompt: topic.prompt,
      evidence,
      key_information: [{ fact: topic.key_information, surface_location: topic.surface_location }],
    })),
  }
}

const taskIds = tasksPayload().tasks.map((task) => task.id)
const behaviorTaskId = "T-understanding-behavior"
const duplicatedTaskId = "T-review-duplicated-behavior"
const displayTaskId = "T-information-display-key-information"

function responsesPayload() {
  return {
    version: 2,
    responses: taskIds.map((taskId) => ({
      task_id: taskId,
      summary: `Response for ${taskId} from the frozen packet.`,
      requires_source: false,
      evidence_sections: ["census"],
      claims: [
        {
          id: `C-${taskId}`,
          text: "The packet describes one arithmetic behavior.",
          section_id: "census",
        },
        ...(taskId === behaviorTaskId
          ? [
              {
                id: `C-${taskId}-bad-input`,
                text: "Bad input handling is not determined by the packet.",
                section_id: "census",
              },
            ]
          : []),
      ],
      information_gaps:
        taskId === displayTaskId
          ? [
              {
                kind: "missing",
                description: "No displayed location summary for the arithmetic behavior",
                surface_location: null,
              },
            ]
          : taskId === duplicatedTaskId
            ? [
                {
                  kind: "hidden",
                  description: "Behavior detail appears only in the raw census listing",
                  surface_location: "packet:behavior-census",
                },
              ]
            : [],
      explicit_unknowns: taskId === behaviorTaskId ? ["bad input handling is not determined"] : [],
    })),
  }
}

function verificationPayload() {
  const rows = responsesPayload().responses.flatMap((response) =>
    response.claims.map((claim) => ({
      claim_id: claim.id,
      verdict: claim.id.includes("bad-input") ? "unknown" : "supported",
      excerpt: claim.id.includes("bad-input") ? "" : "return a + b",
      evidence,
    })),
  )
  return { version: 2, rows }
}

function assessmentPayload() {
  return {
    version: 2,
    assessments: taskIds.map((taskId) => ({
      task_id: taskId,
      outcome: "completed",
      fair: true,
      why: "The response matches the source and the cited packet section.",
      evidence,
      evidence_sections: ["census"],
    })),
    suggestions: [] as Array<Record<string, unknown>>,
  }
}

function incompleteAssessmentPayload() {
  const payload = assessmentPayload()
  payload.assessments = payload.assessments.map((assessment) =>
    assessment.task_id === duplicatedTaskId
      ? {
          ...assessment,
          outcome: "not_completed",
          why: "The output does not show whether behavior is duplicated.",
        }
      : assessment,
  )
  return payload
}

function suggestionFor(taskId: string) {
  return {
    id: "S1",
    task_id: taskId,
    title: "Summarize duplicate behavior candidates",
    change: "List behaviors with the same normalized expression in one packet section.",
    expected_output: "The reviewer can see duplicated arithmetic behavior in one place.",
    target: "presentation",
    effort: "small",
    risk: "low",
    evidence,
  }
}

function gatePayload(packetViewHash: string, suggestionIds: string[] = []) {
  return {
    version: 2,
    packet_view_hash: packetViewHash,
    summary: "Gate rules checked against recomputed metrics.",
    reasons: ["Source verification covers every claim."],
    suggestion_reviews: suggestionIds.map((suggestionId) => ({
      suggestion_id: suggestionId,
      actionable: true,
      note: "Concrete and evidenced.",
    })),
  }
}

async function serviceFor(root: string, reportId = "INTERVIEW-test"): Promise<InterviewService> {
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

interface CompletedOptions {
  responses?: ReturnType<typeof responsesPayload>
  verification?: ReturnType<typeof verificationPayload>
  assessment?: ReturnType<typeof assessmentPayload>
}

async function completedEvaluation(
  root: string,
  reportId = "INTERVIEW-test",
  options: CompletedOptions = {},
): Promise<InterviewService> {
  const service = await serviceFor(root, reportId)
  const [started, startError] = await service.start()
  if (startError !== null || started === null) throw new Error(startError ?? "start failed")
  const [, tasksError] = await service.recordTasks(reportId, tasksPayload())
  if (tasksError !== null) throw new Error(tasksError)
  await serveRequired(service, reportId)
  const [, responsesError] = await service.recordResponses(
    reportId,
    options.responses ?? responsesPayload(),
  )
  if (responsesError !== null) throw new Error(responsesError)
  const [, verificationError] = await service.recordSourceVerification(
    reportId,
    options.verification ?? verificationPayload(),
  )
  if (verificationError !== null) throw new Error(verificationError)
  const [, assessmentError] = await service.recordAssessment(
    reportId,
    options.assessment ?? assessmentPayload(),
  )
  if (assessmentError !== null) throw new Error(assessmentError)
  return service
}

async function gateFor(root: string): Promise<InterviewGateService> {
  const gate = new InterviewGateService(root, {
    analyzer: new NoopAnalyzer(),
    now: () => "2026-01-01T00:00:00.000Z",
  })
  const [started, startError] = await gate.start()
  if (startError !== null || started === null) throw new Error(startError ?? "gate start failed")
  return gate
}

async function readGatePacket(gate: InterviewGateService, reportId: string): Promise<string> {
  const [context, contextError] = await gate.context(reportId)
  if (contextError !== null || context === null) throw new Error(contextError ?? "context failed")
  const required = context.manifest.sections
    .filter((section) => section.required)
    .map((section) => section.id)
  const [, sectionError] = await gate.packetSection(reportId, required)
  if (sectionError !== null) throw new Error(sectionError)
  return context.manifest.hash
}

async function readStoredReport(root: string, reportId = "INTERVIEW-test") {
  const path = join(root, ".spec", "interviews", reportId, "report.json")
  return JSON.parse(await Bun.file(path).text()) as InterviewReport
}

async function namedWorkspace(label: string): Promise<string> {
  const parent = await mkdtemp(join(tmpdir(), label))
  const root = join(parent, "repo")
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "src", "math.ts"),
    "export function add(a: number, b: number) {\n  return a + b\n}\n",
  )
  return root
}

describe("output-quality evaluation service", () => {
  test("runs tasks, responses, source verification, and writes one quality report", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    const [started, startError] = await service.start()
    expect(startError).toBeNull()
    expect(started?.phase).toBe("tasks")
    expect((await service.sourceList("INTERVIEW-test"))[0]?.files).toEqual(["src/math.ts"])
    const [afterTasks, tasksError] = await service.recordTasks("INTERVIEW-test", tasksPayload())
    expect(tasksError).toBeNull()
    expect(afterTasks?.phase).toBe("responses")
    expect(afterTasks?.scope).toContain("arithmetic")
    const [packet, packetError] = await service.packetIndex("INTERVIEW-test")
    expect(packetError).toBeNull()
    expect(packet?.tasks.map((task) => task.id)).toEqual(taskIds)
    expect(packet?.manifest.sections.map((section) => section.id)).toContain("tasks")
    expect(packet?.manifest.sections.map((section) => section.id)).toContain("census")
    await serveRequired(service, "INTERVIEW-test")
    const [afterResponses, responsesError] = await service.recordResponses(
      "INTERVIEW-test",
      responsesPayload(),
    )
    expect(responsesError).toBeNull()
    expect(afterResponses?.phase).toBe("assessment")
    const targets = await service.sourceVerificationTargets("INTERVIEW-test")
    expect(targets[0]?.length).toBe(taskIds.length + 1)
    const [, verificationError] = await service.recordSourceVerification(
      "INTERVIEW-test",
      verificationPayload(),
    )
    expect(verificationError).toBeNull()
    const [report, reportError] = await service.recordAssessment(
      "INTERVIEW-test",
      assessmentPayload(),
    )
    expect(reportError).toBeNull()
    expect(report?.status).toBe("evaluated")
    expect(report?.report).toContain("# Output-quality report")
    expect(report?.report).toContain(
      `Reviewer task completion: ${taskIds.length}/${taskIds.length} fair tasks (100.00%)`,
    )
    expect(report?.report).toContain("Lineage clarity: 100.00%")
    expect(report?.report).toContain("Missing information gaps: 1")
    expect(report?.report).toContain("Hidden information gaps: 1")
    expect(report?.report).toContain("explicitly missing")
    expect(report?.report).toContain("not approval or a verdict on the codebase")
    expect(await Bun.file(report?.path ?? "").exists()).toBe(true)
    const stored = await readStoredReport(root)
    expect(stored.version).toBe(2)
    expect(stored.metrics.fair_tasks).toBe(taskIds.length)
    expect(stored.metrics.completed_fair_tasks).toBe(taskIds.length)
    expect(stored.metrics.source_dependent_fair_answers).toBe(0)
    expect(stored.metrics.unsupported_claims).toBe(0)
    expect(stored.metrics.unverified_claims).toBe(0)
    expect(stored.metrics.unknown_calibration).toBe(100)
    expect(stored.metrics.report_reproducible).toBe(true)
    const storedText = JSON.stringify(stored)
    expect(storedText).not.toContain("matrix_row_ids")
    expect(storedText).not.toContain("equivalence")
    expect(storedText).not.toContain("awareness")
    const index = await Bun.file(join(root, ".spec", "interviews", "index.json")).text()
    expect(index).toContain("INTERVIEW-test")
    expect(index).toContain(`"fair_tasks": ${taskIds.length}`)
  })

  test("rejects task recording when generated output changed", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    const changed = fixtureSpec()
    changed.architecture.system.summary = "Changed summary."
    await writeSpec(root, changed)
    const [, error] = await service.recordTasks("INTERVIEW-test", tasksPayload())
    expect(error).toContain("generated output changed")
  })

  test("rejects a task prompt that leaks source detail", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    const payload = tasksPayload()
    payload.tasks[0] = { ...payload.tasks[0]!, prompt: "How does src/math.ts combine numbers?" }
    const [, error] = await service.recordTasks("INTERVIEW-test", payload)
    expect(error).toContain("leaks source detail")
  })

  test("rejects tasks that are missing applicable rubric coverage", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    const payload = tasksPayload()
    payload.tasks = payload.tasks.filter((task) => task.topic !== "understanding-errors")
    const [, error] = await service.recordTasks("INTERVIEW-test", payload)
    expect(error).toContain("missing rubric coverage")
    expect(error).toContain("understanding-errors")
  })

  test("rejects a task whose category does not match its rubric topic", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    const payload = tasksPayload()
    payload.tasks = payload.tasks.map((task) =>
      task.topic === "understanding-architecture" ? { ...task, category: "lineage" } : task,
    )
    const [, error] = await service.recordTasks("INTERVIEW-test", payload)
    expect(error).toContain("does not match rubric topic")
    expect(error).toContain("understanding-architecture")
  })

  test("rejects a runtime-capture task when the scope declares no capture scenario", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    const payload = tasksPayload()
    const runtimeTopic = ReviewerTaskRubric.topicFor("runtime-capture-interpretation")
    if (runtimeTopic === undefined) throw new Error("runtime rubric topic is missing")
    payload.tasks = [
      ...payload.tasks,
      {
        id: "T-runtime-capture-interpretation",
        topic: runtimeTopic.id,
        category: runtimeTopic.category,
        prompt: runtimeTopic.prompt,
        evidence,
        key_information: [
          {
            fact: runtimeTopic.key_information,
            surface_location: runtimeTopic.surface_location,
          },
        ],
      },
    ]
    const [, error] = await service.recordTasks("INTERVIEW-test", payload)
    expect(error).toContain("does not include a capture scenario")
  })

  test("requires the runtime topic only when the scope declares a capture scenario", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    const captureScope = "arithmetic module and its runtime capture scenario"
    const conforming = tasksPayload(captureScope)
    expect(conforming.tasks).toHaveLength(17)
    const missingRuntime = tasksPayload(captureScope)
    missingRuntime.tasks = missingRuntime.tasks.filter(
      (task) => task.topic !== "runtime-capture-interpretation",
    )
    const [, missingError] = await service.recordTasks("INTERVIEW-test", missingRuntime)
    expect(missingError).toContain("missing rubric coverage")
    expect(missingError).toContain("runtime-capture-interpretation")
    const [afterTasks, conformingError] = await service.recordTasks("INTERVIEW-test", conforming)
    expect(conformingError).toBeNull()
    expect(afterTasks?.tasks).toBe(17)
    expect(afterTasks?.phase).toBe("responses")
  })

  test("rejects responses before every required packet section was read", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    await service.recordTasks("INTERVIEW-test", tasksPayload())
    const [, error] = await service.recordResponses("INTERVIEW-test", responsesPayload())
    expect(error).toContain("require every packet section")
  })

  test("rejects responses citing an unread packet section", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    await service.recordTasks("INTERVIEW-test", tasksPayload())
    await serveRequired(service, "INTERVIEW-test")
    const payload = responsesPayload()
    payload.responses[0]!.evidence_sections = ["missing-section"]
    payload.responses[0]!.claims = []
    const [, error] = await service.recordResponses("INTERVIEW-test", payload)
    expect(error).toContain("unread packet section")
  })

  test("rejects source verification excerpts that are not in the cited source", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    await service.recordTasks("INTERVIEW-test", tasksPayload())
    await serveRequired(service, "INTERVIEW-test")
    await service.recordResponses("INTERVIEW-test", responsesPayload())
    const payload = verificationPayload()
    payload.rows = payload.rows.map((row) =>
      row.claim_id === `C-${behaviorTaskId}` ? { ...row, excerpt: "return a * b" } : row,
    )
    const [, error] = await service.recordSourceVerification("INTERVIEW-test", payload)
    expect(error).toContain("not in the cited source")
  })

  test("rejects source verification that does not cover every claim", async () => {
    const root = await workspace()
    const service = await serviceFor(root)
    await service.start()
    await service.recordTasks("INTERVIEW-test", tasksPayload())
    await serveRequired(service, "INTERVIEW-test")
    await service.recordResponses("INTERVIEW-test", responsesPayload())
    const payload = verificationPayload()
    payload.rows = payload.rows.filter((row) => row.claim_id !== `C-${displayTaskId}`)
    const [, error] = await service.recordSourceVerification("INTERVIEW-test", payload)
    expect(error).toContain("missing")
  })

  test("requires a suggestion for an incomplete fair task and renders it in the report", async () => {
    const root = await workspace()
    const assessment = incompleteAssessmentPayload()
    const service = await serviceFor(root)
    await service.start()
    await service.recordTasks("INTERVIEW-test", tasksPayload())
    await serveRequired(service, "INTERVIEW-test")
    await service.recordResponses("INTERVIEW-test", responsesPayload())
    await service.recordSourceVerification("INTERVIEW-test", verificationPayload())
    const [, missingError] = await service.recordAssessment("INTERVIEW-test", assessment)
    expect(missingError).toContain("has no improvement suggestion")
    assessment.suggestions = [suggestionFor(duplicatedTaskId)]
    const [report, reportError] = await service.recordAssessment("INTERVIEW-test", assessment)
    expect(reportError).toBeNull()
    expect(report?.report).toContain("Summarize duplicate behavior candidates")
    expect(report?.report).toContain(`Task: ${duplicatedTaskId}`)
    const stored = await readStoredReport(root)
    expect(stored.metrics.completed_fair_tasks).toBe(taskIds.length - 1)
    expect(stored.metrics.reviewer_task_completion).toBe(
      (100 * (taskIds.length - 1)) / taskIds.length,
    )
    expect(stored.suggestions[0]?.id).toBe("S1")
  })

  test("resumes recorded tasks in a fresh service instance", async () => {
    const root = await workspace()
    const first = await serviceFor(root)
    await first.start()
    await first.recordTasks("INTERVIEW-test", tasksPayload())
    const second = await serviceFor(root)
    const [status, error] = await second.status("INTERVIEW-test")
    expect(error).toBeNull()
    expect(status?.phase).toBe("responses")
    expect(status?.tasks).toBe(taskIds.length)
    const artifact = await second.artifact("INTERVIEW-test", "tasks")
    expect(artifact[0]?.text).toContain(behaviorTaskId)
  })

  test("quality gate is satisfied when the 0053 rules hold", async () => {
    const root = await workspace()
    await completedEvaluation(root)
    const gate = await gateFor(root)
    const packetViewHash = await readGatePacket(gate, "INTERVIEW-test")
    const [view, error] = await gate.record("INTERVIEW-test", gatePayload(packetViewHash))
    expect(error).toBeNull()
    expect(view?.status).toBe("satisfied")
    expect(view?.gate.outcome).toBe("satisfied")
    expect(view?.gate.failures).toEqual([])
    const validation = await Bun.file(view?.path ?? "").text()
    expect(validation).toContain("Outcome: satisfied")
    expect(validation).toContain("not approval or a verdict on the codebase")
    const [, secondError] = await gate.record("INTERVIEW-test", gatePayload(packetViewHash))
    expect(secondError).toContain("is already satisfied")
  })

  test("quality gate is not satisfied with an unsupported claim", async () => {
    const root = await workspace()
    const verification = verificationPayload()
    verification.rows = verification.rows.map((row) =>
      row.claim_id === `C-${duplicatedTaskId}`
        ? { ...row, verdict: "unsupported", excerpt: "" }
        : row,
    )
    await completedEvaluation(root, "INTERVIEW-test", { verification })
    const stored = await readStoredReport(root)
    expect(stored.metrics.unsupported_claims).toBe(1)
    const gate = await gateFor(root)
    const packetViewHash = await readGatePacket(gate, "INTERVIEW-test")
    const [view, error] = await gate.record("INTERVIEW-test", gatePayload(packetViewHash))
    expect(error).toBeNull()
    expect(view?.status).toBe("not-satisfied")
    expect(view?.gate.failures).toContain("unsupported claims: 1")
  })

  test("quality gate is not satisfied with a source-dependent fair answer", async () => {
    const root = await workspace()
    const responses = responsesPayload()
    responses.responses[0] = { ...responses.responses[0]!, requires_source: true }
    await completedEvaluation(root, "INTERVIEW-test", { responses })
    const stored = await readStoredReport(root)
    expect(stored.metrics.source_dependent_fair_answers).toBe(1)
    const gate = await gateFor(root)
    const packetViewHash = await readGatePacket(gate, "INTERVIEW-test")
    const [view, error] = await gate.record("INTERVIEW-test", gatePayload(packetViewHash))
    expect(error).toBeNull()
    expect(view?.status).toBe("not-satisfied")
    expect(view?.gate.failures).toContain("source-dependent fair answers: 1")
  })

  test("quality gate is not satisfied when a fair task is incomplete", async () => {
    const root = await workspace()
    const assessment = incompleteAssessmentPayload()
    assessment.suggestions = [suggestionFor(duplicatedTaskId)]
    await completedEvaluation(root, "INTERVIEW-test", { assessment })
    const gate = await gateFor(root)
    const packetViewHash = await readGatePacket(gate, "INTERVIEW-test")
    const [view, error] = await gate.record("INTERVIEW-test", gatePayload(packetViewHash, ["S1"]))
    expect(error).toBeNull()
    expect(view?.status).toBe("not-satisfied")
    expect(view?.gate.failures).toContain(
      `fair tasks incomplete: ${taskIds.length - 1}/${taskIds.length} completed`,
    )
    expect(view?.actionable_suggestions).toEqual(["S1"])
  })

  test("gate marks a report stale when generated output changed", async () => {
    const root = await workspace()
    await completedEvaluation(root)
    const changed = fixtureSpec()
    changed.architecture.system.summary = "Changed after the evaluation."
    await writeSpec(root, changed)
    const gate = new InterviewGateService(root, {
      analyzer: new NoopAnalyzer(),
      now: () => "2026-01-01T00:00:00.000Z",
    })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")
    expect(started?.stale[0]?.message).toContain("generated output changed")
  })

  test("gate marks a report stale when the frozen packet view changed", async () => {
    const root = await workspace()
    await completedEvaluation(root)
    const graphPath = join(
      root,
      ".spec",
      "interviews",
      "INTERVIEW-test",
      "packet",
      "graph-depth-4.json",
    )
    const graph = JSON.parse(await Bun.file(graphPath).text()) as {
      data: { nodes: Array<Record<string, unknown>> }
    }
    graph.data.nodes = [
      {
        id: "CMP-extra",
        kind: "component",
        label: "Extra",
        confidence: "observed",
        parent_id: null,
        summary: null,
        unknowns: [],
      },
    ]
    await writeFile(graphPath, `${JSON.stringify(graph)}\n`)
    const gate = new InterviewGateService(root, {
      analyzer: new NoopAnalyzer(),
      now: () => "2026-01-01T00:00:00.000Z",
    })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")
    expect(started?.stale[0]?.message).toContain("packet view changed")
  })

  test("gate marks a report stale when source verification evidence changed", async () => {
    const root = await workspace()
    await completedEvaluation(root)
    const verificationPath = join(
      root,
      ".spec",
      "interviews",
      "INTERVIEW-test",
      "source-verification.json",
    )
    const verification = JSON.parse(
      await Bun.file(verificationPath).text(),
    ) as InterviewSourceVerification
    verification.rows[0].verdict = "unknown"
    verification.rows[0].excerpt = ""
    await writeFile(verificationPath, `${JSON.stringify(verification, null, 2)}\n`)
    const gate = new InterviewGateService(root, {
      analyzer: new NoopAnalyzer(),
      now: () => "2026-01-01T00:00:00.000Z",
    })
    const [started, error] = await gate.start()
    expect(error).toBeNull()
    expect(started?.pending).toEqual([])
    expect(started?.stale.map((entry) => entry.report_id)).toContain("INTERVIEW-test")
    expect(started?.stale[0]?.message).toContain("source verification")
  })

  test("reproduces byte-identical report and gate files from the same frozen output in two roots", async () => {
    const firstRoot = await namedWorkspace("quality-repro-first-")
    const secondRoot = await namedWorkspace("quality-repro-second-")
    await completedEvaluation(firstRoot)
    await completedEvaluation(secondRoot)
    const firstGate = await gateFor(firstRoot)
    const firstHash = await readGatePacket(firstGate, "INTERVIEW-test")
    const [firstView, firstGateError] = await firstGate.record(
      "INTERVIEW-test",
      gatePayload(firstHash),
    )
    expect(firstGateError).toBeNull()
    expect(firstView?.status).toBe("satisfied")
    const secondGate = await gateFor(secondRoot)
    const secondHash = await readGatePacket(secondGate, "INTERVIEW-test")
    const [secondView, secondGateError] = await secondGate.record(
      "INTERVIEW-test",
      gatePayload(secondHash),
    )
    expect(secondGateError).toBeNull()
    expect(secondView?.status).toBe("satisfied")
    const firstDirectory = join(firstRoot, ".spec", "interviews", "INTERVIEW-test")
    const secondDirectory = join(secondRoot, ".spec", "interviews", "INTERVIEW-test")
    const firstReport = await readStoredReport(firstRoot)
    const secondReport = await readStoredReport(secondRoot)
    expect(secondReport.output_hash).toBe(firstReport.output_hash)
    expect(secondReport.packet_view?.hash).toBe(firstReport.packet_view?.hash)
    expect(firstReport.metrics.report_reproducible).toBe(true)
    expect(secondReport.metrics.report_reproducible).toBe(true)
    for (const name of ["report.json", "report.md", "validation.json", "validation.md"]) {
      const firstBytes = await Bun.file(join(firstDirectory, name)).bytes()
      const secondBytes = await Bun.file(join(secondDirectory, name)).bytes()
      expect(firstBytes.length).toBeGreaterThan(0)
      expect(secondBytes).toEqual(firstBytes)
    }
  })

  test("metrics calculator derives gate failures deterministically from stored evidence", () => {
    const input: QualityMetricsInput = {
      tasks: tasksPayload().tasks as unknown as ReviewerTask[],
      responses: responsesPayload().responses as unknown as InterviewResponse[],
      assessments: assessmentPayload().assessments as unknown as InterviewAssessment[],
      sourceVerification: verificationPayload() as unknown as InterviewSourceVerification,
      suggestions: [] as InterviewSuggestion[],
      reproducible: true,
    }
    const metrics = QualityMetricsCalculator.compute(input)
    expect(metrics.reviewer_task_completion).toBe(100)
    expect(metrics.lineage_clarity).toBe(100)
    expect(QualityMetricsCalculator.gateFailures(metrics, input)).toEqual([])
    const dependent = {
      ...input,
      responses: input.responses.map((response) =>
        response.task_id === "T-lineage-source-processing-sink"
          ? { ...response, requires_source: true }
          : response,
      ),
    }
    const dependentMetrics = QualityMetricsCalculator.compute(dependent)
    expect(QualityMetricsCalculator.gateFailures(dependentMetrics, dependent)).toContain(
      "source-dependent fair answers: 1",
    )
  })

  test("metrics count frozen hidden-information gaps without completing hidden facts", async () => {
    const inventoryText = await readFile(
      join(
        import.meta.dir,
        "fixtures",
        "interview",
        "hidden-information",
        "expected-hidden-information.json",
      ),
      "utf8",
    )
    const inventory = JSON.parse(inventoryText) as {
      cases: Array<{
        id: string
        kind: string
        rubric_topic_id: string
        fact: string
        surface_location: string
        section_id: string
        expected_information_gap: {
          kind: "missing" | "hidden"
          description: string
          surface_location: string | null
        } | null
        expected_outcome: "completed" | "not_completed" | "not_answerable_from_output"
        fair: boolean
        requires_source: boolean
      }>
    }
    const tasks: ReviewerTask[] = inventory.cases.map((testCase) => {
      const topic = ReviewerTaskRubric.topicFor(testCase.rubric_topic_id)
      if (topic === undefined)
        throw new Error(`hidden-information topic unavailable ${testCase.rubric_topic_id}`)
      return {
        id: `T-${testCase.id}`,
        topic: topic.id as ReviewerTaskTopicId,
        category: topic.category,
        prompt: `Locate the key information for ${testCase.id} in the frozen packet.`,
        evidence: [{ path: "src/io.ts", start_line: 1, end_line: 1 }],
        key_information: [{ fact: testCase.fact, surface_location: testCase.surface_location }],
      }
    })
    const responses: InterviewResponse[] = inventory.cases.map((testCase) => ({
      task_id: `T-${testCase.id}`,
      summary: testCase.fact,
      requires_source: testCase.requires_source,
      evidence_sections: [testCase.section_id],
      claims: [],
      information_gaps:
        testCase.expected_information_gap === null ? [] : [testCase.expected_information_gap],
      explicit_unknowns: [],
    }))
    const assessments: InterviewAssessment[] = inventory.cases.map((testCase) => ({
      task_id: `T-${testCase.id}`,
      outcome: testCase.expected_outcome,
      fair: testCase.fair,
      why: `Frozen hidden-information case ${testCase.id} has expected outcome ${testCase.expected_outcome}.`,
      evidence: [{ path: "src/io.ts", start_line: 1, end_line: 1 }],
      evidence_sections: [testCase.section_id],
    }))
    const input: QualityMetricsInput = {
      tasks,
      responses,
      assessments,
      sourceVerification: { version: 2, rows: [] },
      suggestions: [],
      reproducible: true,
    }
    const metrics = QualityMetricsCalculator.compute(input)
    const repeatedMetrics = QualityMetricsCalculator.compute(input)
    expect(repeatedMetrics).toEqual(metrics)
    const hiddenCases = inventory.cases.filter((testCase) => testCase.kind === "hidden")
    const displayedCases = inventory.cases.filter((testCase) => testCase.kind === "displayed")
    expect(hiddenCases.length).toBeGreaterThan(0)
    expect(displayedCases.length).toBeGreaterThan(0)
    expect(metrics.hidden_information_gaps).toBe(hiddenCases.length)
    expect(metrics.missing_information_gaps).toBe(0)
    expect(metrics.information_gaps_total).toBe(hiddenCases.length)
    expect(metrics.source_dependent_fair_answers).toBe(0)
    expect(metrics.fair_tasks).toBe(inventory.cases.length)
    expect(metrics.completed_fair_tasks).toBe(displayedCases.length)
    for (const hiddenCase of hiddenCases) {
      const assessment = assessments.find((candidate) => candidate.task_id === `T-${hiddenCase.id}`)
      expect(assessment?.outcome).toBe("not_completed")
      expect(assessment?.outcome).not.toBe("completed")
    }
    for (const displayedCase of displayedCases) {
      const assessment = assessments.find(
        (candidate) => candidate.task_id === `T-${displayedCase.id}`,
      )
      expect(assessment?.outcome).toBe("completed")
    }
    const failures = QualityMetricsCalculator.gateFailures(metrics, input)
    expect(failures).toContain(
      `fair tasks incomplete: ${displayedCases.length}/${inventory.cases.length} completed`,
    )
    expect(failures.some((failure) => failure.includes("implicit information gaps"))).toBe(false)
    expect(failures.some((failure) => failure.includes("source-dependent"))).toBe(false)
  })
})
