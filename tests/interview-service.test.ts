import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { InterviewGateService } from "../src/interview/gate-service"
import { InterviewService } from "../src/interview/service"
import { GATE_CRITERIA } from "../src/interview/criteria"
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
    await writeSpec(subjectRoot, { implementation: { files: [{ path: "src/math.ts" }] } })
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

async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "interview-service-"))
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "src", "math.ts"),
    "export function add(a: number, b: number) {\n  return a + b\n}\n",
  )
  return root
}

const questionPayload = {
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

function gatePayload(verdict: "validated" | "rejected", packetViewHash: string) {
  return {
    version: 1,
    verdict,
    packet_view_hash: packetViewHash,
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
  await service.recordQuestions(reportId, questionPayload)
  await serveRequired(service, reportId)
  await service.recordAnswers(reportId, answerPayload())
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
    expect(service.sourceList("INTERVIEW-test")[0]?.files).toEqual(["src/math.ts"])
    expect((await service.recordQuestions("INTERVIEW-test", questionPayload))[0]?.phase).toBe(
      "answers",
    )
    const [packet, packetError] = await service.packetIndex("INTERVIEW-test")
    expect(packetError).toBeNull()
    expect(packet?.questions.map((question) => question.id)).toContain("Q1")
    expect(packet?.manifest.sections.map((section) => section.id)).toContain("census")
    await serveRequired(service, "INTERVIEW-test")
    expect((await service.recordAnswers("INTERVIEW-test", answerPayload()))[0]?.phase).toBe(
      "assessment",
    )
    const [report, reportError] = await service.recordAssessment(
      "INTERVIEW-test",
      assessmentPayload(),
    )
    expect(reportError).toBeNull()
    expect(report?.status).toBe("interviewed")
    expect(report?.report).toContain("How are numbers combined?")
    expect(report?.report).toContain("Show arithmetic flow")
    expect(await Bun.file(report?.path ?? "").exists()).toBe(true)
    const index = await Bun.file(join(root, ".spec", "interviews", "index.json")).text()
    expect(index).toContain("INTERVIEW-test")
  })

  test("requires cited packet sections that were served", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    await service.recordQuestions("INTERVIEW-test", questionPayload)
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
      (await service.recordQuestions("INTERVIEW-json", JSON.stringify(questionPayload)))[1],
    ).toBeNull()
    await serveRequired(service, "INTERVIEW-json")
    expect(
      (await service.recordAnswers("INTERVIEW-json", JSON.stringify(answerPayload())))[1],
    ).toBeNull()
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
      JSON.stringify(gatePayload("validated", context?.manifest.hash ?? "")),
    )
    expect(validationError).toBeNull()
    expect(validated?.status).toBe("validated")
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
    await service.recordQuestions("INTERVIEW-test", questionPayload)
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
    await service.recordQuestions("INTERVIEW-unfair", questionPayload)
    await serveRequired(service, "INTERVIEW-unfair")
    const answers = answerPayload()
    answers.answers = answers.answers.map((answer) =>
      answer.question_id === "Q1" ? { ...answer, answerable_from_output: false } : answer,
    )
    await service.recordAnswers("INTERVIEW-unfair", answers)
    const [report, error] = await service.recordAssessment("INTERVIEW-unfair", assessmentPayload())
    expect(report).toBeNull()
    expect(error).toContain("not answerable from output but is marked fair")
  })

  test("rejects source leakage in dynamic questions", async () => {
    const root = await workspace()
    const service = await interview(root)
    await service.start()
    const [recorded, error] = await service.recordQuestions("INTERVIEW-test", {
      ...questionPayload,
      questions: [
        {
          ...questionPayload.questions[0],
          prompt: "What does src/math.ts do?",
        },
        ...questionPayload.questions.slice(1),
      ],
    })
    expect(recorded).toBeNull()
    expect(error).toContain("leaks source detail")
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
      gatePayload("validated", context?.manifest.hash ?? ""),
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
      gatePayload("validated", context?.manifest.hash ?? ""),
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
    const invalid = gatePayload("validated", before?.manifest.hash ?? "")
    invalid.criteria[0] = { ...invalid.criteria[0], score: 1 }
    const [recorded, error] = await gate.record("INTERVIEW-test", invalid)
    expect(recorded).toBeNull()
    expect(error).toContain("below the pass score")
    const [context, contextError] = await gate.context("INTERVIEW-test")
    expect(contextError).toBeNull()
    expect(context?.report.status).toBe("interviewed")
  })

  test("rejects a gate before every required section is read", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    const [context] = await gate.context("INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload("validated", context?.manifest.hash ?? ""),
    )
    expect(recorded).toBeNull()
    expect(error).toContain("requires every packet section")
  })

  test("rejects a gate for a different packet view", async () => {
    const root = await workspace()
    await completedInterview(root)
    const gate = new InterviewGateService(root, { analyzer: new FakeAnalyzer() })
    await gate.start()
    await readValidationPacket(gate, "INTERVIEW-test")
    const [recorded, error] = await gate.record(
      "INTERVIEW-test",
      gatePayload("validated", "wrong-view"),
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
      gatePayload("rejected", context?.manifest.hash ?? ""),
    )
    expect(error).toBeNull()
    expect(rejected?.status).toBe("rejected")
    expect(rejected?.summary).toContain("Not worth")
  })
})
