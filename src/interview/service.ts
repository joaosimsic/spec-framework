import { basename, join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import {
  COMPREHENSION_PROMPTS,
  COMPREHENSION_QUESTIONS,
  type ComprehensionQuestion,
} from "../comprehension"
import {
  ChromeViewCapture,
  PacketPresenter,
  PayloadParser,
  SourceBrowser,
  SubjectAnalyzer,
  WorkbenchAssets,
  WorkbenchPacketBuilder,
  type PacketBuilder,
  type SourceListView,
  type SourceReadView,
  type SourceSearchView,
  type SubjectAnalysis,
  type WorkbenchAssetManager,
} from "../refinement"
import { InterviewPacketView } from "./packet-view"
import { InterviewReportWriter } from "./report-writer"
import { InterviewStore } from "./store"
import type {
  ActiveInterview,
  InterviewArtifactView,
  InterviewAssessmentPayload,
  InterviewGrade,
  InterviewMetrics,
  InterviewPhase,
  InterviewQuestion,
  InterviewQuestionPayload,
  InterviewPacketManifest,
  InterviewPacketSectionView,
  InterviewReport,
  InterviewReportView,
  InterviewServiceOptions,
  InterviewStatusView,
} from "./types"
import { InterviewValidation } from "./validation"

export class InterviewService {
  private readonly baseDirectory: string
  private readonly packetBuilder: PacketBuilder
  private readonly analyzer: SubjectAnalysis
  private readonly assets: WorkbenchAssetManager
  private readonly now: () => string
  private readonly reportId: () => string
  private readonly store: InterviewStore
  private readonly validation = new InterviewValidation()
  private readonly active = new Map<string, ActiveInterview>()

  constructor(baseDirectory: string, options: InterviewServiceOptions = {}) {
    this.baseDirectory = baseDirectory
    this.packetBuilder =
      options.packetBuilder ??
      new WorkbenchPacketBuilder(
        join(import.meta.dir, "..", "workbench", "web", "dist"),
        new ChromeViewCapture(),
      )
    this.analyzer = options.analyzer ?? new SubjectAnalyzer(baseDirectory)
    this.assets = options.assets ?? new WorkbenchAssets(baseDirectory)
    this.now = options.now ?? (() => new Date().toISOString())
    this.reportId =
      options.reportId ??
      (() => `INTERVIEW-${this.now().replaceAll(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`)
    this.store = new InterviewStore(baseDirectory, this.now)
  }

  async start(): Promise<Result<InterviewStatusView, string>> {
    const assets = await this.assets.ensure()
    if (assets[1] !== null) return fail(`workbench assets are unavailable: ${assets[1]}`)
    const reportId = this.reportId()
    if (this.active.has(reportId)) return fail(`interview already exists: ${reportId}`)
    const analyzed = await this.analyzer.analyze(this.baseDirectory)
    if (analyzed[1] !== null) return fail(analyzed[1])
    const [source, sourceError] = await SourceBrowser.create(this.baseDirectory)
    if (sourceError !== null || source === null) return fail(sourceError ?? "source is unavailable")
    const subjectName = basename(this.baseDirectory)
    const directory = this.store.reportDirectory(reportId)
    const packet = await this.packetBuilder.build({
      subjectRoot: this.baseDirectory,
      subjectName,
      subjectCommit: "working-tree",
      toolRoot: this.baseDirectory,
      toolCommit: "working-tree",
      outputDirectory: join(directory, "packet"),
    })
    if (packet[1] !== null || packet[0] === null) return fail(packet[1] ?? "packet failed")
    const interview: ActiveInterview = {
      reportId,
      directory,
      subjectName,
      outputHash: packet[0].specHash,
      packet: packet[0],
      packetManifest: null,
      sectionsRead: [],
      source,
      phase: "questions",
      questions: [],
      answers: [],
      report: null,
      reportPath: null,
    }
    this.active.set(reportId, interview)
    return ok(this.view(interview))
  }

  async recordQuestions(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = this.require(reportId, ["questions"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "questions failed")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "questions payload is invalid")
    }
    const validated = await this.validation.validateQuestions(parsed[0], interview[0].source)
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "questions are invalid")
    }
    const built = this.buildQuestions(validated[0])
    if (built[1] !== null || built[0] === null) return fail(built[1] ?? "questions are invalid")
    const questions = built[0]
    const written = await this.store.writeJson(
      join(interview[0].directory, "questions.json"),
      questions,
    )
    if (written[1] !== null) return fail(written[1])
    interview[0].questions = questions
    const presented = await this.presentPacket(interview[0])
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet presentation failed")
    }
    interview[0].packetManifest = presented[0]
    interview[0].phase = "answers"
    return ok(this.view(interview[0]))
  }

  async packetManifest(reportId: string): Promise<Result<InterviewPacketManifest, string>> {
    const interview = this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null) return fail(interview[1] ?? "packet failed")
    if (interview[0].packetManifest !== null) return ok(interview[0].packetManifest)
    const presented = await this.presentPacket(interview[0])
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet presentation failed")
    }
    interview[0].packetManifest = presented[0]
    return ok(presented[0])
  }

  async packetIndex(
    reportId: string,
  ): Promise<
    Result<{ manifest: InterviewPacketManifest; questions: InterviewQuestion[] }, string>
  > {
    const manifest = await this.packetManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet manifest is unavailable")
    }
    const interview = this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "interview is unavailable")
    }
    return ok({ manifest: manifest[0], questions: interview[0].questions })
  }

  async packetSection(
    reportId: string,
    ids: string[],
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const interview = this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "packet failed")
    }
    const packetView = new InterviewPacketView(this.presentedDirectory(interview[0]))
    const sections = await packetView.read(ids)
    if (sections[1] !== null || sections[0] === null) {
      return fail(sections[1] ?? "packet section failed")
    }
    const served = await packetView.markRead(ids)
    if (served[1] !== null || served[0] === null) {
      return fail(served[1] ?? "packet read receipt failed")
    }
    interview[0].sectionsRead = served[0]
    return ok(sections[0])
  }

  async recordAnswers(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "answers failed")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "answers payload is invalid")
    }
    const validated = this.validation.validateAnswers(parsed[0], interview[0].questions)
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "answers are invalid")
    }
    const receipts = await this.packetReceipts(interview[0])
    if (receipts[1] !== null || receipts[0] === null) {
      return fail(receipts[1] ?? "packet receipts are unavailable")
    }
    interview[0].sectionsRead = receipts[0].served
    const missing = receipts[0].manifest.sections
      .filter((section) => section.required && !receipts[0].served.includes(section.id))
      .map((section) => section.id)
    if (missing.length > 0) {
      return fail(`answers require every packet section; missing: ${missing.join(", ")}`)
    }
    const known = new Set(receipts[0].manifest.sections.map((section) => section.id))
    for (const answer of validated[0].answers) {
      const cited = answer.evidence_sections ?? []
      if (cited.length === 0) {
        return fail(`answer for ${answer.question_id} cites no packet sections`)
      }
      for (const id of cited) {
        if (!known.has(id) || !receipts[0].served.includes(id)) {
          return fail(`answer for ${answer.question_id} cites an unread packet section: ${id}`)
        }
      }
    }
    const written = await this.store.writeJson(
      join(interview[0].directory, "answers.json"),
      validated[0],
    )
    if (written[1] !== null) return fail(written[1])
    interview[0].answers = validated[0].answers
    interview[0].phase = "assessment"
    return ok(this.view(interview[0]))
  }

  async artifact(
    reportId: string,
    kind: "questions" | "answers",
  ): Promise<Result<InterviewArtifactView, string>> {
    const interview = this.active.get(reportId)
    if (interview === undefined) return fail(`unknown interview: ${reportId}`)
    if (kind === "questions") {
      return ok({ kind, text: JSON.stringify(interview.questions, null, 2) })
    }
    if (interview.phase === "questions" || interview.phase === "answers") {
      return fail("answers are not available yet")
    }
    return ok({ kind, text: JSON.stringify(interview.answers, null, 2) })
  }

  async recordAssessment(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewReportView, string>> {
    const interview = this.require(reportId, ["assessment"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "assessment failed")
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "assessment payload is invalid")
    }
    const validated = await this.validation.validateAssessment(
      parsed[0],
      interview[0].questions,
      interview[0].answers,
      interview[0].source,
    )
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "assessment is invalid")
    }
    const report = this.buildReport(interview[0], validated[0])
    const written = await InterviewReportWriter.write(interview[0].directory, report)
    if (written[1] !== null || written[0] === null) return fail(written[1] ?? "report failed")
    const stored = await this.store.createReport(report)
    if (stored[1] !== null) return fail(stored[1])
    interview[0].report = report
    interview[0].reportPath = written[0].path
    interview[0].phase = "reported"
    return ok({
      report_id: reportId,
      status: report.status,
      report: written[0].markdown,
      path: written[0].path,
    })
  }

  async report(reportId: string): Promise<Result<InterviewReportView, string>> {
    const active = this.active.get(reportId)
    if (active !== undefined && active.report !== null && active.reportPath !== null) {
      return ok({
        report_id: reportId,
        status: active.report.status,
        report: InterviewReportWriter.markdown(active.report),
        path: active.reportPath,
      })
    }
    const stored = await this.store.readReport(reportId)
    if (stored[1] !== null || stored[0] === null) return fail(stored[1] ?? "report is unavailable")
    const path = join(this.store.reportDirectory(reportId), "report.md")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "report is unavailable")
    return ok({ report_id: reportId, status: stored[0].status, report: text, path })
  }

  sourceList(reportId: string, query = ""): Result<SourceListView, string> {
    const interview = this.require(reportId, ["questions", "assessment"])
    if (interview[1] !== null || interview[0] === null) return fail(interview[1] ?? "source failed")
    return ok(interview[0].source.list(query))
  }

  sourceRead(
    reportId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    const interview = this.require(reportId, ["questions", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return Promise.resolve(fail(interview[1] ?? "source failed"))
    }
    return interview[0].source.read(path, startLine, endLine)
  }

  sourceSearch(reportId: string, query: string): Promise<Result<SourceSearchView, string>> {
    const interview = this.require(reportId, ["questions", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return Promise.resolve(fail(interview[1] ?? "source failed"))
    }
    return interview[0].source.search(query)
  }

  status(reportId: string): Result<InterviewStatusView, string> {
    const interview = this.active.get(reportId)
    if (interview === undefined) return fail(`unknown interview: ${reportId}`)
    return ok(this.view(interview))
  }

  private buildQuestions(payload: InterviewQuestionPayload): Result<InterviewQuestion[], string> {
    const anchors = COMPREHENSION_QUESTIONS.map((question) => ({
      id: question,
      kind: "anchor" as const,
      category: question,
      prompt: COMPREHENSION_PROMPTS[question as ComprehensionQuestion],
      evidence: [],
    }))
    const dynamic = payload.questions.map((question) => ({
      ...question,
      kind: "dynamic" as const,
    }))
    const ids = [...anchors, ...dynamic].map((question) => question.id)
    if (new Set(ids).size !== ids.length) return fail("question ids are duplicated")
    return ok([...anchors, ...dynamic])
  }

  private buildReport(
    interview: ActiveInterview,
    assessment: InterviewAssessmentPayload,
  ): InterviewReport {
    return {
      version: 1,
      report_id: interview.reportId,
      created_at: this.now(),
      subject_name: interview.subjectName,
      output_hash: interview.outputHash,
      packet: interview.packet,
      packet_view:
        interview.packetManifest === null
          ? undefined
          : {
              hash: interview.packetManifest.hash,
              manifest_path: join(this.presentedDirectory(interview), "manifest.json"),
              total_bytes: interview.packetManifest.total_bytes,
              sections_read: interview.sectionsRead,
            },
      status: "interviewed",
      questions: interview.questions,
      answers: interview.answers,
      grades: assessment.grades,
      suggestions: assessment.suggestions,
      metrics: this.metrics(interview.answers, assessment.grades),
    }
  }

  private metrics(answers: ActiveInterview["answers"], grades: InterviewGrade[]): InterviewMetrics {
    const outputScores = grades
      .filter((grade) => grade.fair)
      .map((grade) => this.correctnessScore(grade.correctness))
    const questionScores = grades.map((grade) => (grade.fair ? 4 : 0))
    const clear = answers.filter((answer) => answer.clear).length
    const outputAwareness = this.average(outputScores)
    const questionAwareness = this.average(questionScores)
    const coverage = answers.length === 0 ? 0 : (clear / answers.length) * 4
    return {
      output_awareness: outputAwareness,
      question_awareness: questionAwareness,
      coverage: this.round(coverage),
      overall: this.round((outputAwareness + questionAwareness + coverage) / 3),
    }
  }

  private correctnessScore(correctness: InterviewGrade["correctness"]): number {
    if (correctness === "correct") return 4
    if (correctness === "partial") return 2
    return 0
  }

  private average(values: number[]): number {
    if (values.length === 0) return 0
    return this.round(values.reduce((total, value) => total + value, 0) / values.length)
  }

  private round(value: number): number {
    return Math.round(value * 100) / 100
  }

  private view(interview: ActiveInterview): InterviewStatusView {
    return {
      report_id: interview.reportId,
      phase: interview.phase,
      output_hash: interview.outputHash,
      subject_name: interview.subjectName,
      questions: interview.questions.length,
      answers: interview.answers.length,
      grades: interview.report?.grades.length ?? 0,
      suggestions: interview.report?.suggestions.length ?? 0,
      packet_view_hash: interview.packetManifest?.hash ?? null,
      sections: interview.packetManifest?.sections.length ?? 0,
      sections_read: interview.sectionsRead.length,
      report_path: interview.reportPath,
    }
  }

  private presentedDirectory(interview: ActiveInterview): string {
    return join(interview.directory, "packet", "presented")
  }

  private async presentPacket(
    interview: ActiveInterview,
  ): Promise<Result<InterviewPacketManifest, string>> {
    const presented = await PacketPresenter.presentInterview(
      interview.packet,
      interview.questions.map((question) => ({ id: question.id, prompt: question.prompt })),
    )
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet presentation failed")
    }
    return new InterviewPacketView(this.presentedDirectory(interview)).ensure(presented[0])
  }

  private async packetReceipts(
    interview: ActiveInterview,
  ): Promise<Result<{ manifest: InterviewPacketManifest; served: string[] }, string>> {
    const manifest = await this.packetManifest(interview.reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet manifest is unavailable")
    }
    const served = await new InterviewPacketView(this.presentedDirectory(interview)).served()
    if (served[1] !== null || served[0] === null) {
      return fail(served[1] ?? "packet read receipt is unavailable")
    }
    return ok({ manifest: manifest[0], served: served[0] })
  }

  private require(reportId: string, phases: InterviewPhase[]): Result<ActiveInterview, string> {
    const interview = this.active.get(reportId)
    if (interview === undefined) return fail(`unknown interview: ${reportId}`)
    if (!phases.includes(interview.phase)) {
      return fail(`interview is in phase ${interview.phase}; expected ${phases.join(" or ")}`)
    }
    return ok(interview)
  }
}
