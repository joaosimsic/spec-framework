import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { InterviewReportWriter } from "./report-writer"
import type {
  InterviewRegistry,
  InterviewRegistryEntry,
  InterviewReport,
  InterviewState,
  InterviewStatus,
} from "./types"

const REPORT_ID = /^INTERVIEW-[A-Za-z0-9-]+$/

export class InterviewStore {
  private readonly root: string

  constructor(
    baseDirectory: string,
    private readonly now: () => string,
  ) {
    this.root = join(baseDirectory, ".spec", "interviews")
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
      matrix_hash: report.equivalence.hash,
      source_review_hash: report.source_review.hash,
      output_awareness: report.metrics.output_awareness,
      question_awareness: report.metrics.question_awareness,
      overall: report.metrics.overall,
      verdict: null,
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
    return ok(parsed as InterviewReport)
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
    const state = parsed as InterviewState
    if (state.version !== 1 || state.report_id !== reportId || state.packet === undefined) {
      return fail("interview state is invalid")
    }
    return ok(state)
  }

  async updateStatus(
    reportId: string,
    status: InterviewStatus,
    verdict: string | null,
    message: string | null,
  ): Promise<Result<InterviewRegistryEntry, string>> {
    if (!InterviewStore.validReportId(reportId)) {
      return fail("interview report id is not valid")
    }
    const [index, indexError] = await this.readIndex()
    if (indexError !== null || index === null) return fail(indexError ?? "registry is unavailable")
    const entry = index.reports.find((candidate) => candidate.report_id === reportId)
    if (entry === undefined) return fail(`unknown interview report: ${reportId}`)
    const updated: InterviewRegistryEntry = {
      ...entry,
      status,
      verdict,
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

  async list(): Promise<Result<InterviewRegistryEntry[], string>> {
    const [index, indexError] = await this.readIndex()
    if (indexError !== null || index === null) return fail(indexError ?? "registry is unavailable")
    return ok(
      [...index.reports].sort((left, right) => right.created_at.localeCompare(left.created_at)),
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
    const reports = index.reports.filter((candidate) => candidate.report_id !== entry.report_id)
    reports.push(entry)
    return this.writeIndex({ version: 1, reports })
  }

  private async readIndex(): Promise<Result<InterviewRegistry, string>> {
    const path = join(this.root, "index.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return ok({ version: 1, reports: [] })
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) {
      return fail(parseError ?? "interview registry is invalid")
    }
    return ok(parsed as InterviewRegistry)
  }

  private async writeIndex(index: InterviewRegistry): Promise<Result<true, string>> {
    const path = join(this.root, "index.json")
    return this.writeJson(path, index)
  }
}
