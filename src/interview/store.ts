import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { LegacyEvidenceScanner } from "./legacy"
import { InterviewReportWriter } from "./report-writer"
import type {
  InterviewRegistry,
  InterviewRegistryEntry,
  InterviewReport,
  InterviewState,
  InterviewStatus,
  LegacyEvidence,
} from "./types"

const REPORT_ID = /^INTERVIEW-[A-Za-z0-9-]+$/

export class InterviewStore {
  private readonly root: string
  private readonly legacyScanner: LegacyEvidenceScanner

  constructor(
    baseDirectory: string,
    private readonly now: () => string,
  ) {
    this.root = join(baseDirectory, ".spec", "interviews")
    this.legacyScanner = new LegacyEvidenceScanner(baseDirectory)
  }

  static validReportId(reportId: string): boolean {
    return REPORT_ID.test(reportId)
  }

  reportDirectory(reportId: string): string {
    return join(this.root, reportId)
  }

  reportPath(reportId: string): string {
    return join(this.reportDirectory(reportId), "report.json")
  }

  statePath(reportId: string): string {
    return join(this.reportDirectory(reportId), "state.json")
  }

  async createReport(report: InterviewReport): Promise<Result<true, string>> {
    if (!InterviewStore.validReportId(report.report_id)) {
      return fail("interview report id is not valid")
    }
    const directory = this.reportDirectory(report.report_id)
    await mkdir(directory, { recursive: true })
    const written = await this.writeJson(this.reportPath(report.report_id), report)
    if (written[1] !== null) return fail(written[1])
    const entry: InterviewRegistryEntry = {
      report_id: report.report_id,
      status: report.status,
      created_at: report.created_at,
      updated_at: this.now(),
      subject_name: report.subject_name,
      output_hash: report.output_hash,
      packet_view_hash: report.packet_view?.hash ?? null,
      source_verification_hash: report.source_verification.hash,
      fair_tasks: report.metrics.fair_tasks,
      completed_fair_tasks: report.metrics.completed_fair_tasks,
      source_dependent_fair_answers: report.metrics.source_dependent_fair_answers,
      unsupported_claims: report.metrics.unsupported_claims,
      quality_gate: null,
      message: null,
    }
    return this.upsert(entry)
  }

