import { createHash } from "node:crypto"
import { basename, join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { EquivalenceMatrix, EquivalenceSourceReader, type EquivalenceReport } from "../equivalence"
import { RuntimeStore } from "../runtime"
import type { GeneratedSpec } from "../spec"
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
import { InterviewConsistency } from "./consistency"
import { PacketViewStore } from "../refinement/packet-view"
import { InterviewReportWriter } from "./report-writer"
import { SourceAgreement } from "./source-agreement"
import { InterviewStore } from "./store"
import type {
  ActiveInterview,
  InterviewArtifactView,
  InterviewAssessmentPayload,
  InterviewGrade,
  InterviewGradingContextView,
  InterviewMetrics,
  InterviewEquivalenceRef,
  InterviewPhase,
  InterviewQuestion,
  InterviewQuestionPayload,
  InterviewPacketManifest,
  InterviewPacketSectionView,
  InterviewReport,
  InterviewReportView,
  InterviewServiceOptions,
  InterviewSourceReviewRef,
  InterviewSourceRowView,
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
    if (!InterviewStore.validReportId(reportId)) return fail("interview report id is not valid")
    if (this.active.has(reportId)) return fail(`interview already exists: ${reportId}`)
    const analyzed = await this.analyzer.analyze(this.baseDirectory)
    if (analyzed[1] !== null) return fail(analyzed[1])
    const [source, sourceError] = await SourceBrowser.create(this.baseDirectory)
    if (sourceError !== null || source === null) return fail(sourceError ?? "source is unavailable")
    const [spec, specError] = await this.readSpec()
    if (specError !== null || spec === null)
      return fail(specError ?? "generated spec is unavailable")
    const [equivalenceSource, equivalenceError] = await EquivalenceSourceReader.read(
      this.baseDirectory,
    )
    if (equivalenceError !== null || equivalenceSource === null) {
      return fail(equivalenceError ?? "analysis export is unavailable")
    }
    const [runtimeEvidence, runtimeError] = await RuntimeStore.read(this.baseDirectory)
    if (runtimeError !== null) return fail(runtimeError)
    if (
      runtimeEvidence !== null &&
      (runtimeEvidence.source_hash !== equivalenceSource.hash ||
        runtimeEvidence.inventory_hash !== equivalenceSource.inventory_hash)
    ) {
      return fail("runtime evidence is stale; rerun spec runtime collect")
    }
    const matrix = EquivalenceMatrix.build(spec, equivalenceSource, runtimeEvidence)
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
    const matrixWritten = await this.store.writeJson(join(directory, "matrix.json"), matrix)
    if (matrixWritten[1] !== null) return fail(matrixWritten[1])
    const interview: ActiveInterview = {
      reportId,
      directory,
      subjectName,
      outputHash: packet[0].specHash,
      packet: packet[0],
      matrix,
      sourceReview: null,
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
    const persisted = await this.persist(interview)
    if (persisted[1] !== null) {
      this.active.delete(reportId)
      return fail(persisted[1])
    }
    return ok(this.view(interview))
  }

  async recordQuestions(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["questions"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "questions failed")
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "questions payload is invalid")
    }
    const validated = await this.validation.validateQuestions(
      parsed[0],
      interview[0].source,
      interview[0].matrix,
    )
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
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok(this.view(interview[0]))
  }

  async packetManifest(reportId: string): Promise<Result<InterviewPacketManifest, string>> {
    const interview = await this.require(reportId, ["answers", "assessment"])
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
    const interview = await this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "interview is unavailable")
    }
    return ok({ manifest: manifest[0], questions: interview[0].questions })
  }

  async packetSection(
    reportId: string,
    ids: string[],
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const interview = await this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "packet failed")
    }
    const packetView = new PacketViewStore(this.presentedDirectory(interview[0]))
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

  async gradingContext(reportId: string): Promise<Result<InterviewGradingContextView, string>> {
    const interview = await this.require(reportId, ["assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "grading context failed")
    }
    const manifest = await this.packetManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet manifest is unavailable")
    }
    return ok({
      report_id: reportId,
      packet_view_hash: manifest[0].hash,
      manifest: manifest[0],
      questions: interview[0].questions,
      answers: interview[0].answers,
    })
  }

  async gradingSection(
    reportId: string,
    ids: string[],
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const interview = await this.require(reportId, ["assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "grading section failed")
    }
    const cited = new Set(interview[0].answers.flatMap((answer) => answer.evidence_sections ?? []))
    for (const id of ids) {
      if (!cited.has(id)) {
        return fail(`packet section was not cited by an answer: ${id}`)
      }
    }
    return new PacketViewStore(this.presentedDirectory(interview[0])).read(ids)
  }

  async recordAnswers(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["answers"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "answers failed")
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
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
    const [spec, specError] = await this.readSpec()
    if (specError !== null || spec === null) {
      return fail(specError ?? "generated spec is unavailable")
    }
    const consistent = InterviewConsistency.verify(validated[0].answers, spec)
    if (consistent[1] !== null) return fail(consistent[1])
    const written = await this.store.writeJson(
      join(interview[0].directory, "answers.json"),
      validated[0],
    )
    if (written[1] !== null) return fail(written[1])
    interview[0].answers = validated[0].answers
    interview[0].phase = "assessment"
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok(this.view(interview[0]))
  }

  async sourceReviewRows(reportId: string): Promise<Result<InterviewSourceRowView[], string>> {
    const interview = await this.require(reportId, ["questions", "answers", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source review is unavailable")
    }
    return ok(
      this.sourceSample(interview[0]).map((row) => ({
        row_id: row.id,
        level: row.level,
        category: row.category,
        expected: row.expected,
        source_anchor: row.source_anchor,
        scope: row.scope,
      })),
    )
  }

  async recordSourceReview(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["questions", "answers", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source review is unavailable")
    }
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "source review payload is invalid")
    }
    const sample = this.sourceSample(interview[0])
    const validated = await this.validation.validateSourceReview(
      parsed[0],
      interview[0].matrix,
      sample.map((row) => row.id),
      interview[0].source,
    )
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "source review is invalid")
    }
    const written = await this.store.writeJson(this.sourceReviewPath(interview[0]), validated[0])
    if (written[1] !== null) return fail(written[1])
    interview[0].sourceReview = validated[0]
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok(this.view(interview[0]))
  }

  async artifact(
    reportId: string,
    kind: "questions" | "answers",
  ): Promise<Result<InterviewArtifactView, string>> {
    const interview = await this.require(reportId, [
      "questions",
      "answers",
      "assessment",
      "reported",
    ])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "artifact is unavailable")
    }
    if (kind === "questions") {
      return ok({ kind, text: JSON.stringify(interview[0].questions, null, 2) })
    }
    if (interview[0].phase === "questions" || interview[0].phase === "answers") {
      return fail("answers are not available yet")
    }
    return ok({ kind, text: JSON.stringify(interview[0].answers, null, 2) })
  }

  async recordAssessment(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewReportView, string>> {
    const interview = await this.require(reportId, ["assessment"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "assessment failed")
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "assessment payload is invalid")
    }
    if (interview[0].sourceReview === null) {
      if (this.sourceSample(interview[0]).length > 0) {
        return fail("source review is required before assessment")
      }
      interview[0].sourceReview = {
        version: 1,
        matrix_hash: this.matrixHash(interview[0].matrix),
        sample_policy: "bounded-discrepancies-and-area-sample",
        rows: [],
      }
      const written = await this.store.writeJson(
        this.sourceReviewPath(interview[0]),
        interview[0].sourceReview,
      )
      if (written[1] !== null) return fail(written[1])
    }
    const validated = await this.validation.validateAssessment(
      parsed[0],
      interview[0].questions,
      interview[0].answers,
      interview[0].packetManifest?.sections ?? [],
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
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok({
      report_id: reportId,
      status: report.status,
      report: written[0].markdown,
      path: written[0].path,
    })
  }

  async report(reportId: string): Promise<Result<InterviewReportView, string>> {
    const stored = await this.store.readReport(reportId)
    if (stored[1] !== null || stored[0] === null) return fail(stored[1] ?? "report is unavailable")
    return ok({
      report_id: reportId,
      status: stored[0].status,
      report: InterviewReportWriter.markdown(stored[0]),
      path: join(this.store.reportDirectory(reportId), "report.md"),
    })
  }

  async sourceList(reportId: string, query = ""): Promise<Result<SourceListView, string>> {
    const interview = await this.require(reportId, ["questions", "answers", "assessment"])
    if (interview[1] !== null || interview[0] === null) return fail(interview[1] ?? "source failed")
    return ok(interview[0].source.list(query))
  }

  async sourceRead(
    reportId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    const interview = await this.require(reportId, ["questions", "answers", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source failed")
    }
    return interview[0].source.read(path, startLine, endLine)
  }

  async sourceSearch(reportId: string, query: string): Promise<Result<SourceSearchView, string>> {
    const interview = await this.require(reportId, ["questions", "answers", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source failed")
    }
    return interview[0].source.search(query)
  }

  async equivalence(reportId: string): Promise<Result<EquivalenceReport, string>> {
    const interview = await this.require(reportId, [
      "questions",
      "answers",
      "assessment",
      "reported",
    ])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "equivalence is unavailable")
    }
    return ok(interview[0].matrix)
  }

  async status(reportId: string): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, [
      "questions",
      "answers",
      "assessment",
      "reported",
    ])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "interview is unavailable")
    }
    return ok(this.view(interview[0]))
  }

  private buildQuestions(payload: InterviewQuestionPayload): Result<InterviewQuestion[], string> {
    const anchors = COMPREHENSION_QUESTIONS.map((question) => ({
      id: question,
      kind: "anchor" as const,
      category: question,
      prompt: COMPREHENSION_PROMPTS[question as ComprehensionQuestion],
      evidence: [],
      matrix_row_ids: [],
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
      equivalence: this.equivalenceRef(interview),
      source_review: this.sourceReviewRef(interview),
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
    const review = interview.sourceReview ?? {
      version: 1 as const,
      matrix_hash: this.matrixHash(interview.matrix),
      sample_policy: "bounded-discrepancies-and-area-sample" as const,
      rows: [],
    }
    const agreement = SourceAgreement.compute(interview.matrix, review)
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
      matrix_rows: interview.matrix.rows.length,
      matrix_required_areas: this.coverage(interview).required_areas,
      matrix_covered_areas: this.coverage(interview).covered_areas,
      matrix_percent: this.coverage(interview).percent,
      source_review_rows: interview.sourceReview?.rows.length ?? 0,
      source_review_required: this.sourceSample(interview).length,
      source_agreement: agreement.agreement,
      source_matched: agreement.matched_rows,
      source_mismatched: agreement.mismatched_rows,
      source_unknown: agreement.unknown_rows,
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
    return new PacketViewStore(this.presentedDirectory(interview)).ensure(presented[0])
  }

  private async packetReceipts(
    interview: ActiveInterview,
  ): Promise<Result<{ manifest: InterviewPacketManifest; served: string[] }, string>> {
    const manifest = await this.packetManifest(interview.reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet manifest is unavailable")
    }
    const served = await new PacketViewStore(this.presentedDirectory(interview)).served()
    if (served[1] !== null || served[0] === null) {
      return fail(served[1] ?? "packet read receipt is unavailable")
    }
    return ok({ manifest: manifest[0], served: served[0] })
  }

  private async persist(interview: ActiveInterview): Promise<Result<true, string>> {
    return this.store.writeState({
      version: 1,
      report_id: interview.reportId,
      subject_name: interview.subjectName,
      output_hash: interview.outputHash,
      packet: interview.packet,
      matrix: interview.matrix,
      source_review: interview.sourceReview,
      phase: interview.phase,
      questions: interview.questions,
      answers: interview.answers,
      report_path: interview.reportPath,
    })
  }

  private async hydrate(reportId: string): Promise<Result<ActiveInterview, string>> {
    const state = await this.store.readState(reportId)
    if (state[1] !== null || state[0] === null) return fail(state[1] ?? "interview is unavailable")
    const [source, sourceError] = await SourceBrowser.create(this.baseDirectory)
    if (sourceError !== null || source === null) return fail(sourceError ?? "source is unavailable")
    const directory = this.store.reportDirectory(reportId)
    const packetView = new PacketViewStore(join(directory, "packet", "presented"))
    let manifest: InterviewPacketManifest | null = null
    let served: string[] = []
    if (state[0].phase !== "questions") {
      const stored = await packetView.manifest()
      if (stored[1] !== null || stored[0] === null) {
        return fail(stored[1] ?? "packet view is unavailable")
      }
      manifest = stored[0]
      const receipts = await packetView.served()
      if (receipts[1] !== null || receipts[0] === null) {
        return fail(receipts[1] ?? "packet read receipt is unavailable")
      }
      served = receipts[0]
    }
    let report: InterviewReport | null = null
    if (state[0].phase === "reported") {
      const stored = await this.store.readReport(reportId)
      if (stored[1] !== null || stored[0] === null) {
        return fail(stored[1] ?? "interview report is unavailable")
      }
      report = stored[0]
    }
    const interview: ActiveInterview = {
      reportId: state[0].report_id,
      directory,
      subjectName: state[0].subject_name,
      outputHash: state[0].output_hash,
      packet: state[0].packet,
      matrix: state[0].matrix,
      sourceReview: state[0].source_review ?? null,
      packetManifest: manifest,
      sectionsRead: served,
      source,
      phase: state[0].phase,
      questions: state[0].questions,
      answers: state[0].answers,
      report,
      reportPath: state[0].report_path,
    }
    this.active.set(reportId, interview)
    return ok(interview)
  }

  private sourceSample(interview: ActiveInterview): EquivalenceReport["rows"] {
    return EquivalenceMatrix.reviewRows(interview.matrix)
  }

  private sourceReviewPath(interview: ActiveInterview): string {
    return join(interview.directory, "source-review.json")
  }

  private sourceReviewRef(interview: ActiveInterview): InterviewSourceReviewRef {
    const review = interview.sourceReview ?? {
      version: 1 as const,
      matrix_hash: this.matrixHash(interview.matrix),
      sample_policy: "bounded-discrepancies-and-area-sample" as const,
      rows: [],
    }
    const required = this.sourceSample(interview).length
    return {
      path: this.sourceReviewPath(interview),
      hash:
        interview.sourceReview === null
          ? this.hashValue("")
          : this.hashValue(JSON.stringify(review)),
      sample_policy: review.sample_policy,
      required_rows: required,
      ...SourceAgreement.compute(interview.matrix, review),
    }
  }

  private hashValue(value: string): string {
    return createHash("sha256").update(value).digest("hex")
  }

  private coverage(interview: ActiveInterview) {
    return EquivalenceMatrix.coverage(
      interview.matrix,
      interview.questions.flatMap((question) => question.matrix_row_ids),
    )
  }

  private equivalenceRef(interview: ActiveInterview): InterviewEquivalenceRef {
    return {
      matrix_path: join(interview.directory, "matrix.json"),
      hash: this.matrixHash(interview.matrix),
      source_hash: interview.matrix.source_hash,
      inventory_hash: interview.matrix.inventory_hash,
      snapshot_id: interview.matrix.snapshot_id,
      commit: interview.matrix.commit,
      spec_version: interview.matrix.spec_version,
      metrics: interview.matrix.metrics,
      coverage: this.coverage(interview),
      thresholds: interview.matrix.thresholds,
    }
  }

  private matrixHash(matrix: EquivalenceReport): string {
    return createHash("sha256").update(JSON.stringify(matrix)).digest("hex")
  }

  private async outputHash(): Promise<Result<string, string>> {
    const path = join(this.baseDirectory, "spec", "generated", "spec.gen.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(readError ?? "generated output is unavailable")
    }
    return ok(createHash("sha256").update(text, "utf8").digest("hex"))
  }

  private async ensureOutputUnchanged(interview: ActiveInterview): Promise<Result<true, string>> {
    const [hash, hashError] = await this.outputHash()
    if (hashError !== null || hash === null) {
      return fail(hashError ?? "generated output is unavailable")
    }
    if (hash !== interview.outputHash) {
      return fail("generated output changed during the interview; rerun the interview")
    }
    return ok(true)
  }

  private async readSpec(): Promise<Result<GeneratedSpec, string>> {
    return this.readJson<GeneratedSpec>(
      join(this.baseDirectory, "spec", "generated", "spec.gen.json"),
    )
  }

  private async readJson<T>(path: string): Promise<Result<T, string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? `${path} is unavailable`)
    try {
      return ok(JSON.parse(text) as T)
    } catch {
      return fail(`${path} is invalid JSON`)
    }
  }

  private async require(
    reportId: string,
    phases: InterviewPhase[],
  ): Promise<Result<ActiveInterview, string>> {
    const active = this.active.get(reportId)
    let interview = active
    if (interview === undefined) {
      const hydrated = await this.hydrate(reportId)
      if (hydrated[1] !== null || hydrated[0] === null) {
        return fail(hydrated[1] ?? `unknown interview: ${reportId}`)
      }
      interview = hydrated[0]
    }
    if (!phases.includes(interview.phase)) {
      return fail(`interview is in phase ${interview.phase}; expected ${phases.join(" or ")}`)
    }
    return ok(interview)
  }
}
