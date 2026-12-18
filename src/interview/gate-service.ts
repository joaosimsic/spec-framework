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
import { PacketViewStore } from "../refinement/packet-view"
import type { BlindPacket } from "../refinement"
import { QualityMetricsCalculator } from "./metrics"
import { InterviewReportWriter } from "./report-writer"
import { InterviewStore } from "./store"
import type {
  InterviewPacketManifest,
  InterviewPacketSectionView,
  InterviewRegistryEntry,
  InterviewReport,
  InterviewSourceVerification,
  QualityGate,
  ValidationContextView,
  ValidationGateServiceOptions,
  ValidationStartView,
  ValidationView,
} from "./types"
import { InterviewValidation } from "./validation"

interface ValidationBatch {
  outputHash: string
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
    this.batch = { outputHash, source, views: new Map(), sections: new Map() }
    const [reports, reportsError] = await this.store.list()
    if (reportsError !== null || reports === null)
      return fail(reportsError ?? "reports are unavailable")
    const [legacy, legacyError] = await this.store.legacyEvidence()
    if (legacyError !== null || legacy === null)
      return fail(legacyError ?? "legacy evidence is unavailable")
    const pending: InterviewRegistryEntry[] = []
    const stale: InterviewRegistryEntry[] = []
    for (const report of reports.filter(
      (entry) => entry.status !== "stale" && entry.packet_view_hash == null,
    )) {
      const updated = await this.store.updateStatus(
        report.report_id,
        "stale",
        "stale",
        "packet view was never recorded; rerun the evaluation",
      )
      if (updated[1] !== null || updated[0] === null) {
        return fail(updated[1] ?? "legacy report was not updated")
      }
      stale.push(updated[0])
    }
    for (const report of reports.filter(
      (entry) =>
        entry.packet_view_hash != null &&
        (entry.status === "evaluated" ||
          entry.status === "satisfied" ||
          entry.status === "not-satisfied" ||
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
        const recovered = await this.store.updateStatus(report.report_id, "evaluated", null, null)
        if (recovered[1] !== null || recovered[0] === null) {
          return fail(recovered[1] ?? "stale report was not recovered")
        }
        active = recovered[0]
      }
      if (active.status !== "evaluated") continue
      const served = await this.packetView(active.report_id).served()
      if (served[1] !== null || served[0] === null) {
        return fail(served[1] ?? "validation packet receipt is unavailable")
      }
      this.batch.views.set(active.report_id, bound[0].viewHash)
      this.batch.sections.set(active.report_id, new Set(served[0]))
      pending.push(active)
    }
    return ok({ output_hash: outputHash, pending, stale, legacy })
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

  async sourceVerification(reportId: string): Promise<Result<InterviewSourceVerification, string>> {
    if (this.batch === null) return fail("validation has not started")
    const report = await this.currentReport(reportId, this.batch)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report failed")
    return this.reportSourceVerification(reportId)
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
    const parsed = PayloadParser.parse(payload)
    if (parsed[1] !== null || parsed[0] === null) {
      return fail(parsed[1] ?? "validation payload is invalid")
    }
    const sourceVerification = await this.reportSourceVerification(reportId)
    if (sourceVerification[1] !== null || sourceVerification[0] === null) {
      return fail(sourceVerification[1] ?? "source verification is unavailable")
    }
    const gatePayload = this.validation.validateGate(parsed[0], report[0], sourceVerification[0])
    if (gatePayload[1] !== null || gatePayload[0] === null) {
      return fail(gatePayload[1] ?? "validation is invalid")
    }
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
    const recomputed = await this.recomputedMetrics(report[0], sourceVerification[0])
    if (recomputed[1] !== null || recomputed[0] === null) {
      return fail(recomputed[1] ?? "report metrics are unavailable")
    }
    const reproducible = await this.reportReproduces(reportId, report[0])
    if (reproducible[1] !== null || reproducible[0] === null) {
      return fail(reproducible[1] ?? "report reproduction failed")
    }
    if (!reproducible[0]) {
      return fail("stored report does not reproduce deterministically")
    }
    const reviewer = await this.reviewerView(reportId).served()
    if (reviewer[1] !== null || reviewer[0] === null) {
      return fail(reviewer[1] ?? "reviewer packet receipt is unavailable")
    }
    const reviewerRead = new Set(reviewer[0])
    const reviewerMissing = manifest[0].sections
      .filter((section) => section.required && !reviewerRead.has(section.id))
      .map((section) => section.id)
    if (reviewerMissing.length > 0) {
      return fail(
        `reviewer did not read every required packet section; missing: ${reviewerMissing.join(", ")}`,
      )
    }
    const cited = new Set([
      ...report[0].responses.flatMap((response) => response.evidence_sections),
      ...report[0].assessments.flatMap((assessment) => assessment.evidence_sections),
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
    const failures = this.gateFailures(report[0], gatePayload[0].suggestion_reviews)
    const outcome = failures.length === 0 ? "satisfied" : "not-satisfied"
    const gate: QualityGate = {
      version: 2,
      outcome,
      packet_view_hash: gatePayload[0].packet_view_hash,
      source_verification_hash: report[0].source_verification.hash,
      summary: gatePayload[0].summary,
      reasons: gatePayload[0].reasons,
      failures,
      suggestion_reviews: gatePayload[0].suggestion_reviews,
    }
    const written = await InterviewReportWriter.writeValidation(
      this.store.reportDirectory(reportId),
      report[0],
      gate,
      outcome,
    )
    if (written[1] !== null || written[0] === null) return fail(written[1] ?? "validation failed")
    const updated = await this.store.updateStatus(reportId, outcome, outcome, gate.summary)
    if (updated[1] !== null) return fail(updated[1])
    return ok({
      report_id: reportId,
      status: outcome,
      summary: gate.summary,
      path: written[0].path,
      gate,
      actionable_suggestions: gate.suggestion_reviews
        .filter((review) => review.actionable)
        .map((review) => review.suggestion_id),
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
    const [isLegacy, legacyError] = await this.store.hasLegacyEvidence(reportId)
    if (legacyError !== null || isLegacy === null) {
      return fail(legacyError ?? "legacy evidence is unavailable")
    }
    if (isLegacy) {
      return fail(
        `interview report ${reportId} is legacy old-goal evidence; it does not count toward the output-quality gate`,
      )
    }
    const path = join(this.store.reportDirectory(reportId), "validation.md")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "validation is unavailable")
    return ok(text)
  }

  private gateFailures(
    report: InterviewReport,
    suggestionReviews: QualityGate["suggestion_reviews"],
  ): string[] {
    const failures = QualityMetricsCalculator.gateFailures(report.metrics, {
      tasks: report.tasks,
      responses: report.responses,
      assessments: report.assessments,
      sourceVerification: { version: 2, rows: [] },
      suggestions: report.suggestions,
      reproducible: report.metrics.report_reproducible,
    })
    for (const review of suggestionReviews) {
      if (!review.actionable) failures.push(`suggestion is not actionable: ${review.suggestion_id}`)
    }
    return failures
  }

  private async recomputedMetrics(
    report: InterviewReport,
    sourceVerification: InterviewSourceVerification,
  ): Promise<Result<true, string>> {
    const recomputed = QualityMetricsCalculator.compute({
      tasks: report.tasks,
      responses: report.responses,
      assessments: report.assessments,
      sourceVerification,
      suggestions: report.suggestions,
      reproducible: false,
    })
    const stored = { ...report.metrics, report_reproducible: false }
    if (JSON.stringify(recomputed) !== JSON.stringify(stored)) {
      return fail("report metrics do not match recomputation from the stored evidence")
    }
    return ok(true)
  }

  private async reportReproduces(
    reportId: string,
    report: InterviewReport,
  ): Promise<Result<boolean, string>> {
    const directory = this.store.reportDirectory(reportId)
    const [markdownText, markdownError] = await attemptAsync(() =>
      Bun.file(join(directory, "report.md")).text(),
    )
    if (markdownError !== null || markdownText === null)
      return fail("report markdown is unavailable")
    const [jsonText, jsonError] = await attemptAsync(() =>
      Bun.file(join(directory, "report.json")).text(),
    )
    if (jsonError !== null || jsonText === null) return fail("report JSON is unavailable")
    const rendered = InterviewReportWriter.markdown(report)
    const roundTripped = JSON.parse(jsonText) as InterviewReport
    const matches =
      rendered.trimEnd() === markdownText.trimEnd() &&
      InterviewReportWriter.markdown(roundTripped) === rendered &&
      JSON.stringify(roundTripped, null, 2) === jsonText.trimEnd()
    return ok(matches)
  }

  private async currentReport(
    reportId: string,
    batch: ValidationBatch,
  ): Promise<Result<InterviewReport, string>> {
    const [reports, reportsError] = await this.store.list()
    if (reportsError !== null || reports === null)
      return fail(reportsError ?? "reports unavailable")
    const entry = reports.find((report) => report.report_id === reportId)
    if (entry === undefined) {
      const [isLegacy, legacyError] = await this.store.hasLegacyEvidence(reportId)
      if (legacyError !== null || isLegacy === null) {
        return fail(legacyError ?? "legacy evidence is unavailable")
      }
      if (isLegacy) {
        return fail(
          `interview report ${reportId} is legacy old-goal evidence; it does not count toward the output-quality gate`,
        )
      }
      return fail(`unknown interview report: ${reportId}`)
    }
    if (entry.status !== "evaluated") {
      return fail(`report ${reportId} is already ${entry.status}`)
    }
    if (entry.output_hash !== batch.outputHash) {
      return fail(`report ${reportId} is stale for the current output`)
    }
    const viewHash = batch.views.get(reportId)
    if (viewHash === undefined || entry.packet_view_hash !== viewHash) {
      return fail(`report ${reportId} is stale for the current packet view`)
    }
    if (entry.source_verification_hash == null) {
      return fail(`report ${reportId} has no frozen source verification`)
    }
    const sourceVerification = await this.reportSourceVerification(reportId)
    if (sourceVerification[1] !== null || sourceVerification[0] === null) {
      return fail(sourceVerification[1] ?? "frozen source verification is unavailable")
    }
    if (this.hash(JSON.stringify(sourceVerification[0])) !== entry.source_verification_hash) {
      return fail(`report ${reportId} is stale for the current source verification`)
    }
    const stored = await this.store.readReport(reportId)
    if (stored[1] !== null || stored[0] === null) {
      return fail(stored[1] ?? "report is unavailable")
    }
    if (stored[0].source_verification.hash !== entry.source_verification_hash) {
      return fail(`report ${reportId} source verification hash does not match its registry`)
    }
    return ok(stored[0])
  }

  private packetView(reportId: string): PacketViewStore {
    return new PacketViewStore(
      join(this.store.reportDirectory(reportId), "packet", "presented"),
      "validation-served.json",
    )
  }

  private reviewerView(reportId: string): PacketViewStore {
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
      return ok({ current: false, reason: "generated output changed since the evaluation" })
    }
    const current = await this.currentViewHash(report.report_id)
    if (current[1] !== null || current[0] === null) {
      return ok({ current: false, reason: "frozen packet view is unavailable" })
    }
    if (current[0] !== report.packet_view_hash) {
      return ok({
        current: false,
        reason: "generated packet view changed since the evaluation",
      })
    }
    const stored = await this.storedManifest(report.report_id)
    if (stored[1] !== null || stored[0] === null || stored[0].hash !== report.packet_view_hash) {
      return ok({ current: false, reason: "frozen packet view is unavailable" })
    }
    if (report.source_verification_hash == null) {
      return ok({ current: false, reason: "frozen source verification is unavailable" })
    }
    const sourceVerification = await this.reportSourceVerification(report.report_id)
    if (
      sourceVerification[1] !== null ||
      sourceVerification[0] === null ||
      this.hash(JSON.stringify(sourceVerification[0])) !== report.source_verification_hash
    ) {
      return ok({
        current: false,
        reason: "frozen source verification is unavailable or changed",
      })
    }
    return ok({ current: true, viewHash: current[0] })
  }

  private async currentViewHash(reportId: string): Promise<Result<string, string>> {
    const report = await this.store.readReport(reportId)
    if (report[1] !== null || report[0] === null) return fail(report[1] ?? "report is unavailable")
    const directory = join(this.store.reportDirectory(reportId), "packet")
    const packet: BlindPacket = {
      directory,
      manifestPath: join(directory, "packet.json"),
      files: [],
      subjectName: report[0].packet.subject_name,
      subjectCommit: report[0].packet.subject_commit,
      toolCommit: report[0].packet.tool_commit,
      specHash: report[0].packet.spec_hash,
    }
    const presented = await PacketPresenter.presentEvaluation(
      packet,
      report[0].tasks.map((task) => ({ id: task.id, prompt: task.prompt })),
    )
    if (presented[1] !== null || presented[0] === null) {
      return fail(presented[1] ?? "packet presentation failed")
    }
    return ok(PacketViewStore.build(presented[0]).manifest.hash)
  }

  private async reportSourceVerification(
    reportId: string,
  ): Promise<Result<InterviewSourceVerification, string>> {
    const path = join(this.store.reportDirectory(reportId), "source-verification.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(readError ?? "source verification is unavailable")
    }
    try {
      return ok(JSON.parse(text) as InterviewSourceVerification)
    } catch {
      return fail("source verification is invalid JSON")
    }
  }

  private hash(value: string): string {
    return createHash("sha256").update(value).digest("hex")
  }

  private async outputHash(): Promise<Result<string, string>> {
    const path = join(this.baseDirectory, "spec", "generated", "spec.gen.json")
    const [content, readError] = await attemptAsync(() => Bun.file(path).arrayBuffer())
    if (readError !== null || content === null) return fail("generated spec is unavailable")
    return ok(createHash("sha256").update(new Uint8Array(content)).digest("hex"))
  }
}
