import { createHash } from "node:crypto"
import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import {
  PacketPresenter,
  PayloadParser,
  SourceBrowser,
  SubjectAnalyzer,
  type SourceListView,
  type SourceReadView,
  type SourceSearchView,
  type SubjectAnalysis,
} from "../refinement"
import type { EquivalenceReport } from "../equivalence"
import type { GeneratedSpec } from "../spec"
import { InterviewConsistency } from "./consistency"
import { PacketViewStore } from "../refinement/packet-view"
import { InterviewReportWriter } from "./report-writer"
import { InterviewStore } from "./store"
import type {
  InterviewPacketManifest,
  InterviewPacketSectionView,
  InterviewRegistryEntry,
  InterviewReport,
  InterviewSourceReview,
  ValidationContextView,
  ValidationGateServiceOptions,
  ValidationStartView,
  ValidationView,
} from "./types"
import { InterviewValidation } from "./validation"

interface ValidationBatch {
  outputHash: string
  spec: GeneratedSpec
  source: SourceBrowser
  views: Map<string, string>
  sections: Map<string, Set<string>>
}

type BindingState = { current: true; viewHash: string } | { current: false; reason: string }

export class InterviewGateService {
  private readonly baseDirectory: string
  private readonly analyzer: SubjectAnalysis
  private readonly now: () => string
  private readonly store: InterviewStore
  private readonly validation = new InterviewValidation()
  private batch: ValidationBatch | null = null

  constructor(baseDirectory: string, options: ValidationGateServiceOptions = {}) {
    this.baseDirectory = baseDirectory
    this.analyzer = options.analyzer ?? new SubjectAnalyzer(baseDirectory)
    this.now = options.now ?? (() => new Date().toISOString())
    this.store = new InterviewStore(baseDirectory, this.now)
  }

  async start(): Promise<Result<ValidationStartView, string>> {
    const analyzed = await this.analyzer.analyze(this.baseDirectory)
    if (analyzed[1] !== null) return fail(analyzed[1])
    const [outputHash, hashError] = await this.outputHash()
    if (hashError !== null || outputHash === null) return fail(hashError ?? "output is unavailable")
    const [source, sourceError] = await SourceBrowser.create(this.baseDirectory)
    if (sourceError !== null || source === null) return fail(sourceError ?? "source is unavailable")
    const [spec, specError] = await this.readSpec()
    if (specError !== null || spec === null) {
      return fail(specError ?? "generated spec is unavailable")
    }
    this.batch = { outputHash, spec, source, views: new Map(), sections: new Map() }
    const [reports, reportsError] = await this.store.list()
    if (reportsError !== null || reports === null)
      return fail(reportsError ?? "reports are unavailable")
    const pending: InterviewRegistryEntry[] = []
    const stale: InterviewRegistryEntry[] = []
    for (const report of reports.filter(
      (entry) => entry.status !== "stale" && entry.packet_view_hash == null,
    )) {
      const updated = await this.store.updateStatus(
        report.report_id,
        "stale",
        "stale",
        "packet view was never recorded; rerun the interview",
      )
      if (updated[1] !== null || updated[0] === null) {
        return fail(updated[1] ?? "legacy report was not updated")
      }
      stale.push(updated[0])
    }
    for (const report of reports.filter(
      (entry) =>
        entry.packet_view_hash != null &&
        (entry.status === "interviewed" ||
          entry.status === "validated" ||
          entry.status === "rejected" ||
          entry.status === "stale"),
    )) {
      const bound = await this.bindingState(report, outputHash)
      if (bound[1] !== null || bound[0] === null) {
        return fail(bound[1] ?? "report bindings are unavailable")
      }
      if (!bound[0].current) {
        if (report.status !== "stale") {
          const updated = await this.store.updateStatus(
            report.report_id,
            "stale",
            "stale",
            bound[0].reason,
          )
          if (updated[1] !== null || updated[0] === null) {
            return fail(updated[1] ?? "stale report was not updated")
          }
          stale.push(updated[0])
        } else if (report.message !== bound[0].reason) {
          const updated = await this.store.updateStatus(
            report.report_id,
            "stale",
            "stale",
            bound[0].reason,
          )
          if (updated[1] !== null || updated[0] === null) {
            return fail(updated[1] ?? "stale report was not updated")
          }
        }
        continue
      }
      let active = report
      if (report.status === "stale") {
        const recovered = await this.store.updateStatus(report.report_id, "interviewed", null, null)
        if (recovered[1] !== null || recovered[0] === null) {
          return fail(recovered[1] ?? "stale report was not recovered")
        }
        active = recovered[0]
      }
      if (active.status !== "interviewed") continue
      const served = await this.packetView(active.report_id).served()
      if (served[1] !== null || served[0] === null) {
        return fail(served[1] ?? "validation packet receipt is unavailable")
      }
      this.batch.views.set(active.report_id, bound[0].viewHash)
      this.batch.sections.set(active.report_id, new Set(served[0]))
      pending.push(active)
    }
    return ok({ output_hash: outputHash, pending, stale })
  }