  async readReport(reportId: string): Promise<Result<InterviewReport, string>> {
    if (!InterviewStore.validReportId(reportId)) {
      return fail("interview report id is not valid")
    }
    const [text, readError] = await attemptAsync(() => Bun.file(this.reportPath(reportId)).text())
    if (readError !== null || text === null)
      return fail(`interview report is unavailable: ${reportId}`)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) {
      return fail(parseError ?? "interview report is invalid")
    }
    if (this.legacyScanner.isLegacyReportValue(parsed)) {
      return fail(
        `interview report ${reportId} is legacy old-goal evidence; it does not count toward the output-quality gate`,
      )
    }
    const report = parsed as InterviewReport
    if (report.version !== 2 || report.report_id !== reportId) {
      return fail("interview report is not a version 2 quality report")
    }
    return ok(report)
  }

  async writeState(state: InterviewState): Promise<Result<true, string>> {
    if (!InterviewStore.validReportId(state.report_id)) {
      return fail("interview report id is not valid")
    }
    return this.writeJson(this.statePath(state.report_id), state)
  }

  async readState(reportId: string): Promise<Result<InterviewState, string>> {
    if (!InterviewStore.validReportId(reportId)) {
      return fail("interview report id is not valid")
    }
    const [text, readError] = await attemptAsync(() => Bun.file(this.statePath(reportId)).text())
    if (readError !== null || text === null) {
      return fail(`interview state is unavailable: ${reportId}`)
    }
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) {
      return fail(parseError ?? "interview state is invalid")
    }
    if (this.legacyScanner.isLegacyStateValue(parsed)) {
      return fail(
        `interview state ${reportId} is legacy old-goal evidence; it does not count toward the output-quality gate`,
      )
    }
    const state = parsed as InterviewState
    if (state.version !== 2 || state.report_id !== reportId || state.packet === undefined) {
      return fail("interview state is invalid")
    }
    return ok(state)
  }

  async updateStatus(
    reportId: string,
    status: InterviewStatus,
    qualityGate: string | null,
    message: string | null,
  ): Promise<Result<InterviewRegistryEntry, string>> {
    if (!InterviewStore.validReportId(reportId)) {
      return fail("interview report id is not valid")
    }
    const [index, indexError] = await this.readIndex()
    if (indexError !== null || index === null) return fail(indexError ?? "registry is unavailable")
    const entry = index.reports.find((candidate) => candidate.report_id === reportId)
    if (entry === undefined) {
      const [isLegacy, legacyError] = await this.hasLegacyEvidence(reportId)
      if (legacyError !== null || isLegacy === null) {
        return fail(legacyError ?? "registry is unavailable")
      }
      if (isLegacy) {
        return fail(
          `interview report ${reportId} is legacy old-goal evidence; it does not count toward the output-quality gate`,
        )
      }
      return fail(`unknown interview report: ${reportId}`)
    }
    const updated: InterviewRegistryEntry = {
      ...entry,
      status,
      quality_gate: qualityGate,
      message,
      updated_at: this.now(),
    }
    const written = await this.upsert(updated)
    if (written[1] !== null) return fail(written[1])
    const report = await this.readReport(reportId)
    if (report[1] === null && report[0] !== null) {
      const next = { ...report[0], status }
      const rendered = await InterviewReportWriter.write(this.reportDirectory(reportId), next)
      if (rendered[1] !== null) return fail(rendered[1])
    }
    return ok(updated)
  }

  async legacyEvidence(): Promise<Result<LegacyEvidence[], string>> {
    return this.legacyScanner.scan()
  }

  async hasLegacyEvidence(identifier: string): Promise<Result<boolean, string>> {
    const [evidence, evidenceError] = await this.legacyScanner.scan()
    if (evidenceError !== null || evidence === null) {
      return fail(evidenceError ?? "legacy evidence is unavailable")
    }
    return ok(evidence.some((entry) => entry.identifier === identifier))
  }

  async list(): Promise<Result<InterviewRegistryEntry[], string>> {
    const [index, indexError] = await this.readIndex()
    if (indexError !== null || index === null) return fail(indexError ?? "registry is unavailable")
    const [legacy, legacyError] = await this.legacyScanner.scan()
    if (legacyError !== null || legacy === null) {
      return fail(legacyError ?? "legacy evidence is unavailable")
    }
    const legacyIdentifiers = new Set(
      legacy
        .filter((entry) => entry.kind === "interview-report" || entry.kind === "interview-state")
        .map((entry) => entry.identifier),
    )
    return ok(
      index.reports
        .filter((entry) => !legacyIdentifiers.has(entry.report_id))
        .sort((left, right) => right.created_at.localeCompare(left.created_at)),
    )
  }

  async writeJson(path: string, value: unknown): Promise<Result<true, string>> {
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(value, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "write failed")
    return ok(true)
  }

  private async upsert(entry: InterviewRegistryEntry): Promise<Result<true, string>> {
    const [index, indexError] = await this.readIndex()
    if (indexError !== null || index === null) return fail(indexError ?? "registry is unavailable")
    const preserved = await this.preserveLegacyRegistry()
    if (preserved[1] !== null) return fail(preserved[1])
    const reports = index.reports.filter((candidate) => candidate.report_id !== entry.report_id)
    reports.push(entry)
    return this.writeIndex({ version: 2, reports })
  }

  private async preserveLegacyRegistry(): Promise<Result<true, string>> {
    const indexPath = join(this.root, "index.json")
    const preservedPath = join(this.root, "index.legacy.json")
    const [preservedText, preservedReadError] = await attemptAsync(() =>
      Bun.file(preservedPath).text(),
    )
    if (preservedReadError === null && preservedText !== null) return ok(true)
    const [text, textError] = await attemptAsync(() => Bun.file(indexPath).text())
    if (textError !== null || text === null) return ok(true)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return ok(true)
    if (!this.legacyScanner.isLegacyRegistryValue(parsed)) return ok(true)
    const [written, writeError] = await attemptAsync(() => Bun.write(preservedPath, text))
    if (writeError !== null || written === 0) {
      return fail(writeError ?? "legacy interview registry could not be preserved")
    }
    return ok(true)
  }

  private async readIndex(): Promise<Result<InterviewRegistry, string>> {
    const path = join(this.root, "index.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return ok({ version: 2, reports: [] })
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) {
      return fail(parseError ?? "interview registry is invalid")
    }
    const registry = parsed as InterviewRegistry
    if (registry.version !== 2 || !Array.isArray(registry.reports)) {
      return ok({ version: 2, reports: [] })
    }
    return ok(registry)
  }

  private async writeIndex(index: InterviewRegistry): Promise<Result<true, string>> {
    const path = join(this.root, "index.json")
    return this.writeJson(path, index)
  }
}
