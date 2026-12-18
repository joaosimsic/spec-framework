import { createHash } from "node:crypto"
import { basename, join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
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
import { PacketViewStore } from "../refinement/packet-view"
import { QualityMetricsCalculator } from "./metrics"
import { InterviewReportWriter } from "./report-writer"
import { InterviewStore } from "./store"
import type {
  ActiveInterview,
  InterviewArtifactView,
  InterviewAssessmentContextView,
  InterviewPacketManifest,
  InterviewPacketSectionView,
  InterviewReport,
  InterviewReportView,
  InterviewServiceOptions,
  InterviewStatusView,
  SourceVerificationTarget,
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
      scope: "",
      outputHash: packet[0].specHash,
      packet: packet[0],
      sourceVerification: null,
      packetManifest: null,
      sectionsRead: [],
      source,
      phase: "tasks",
      tasks: [],
      responses: [],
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

  async recordTasks(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["tasks"])
    if (interview[1] !== null || interview[0] === null) return fail(interview[1] ?? "tasks failed")
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "tasks payload is invalid")
    }
    const validated = await this.validation.validateTasks(parsed[0], interview[0].source)
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "tasks are invalid")
    }
    const written = await this.store.writeJson(
      join(interview[0].directory, "tasks.json"),
      validated[0],
    )
    if (written[1] !== null) return fail(written[1])
    interview[0].tasks = validated[0].tasks
    interview[0].scope = validated[0].scope
    const presented = await this.presentPacket(interview[0])
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet presentation failed")
    }
    interview[0].packetManifest = presented[0]
    interview[0].phase = "responses"
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok(this.view(interview[0]))
  }

  async packetManifest(reportId: string): Promise<Result<InterviewPacketManifest, string>> {
    const interview = await this.require(reportId, ["responses", "assessment"])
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
    Result<{ manifest: InterviewPacketManifest; tasks: ActiveInterview["tasks"] }, string>
  > {
    const manifest = await this.packetManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet manifest is unavailable")
    }
    const interview = await this.require(reportId, ["responses"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "interview is unavailable")
    }
    return ok({ manifest: manifest[0], tasks: interview[0].tasks })
  }

  async packetSection(
    reportId: string,
    ids: string[],
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const interview = await this.require(reportId, ["responses"])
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

  async assessmentContext(
    reportId: string,
  ): Promise<Result<InterviewAssessmentContextView, string>> {
    const interview = await this.require(reportId, ["assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "assessment context failed")
    }
    const manifest = await this.packetManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet manifest is unavailable")
    }
    return ok({
      report_id: reportId,
      packet_view_hash: manifest[0].hash,
      manifest: manifest[0],
      tasks: interview[0].tasks,
      responses: interview[0].responses,
    })
  }

  async assessmentSection(
    reportId: string,
    ids: string[],
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const interview = await this.require(reportId, ["assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "assessment section failed")
    }
    const cited = new Set(interview[0].responses.flatMap((response) => response.evidence_sections))
    for (const id of ids) {
      if (!cited.has(id)) {
        return fail(`packet section was not cited by a response: ${id}`)
      }
    }
    return new PacketViewStore(this.presentedDirectory(interview[0])).read(ids)
  }

  async recordResponses(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["responses"])
    if (interview[1] !== null || interview[0] === null)
      return fail(interview[1] ?? "responses failed")
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "responses payload is invalid")
    }
    const validated = this.validation.validateResponses(parsed[0], interview[0].tasks)
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "responses are invalid")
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
      return fail(`responses require every packet section; missing: ${missing.join(", ")}`)
    }
    const known = new Set(receipts[0].manifest.sections.map((section) => section.id))
    for (const response of validated[0].responses) {
      const cited = response.evidence_sections
      if (cited.length === 0) {
        return fail(`response for ${response.task_id} cites no packet sections`)
      }
      for (const id of cited) {
        if (!known.has(id) || !receipts[0].served.includes(id)) {
          return fail(`response for ${response.task_id} cites an unread packet section: ${id}`)
        }
      }
      for (const claim of response.claims) {
        if (!cited.includes(claim.section_id)) {
          return fail(
            `response for ${response.task_id} claim ${claim.id} cites an uncited packet section: ${claim.section_id}`,
          )
        }
      }
    }
    const written = await this.store.writeJson(
      join(interview[0].directory, "responses.json"),
      validated[0],
    )
    if (written[1] !== null) return fail(written[1])
    interview[0].responses = validated[0].responses
    interview[0].phase = "assessment"
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok(this.view(interview[0]))
  }

  async sourceVerificationTargets(
    reportId: string,
  ): Promise<Result<SourceVerificationTarget[], string>> {
    const interview = await this.require(reportId, ["responses", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source verification is unavailable")
    }
    return ok(
      interview[0].responses.flatMap((response) =>
        response.claims.map((claim) => ({
          claim_id: claim.id,
          task_id: response.task_id,
          claim_text: claim.text,
          section_id: claim.section_id,
        })),
      ),
    )
  }

  async recordSourceVerification(
    reportId: string,
    payload: unknown,
  ): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["responses", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source verification is unavailable")
    }
    const unchanged = await this.ensureOutputUnchanged(interview[0])
    if (unchanged[1] !== null) return fail(unchanged[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "source verification payload is invalid")
    }
    const validated = await this.validation.validateSourceVerification(
      parsed[0],
      interview[0].responses,
      interview[0].source,
    )
    if (validated[1] !== null || validated[0] === null) {
      return fail(validated[1] ?? "source verification is invalid")
    }
    const written = await this.store.writeJson(
      this.sourceVerificationPath(interview[0]),
      validated[0],
    )
    if (written[1] !== null) return fail(written[1])
    interview[0].sourceVerification = validated[0]
    const persisted = await this.persist(interview[0])
    if (persisted[1] !== null) return fail(persisted[1])
    return ok(this.view(interview[0]))
  }

  async artifact(
    reportId: string,
    kind: "tasks" | "responses",
  ): Promise<Result<InterviewArtifactView, string>> {
    const interview = await this.require(reportId, ["tasks", "responses", "assessment", "reported"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "artifact is unavailable")
    }
    if (kind === "tasks") {
      return ok({ kind, text: JSON.stringify(interview[0].tasks, null, 2) })
    }
    if (interview[0].phase === "tasks" || interview[0].phase === "responses") {
      return fail("responses are not available yet")
    }
    return ok({ kind, text: JSON.stringify(interview[0].responses, null, 2) })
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
    const claimCount = interview[0].responses.reduce(
      (total, response) => total + response.claims.length,
      0,
    )
    if (interview[0].sourceVerification === null) {
      if (claimCount > 0) {
        return fail("source verification is required before assessment")
      }
      interview[0].sourceVerification = { version: 2, rows: [] }
      const written = await this.store.writeJson(
        this.sourceVerificationPath(interview[0]),
        interview[0].sourceVerification,
      )
      if (written[1] !== null) return fail(written[1])
    }
    const validated = await this.validation.validateAssessment(
      parsed[0],
      interview[0].tasks,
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
    const interview = await this.require(reportId, ["tasks", "responses", "assessment"])
    if (interview[1] !== null || interview[0] === null) return fail(interview[1] ?? "source failed")
    return ok(interview[0].source.list(query))
  }

  async sourceRead(
    reportId: string,
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    const interview = await this.require(reportId, ["tasks", "responses", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source failed")
    }
    return interview[0].source.read(path, startLine, endLine)
  }

  async sourceSearch(reportId: string, query: string): Promise<Result<SourceSearchView, string>> {
    const interview = await this.require(reportId, ["tasks", "responses", "assessment"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "source failed")
    }
    return interview[0].source.search(query)
  }

  async status(reportId: string): Promise<Result<InterviewStatusView, string>> {
    const interview = await this.require(reportId, ["tasks", "responses", "assessment", "reported"])
    if (interview[1] !== null || interview[0] === null) {
      return fail(interview[1] ?? "interview is unavailable")
    }
    return ok(this.view(interview[0]))
  }

  private buildReport(
    interview: ActiveInterview,
    assessment: {
      assessments: InterviewReport["assessments"]
      suggestions: InterviewReport["suggestions"]
    },
  ): InterviewReport {
    const sourceVerification = interview.sourceVerification ?? { version: 2 as const, rows: [] }
    const baseMetrics = QualityMetricsCalculator.compute({
      tasks: interview.tasks,
      responses: interview.responses,
      assessments: assessment.assessments,
      sourceVerification,
      suggestions: assessment.suggestions,
      reproducible: false,
    })
    const provisional: InterviewReport = {
      version: 2,
      report_id: interview.reportId,
      created_at: this.now(),
      subject_name: interview.subjectName,
      scope: interview.scope,
      output_hash: interview.outputHash,
      packet: {
        spec_hash: interview.packet.specHash,
        subject_name: interview.packet.subjectName,
        subject_commit: interview.packet.subjectCommit,
        tool_commit: interview.packet.toolCommit,
      },
      packet_view:
        interview.packetManifest === null
          ? undefined
          : {
              hash: interview.packetManifest.hash,
              manifest_path: join(
                ".spec",
                "interviews",
                interview.reportId,
                "packet",
                "presented",
                "manifest.json",
              ),
              total_bytes: interview.packetManifest.total_bytes,
              sections_read: interview.sectionsRead,
            },
      source_verification: {
        path: join(".spec", "interviews", interview.reportId, "source-verification.json"),
        hash: this.hashValue(JSON.stringify(sourceVerification)),
        rows: sourceVerification.rows.length,
        unsupported_claims: baseMetrics.unsupported_claims,
      },
      status: "evaluated",
      tasks: interview.tasks,
      responses: interview.responses,
      assessments: assessment.assessments,
      suggestions: assessment.suggestions,
      metrics: baseMetrics,
    }
    const roundTripped = JSON.parse(JSON.stringify(provisional)) as InterviewReport
    const reproducible =
      InterviewReportWriter.markdown(provisional) === InterviewReportWriter.markdown(roundTripped)
    return { ...provisional, metrics: { ...baseMetrics, report_reproducible: reproducible } }
  }

  private view(interview: ActiveInterview): InterviewStatusView {
    const rows = interview.sourceVerification?.rows ?? []
    return {
      report_id: interview.reportId,
      phase: interview.phase,
      output_hash: interview.outputHash,
      subject_name: interview.subjectName,
      scope: interview.scope,
      tasks: interview.tasks.length,
      responses: interview.responses.length,
      assessments: interview.report?.assessments.length ?? 0,
      suggestions: interview.report?.suggestions.length ?? 0,
      packet_view_hash: interview.packetManifest?.hash ?? null,
      source_verification_rows: rows.length,
      source_verification_required: interview.responses.reduce(
        (total, response) => total + response.claims.length,
        0,
      ),
      unsupported_claims: rows.filter(
        (row) => row.verdict === "unsupported" || row.verdict === "contradicted",
      ).length,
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
    const presented = await PacketPresenter.presentEvaluation(
      interview.packet,
      interview.tasks.map((task) => ({ id: task.id, prompt: task.prompt })),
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
      version: 2,
      report_id: interview.reportId,
      subject_name: interview.subjectName,
      scope: interview.scope,
      output_hash: interview.outputHash,
      packet: interview.packet,
      source_verification: interview.sourceVerification,
      phase: interview.phase,
      tasks: interview.tasks,
      responses: interview.responses,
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
    if (state[0].phase !== "tasks") {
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
      scope: state[0].scope ?? "",
      outputHash: state[0].output_hash,
      packet: state[0].packet,
      sourceVerification: state[0].source_verification ?? null,
      packetManifest: manifest,
      sectionsRead: served,
      source,
      phase: state[0].phase,
      tasks: state[0].tasks,
      responses: state[0].responses,
      report,
      reportPath: state[0].report_path,
    }
    this.active.set(reportId, interview)
    return ok(interview)
  }

  private sourceVerificationPath(interview: ActiveInterview): string {
    return join(interview.directory, "source-verification.json")
  }

  private hashValue(value: string): string {
    return createHash("sha256").update(value).digest("hex")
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

  private async require(
    reportId: string,
    phases: ActiveInterview["phase"][],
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