  async context(reportId: string): Promise<Result<ValidationContextView, string>> {
    const batch = this.batch
    if (batch === null) return fail("validation has not started")
    const report = await this.currentReport(reportId, batch)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report failed")
    const manifest = await this.storedManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet view is unavailable")
    }
    return ok({ report: report[0], manifest: manifest[0] })
  }

  async matrix(reportId: string): Promise<Result<EquivalenceReport, string>> {
    if (this.batch === null) return fail("validation has not started")
    const report = await this.currentReport(reportId, this.batch)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report failed")
    return this.reportMatrix(reportId)
  }

  async sourceReview(reportId: string): Promise<Result<InterviewSourceReview, string>> {
    if (this.batch === null) return fail("validation has not started")
    const report = await this.currentReport(reportId, this.batch)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report failed")
    return this.reportSourceReview(reportId)
  }

  async packetSection(
    reportId: string,
    ids: string[],
  ): Promise<Result<InterviewPacketSectionView[], string>> {
    const batch = this.batch
    if (batch === null) return fail("validation has not started")
    const report = await this.currentReport(reportId, batch)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report failed")
    const sections = await this.packetView(reportId).read(ids)
    if (sections[1] !== null || sections[0] === null) return sections
    const served = await this.packetView(reportId).markRead(ids)
    if (served[1] !== null || served[0] === null) {
      return fail(served[1] ?? "validation packet receipt is unavailable")
    }
    const read = batch.sections.get(reportId) ?? new Set<string>()
    for (const section of sections[0]) read.add(section.id)
    batch.sections.set(reportId, read)
    return sections
  }

  async record(reportId: string, payload: unknown): Promise<Result<ValidationView, string>> {
    const batch = this.batch
    if (batch === null) return fail("validation has not started")
    const report = await this.currentReport(reportId, batch)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report failed")
    const consistent = InterviewConsistency.verify(report[0].answers, batch.spec)
    if (consistent[1] !== null) return fail(consistent[1])
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "validation payload is invalid")
    }
    const matrix = await this.reportMatrix(reportId)
    if (matrix[1] !== null || matrix[0] === null) {
      return fail(matrix[1] ?? "equivalence matrix is unavailable")
    }
    const sourceReview = await this.reportSourceReview(reportId)
    if (sourceReview[1] !== null || sourceReview[0] === null) {
      return fail(sourceReview[1] ?? "source review is unavailable")
    }
    const gate = this.validation.validateGate(parsed[0], report[0], matrix[0], sourceReview[0])
    if (gate[1] !== null || gate[0] === null) return fail(gate[1] ?? "validation is invalid")
    const manifest = await this.storedManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet view is unavailable")
    }
    const packetView = report[0].packet_view
    if (packetView === undefined || manifest[0].hash !== packetView.hash) {
      return fail("stored packet view does not match the report")
    }
    const viewHash = batch.views.get(reportId)
    if (viewHash === undefined || manifest[0].hash !== viewHash) {
      return fail("stored packet view is stale for this validation batch")
    }
    const answerer = await this.answererView(reportId).served()
    if (answerer[1] !== null || answerer[0] === null) {
      return fail(answerer[1] ?? "answerer packet receipt is unavailable")
    }
    const answererRead = new Set(answerer[0])
    const answererMissing = manifest[0].sections
      .filter((section) => section.required && !answererRead.has(section.id))
      .map((section) => section.id)
    if (answererMissing.length > 0) {
      return fail(
        `answerer did not read every required packet section; missing: ${answererMissing.join(", ")}`,
      )
    }
    const cited = new Set([
      ...report[0].answers.flatMap((answer) => answer.evidence_sections ?? []),
      ...report[0].grades.flatMap((grade) => grade.evidence_sections ?? []),
    ])
    if (cited.size === 0) return fail("report cites no packet sections")
    const known = new Set(manifest[0].sections.map((section) => section.id))
    const unknown = [...cited].filter((id) => !known.has(id))
    if (unknown.length > 0) {
      return fail(`report cites unknown packet sections: ${unknown.join(", ")}`)
    }
    const read = batch.sections.get(reportId) ?? new Set<string>()
    const missing = [...cited].filter((id) => !read.has(id))
    if (missing.length > 0) {
      return fail(`validation requires every cited packet section; missing: ${missing.join(", ")}`)
    }
    const status = gate[0].verdict
    const written = await InterviewReportWriter.writeValidation(
      this.store.reportDirectory(reportId),
      report[0],
      gate[0],
      status,
    )
    if (written[1] !== null || written[0] === null) return fail(written[1] ?? "validation failed")
    const updated = await this.store.updateStatus(reportId, status, status, gate[0].summary)
    if (updated[1] !== null) return fail(updated[1])
    return ok({
      report_id: reportId,
      status,
      summary: gate[0].summary,
      path: written[0].path,
      gate: gate[0],
      actionable_suggestions: gate[0].suggestions
        .filter((suggestion) => suggestion.improve && suggestion.worth_implementing)
        .map((suggestion) => suggestion.suggestion_id),
    })
  }

  sourceList(query = ""): Result<SourceListView, string> {
    if (this.batch === null) return fail("validation has not started")
    return ok(this.batch.source.list(query))
  }

  sourceRead(
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    if (this.batch === null) return Promise.resolve(fail("validation has not started"))
    return this.batch.source.read(path, startLine, endLine)
  }

  sourceSearch(query: string): Promise<Result<SourceSearchView, string>> {
    if (this.batch === null) return Promise.resolve(fail("validation has not started"))
    return this.batch.source.search(query)
  }

  async report(reportId: string): Promise<Result<string, string>> {
    if (!InterviewStore.validReportId(reportId)) {
      return fail("interview report id is not valid")
    }
    const path = join(this.store.reportDirectory(reportId), "validation.md")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "validation is unavailable")
    return ok(text)
  }

  private async currentReport(
    reportId: string,
    batch: ValidationBatch,
  ): Promise<Result<InterviewReport, string>> {
    const [reports, reportsError] = await this.store.list()
    if (reportsError !== null || reports === null)
      return fail(reportsError ?? "reports unavailable")
    const entry = reports.find((report) => report.report_id === reportId)
    if (entry === undefined) return fail(`unknown interview report: ${reportId}`)
    if (entry.status !== "interviewed") {
      return fail(`report ${reportId} is already ${entry.status}`)
    }
    if (entry.output_hash !== batch.outputHash) {
      return fail(`report ${reportId} is stale for the current output`)
    }
    const viewHash = batch.views.get(reportId)
    if (viewHash === undefined || entry.packet_view_hash !== viewHash) {
      return fail(`report ${reportId} is stale for the current packet view`)
    }
    if (entry.matrix_hash == null) {
      return fail(`report ${reportId} has no frozen equivalence matrix`)
    }
    if (entry.source_review_hash == null) {
      return fail(`report ${reportId} has no frozen source review`)
    }
    const matrix = await this.reportMatrix(reportId)
    if (matrix[1] !== null || matrix[0] === null) {
      return fail(matrix[1] ?? "frozen equivalence matrix is unavailable")
    }
    if (this.hash(JSON.stringify(matrix[0])) !== entry.matrix_hash) {
      return fail(`report ${reportId} is stale for the current equivalence matrix`)
    }
    const sourceReview = await this.reportSourceReview(reportId)
    if (sourceReview[1] !== null || sourceReview[0] === null) {
      return fail(sourceReview[1] ?? "frozen source review is unavailable")
    }
    if (this.hash(JSON.stringify(sourceReview[0])) !== entry.source_review_hash) {
      return fail(`report ${reportId} is stale for the current source review`)
    }
    const stored = await this.store.readReport(reportId)
    if (stored[1] !== null || stored[0] === null) {
      return fail(stored[1] ?? "report is unavailable")
    }
    if (stored[0].equivalence.hash !== entry.matrix_hash) {
      return fail(`report ${reportId} matrix hash does not match its registry`)
    }
    if (stored[0].source_review.hash !== entry.source_review_hash) {
      return fail(`report ${reportId} source review hash does not match its registry`)
    }
    return ok(stored[0])
  }

  private packetView(reportId: string): PacketViewStore {
    return new PacketViewStore(
      join(this.store.reportDirectory(reportId), "packet", "presented"),
      "validation-served.json",
    )
  }

  private answererView(reportId: string): PacketViewStore {
    return new PacketViewStore(
      join(this.store.reportDirectory(reportId), "packet", "presented"),
      "served.json",
    )
  }

  private async storedManifest(reportId: string): Promise<Result<InterviewPacketManifest, string>> {
    return this.packetView(reportId).manifest()
  }

  private async bindingState(
    report: InterviewRegistryEntry,
    outputHash: string,
  ): Promise<Result<BindingState, string>> {
    if (report.output_hash !== outputHash) {
      return ok({ current: false, reason: "generated output changed since the interview" })
    }
    const current = await this.currentViewHash(report.report_id)
    if (current[1] !== null || current[0] === null) {
      return ok({ current: false, reason: "frozen packet view is unavailable" })
    }
    if (current[0] !== report.packet_view_hash) {
      return ok({
        current: false,
        reason: "generated packet view changed since the interview",
      })
    }
    const stored = await this.storedManifest(report.report_id)
    if (stored[1] !== null || stored[0] === null || stored[0].hash !== report.packet_view_hash) {
      return ok({ current: false, reason: "frozen packet view is unavailable" })
    }
    const matrix = await this.reportMatrix(report.report_id)
    if (
      report.matrix_hash == null ||
      matrix[1] !== null ||
      matrix[0] === null ||
      this.hash(JSON.stringify(matrix[0])) !== report.matrix_hash
    ) {
      return ok({
        current: false,
        reason: "frozen equivalence matrix is unavailable or changed",
      })
    }
    if (report.source_review_hash == null) {
      return ok({ current: false, reason: "frozen source review is unavailable" })
    }
    const sourceReview = await this.reportSourceReview(report.report_id)
    if (
      sourceReview[1] !== null ||
      sourceReview[0] === null ||
      this.hash(JSON.stringify(sourceReview[0])) !== report.source_review_hash
    ) {
      return ok({
        current: false,
        reason: "frozen source review is unavailable or changed",
      })
    }
    return ok({ current: true, viewHash: current[0] })
  }

  private async currentViewHash(reportId: string): Promise<Result<string, string>> {
    const report = await this.store.readReport(reportId)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report is unavailable")
    const presented = await PacketPresenter.presentInterview(
      report[0].packet,
      report[0].questions.map((question) => ({ id: question.id, prompt: question.prompt })),
    )
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet presentation failed")
    }
    return ok(PacketViewStore.build(presented[0]).manifest.hash)
  }

  private async reportSourceReview(
    reportId: string,
  ): Promise<Result<InterviewSourceReview, string>> {
    const path = join(this.store.reportDirectory(reportId), "source-review.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(readError ?? "source review is unavailable")
    }
    try {
      return ok(JSON.parse(text) as InterviewSourceReview)
    } catch {
      return fail("source review is invalid JSON")
    }
  }

  private async reportMatrix(reportId: string): Promise<Result<EquivalenceReport, string>> {
    const path = join(this.store.reportDirectory(reportId), "matrix.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(readError ?? "equivalence matrix is unavailable")
    }
    try {
      return ok(JSON.parse(text) as EquivalenceReport)
    } catch {
      return fail("equivalence matrix is invalid JSON")
    }
  }

  private hash(value: string): string {
    return createHash("sha256").update(value).digest("hex")
  }

  private async readSpec(): Promise<Result<GeneratedSpec, string>> {
    const path = join(this.baseDirectory, "spec", "generated", "spec.gen.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(readError ?? "generated spec is unavailable")
    }
    try {
      return ok(JSON.parse(text) as GeneratedSpec)
    } catch {
      return fail("generated spec is invalid JSON")
    }
  }

  private async outputHash(): Promise<Result<string, string>> {
    const path = join(this.baseDirectory, "spec", "generated", "spec.gen.json")
    const [content, readError] = await attemptAsync(() => Bun.file(path).arrayBuffer())
    if (readError !== null || content === null) return fail("generated spec is unavailable")
    return ok(createHash("sha256").update(new Uint8Array(content)).digest("hex"))
  }
}
