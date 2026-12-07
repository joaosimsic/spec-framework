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
import { InterviewPacketView } from "./packet-view"
import { InterviewReportWriter } from "./report-writer"
import { InterviewStore } from "./store"
import type {
  InterviewPacketManifest,
  InterviewPacketSectionView,
  InterviewRegistryEntry,
  InterviewReport,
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
          entry.status === "rejected"),
    )) {
      if (report.output_hash !== outputHash) {
        const updated = await this.store.updateStatus(
          report.report_id,
          "stale",
          "stale",
          "generated output changed since the interview",
        )
        if (updated[1] !== null || updated[0] === null) {
          return fail(updated[1] ?? "stale report was not updated")
        }
        stale.push(updated[0])
        continue
      }
      const current = await this.currentViewHash(report.report_id)
      if (current[1] !== null || current[0] === null) {
        const updated = await this.store.updateStatus(
          report.report_id,
          "stale",
          "stale",
          "frozen packet view is unavailable",
        )
        if (updated[1] !== null || updated[0] === null) {
          return fail(updated[1] ?? "stale report was not updated")
        }
        stale.push(updated[0])
        continue
      }
      if (current[0] !== report.packet_view_hash) {
        const updated = await this.store.updateStatus(
          report.report_id,
          "stale",
          "stale",
          "generated packet view changed since the interview",
        )
        if (updated[1] !== null || updated[0] === null) {
          return fail(updated[1] ?? "stale report was not updated")
        }
        stale.push(updated[0])
        continue
      }
      const stored = await this.storedManifest(report.report_id)
      if (stored[1] !== null || stored[0] === null || stored[0].hash !== report.packet_view_hash) {
        const updated = await this.store.updateStatus(
          report.report_id,
          "stale",
          "stale",
          "frozen packet view is unavailable",
        )
        if (updated[1] !== null || updated[0] === null) {
          return fail(updated[1] ?? "stale report was not updated")
        }
        stale.push(updated[0])
        continue
      }
      if (report.status === "interviewed") {
        this.batch.views.set(report.report_id, current[0])
        this.batch.sections.set(report.report_id, new Set())
        pending.push(report)
      }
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
    const gate = this.validation.validateGate(parsed[0], report[0])
    if (gate[1] !== null || gate[0] === null) return fail(gate[1] ?? "validation is invalid")
    const manifest = await this.storedManifest(reportId)
    if (manifest[1] !== null || manifest[0] === null) {
      return fail(manifest[1] ?? "packet view is unavailable")
    }
    const read = batch.sections.get(reportId) ?? new Set<string>()
    const missing = manifest[0].sections
      .filter((section) => section.required && !read.has(section.id))
      .map((section) => section.id)
    if (missing.length > 0) {
      return fail(`validation requires every packet section; missing: ${missing.join(", ")}`)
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
    return this.store.readReport(reportId)
  }

  private packetView(reportId: string): InterviewPacketView {
    return new InterviewPacketView(
      join(this.store.reportDirectory(reportId), "packet", "presented"),
    )
  }

  private async storedManifest(reportId: string): Promise<Result<InterviewPacketManifest, string>> {
    return this.packetView(reportId).manifest()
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
    return ok(InterviewPacketView.build(presented[0]).manifest.hash)
  }

  private async outputHash(): Promise<Result<string, string>> {
    const path = join(this.baseDirectory, "spec", "generated", "spec.gen.json")
    const [content, readError] = await attemptAsync(() => Bun.file(path).arrayBuffer())
    if (readError !== null || content === null) return fail("generated spec is unavailable")
    return ok(createHash("sha256").update(new Uint8Array(content)).digest("hex"))
  }
}
