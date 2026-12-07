import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type {
  InterviewRegistry,
  InterviewRegistryEntry,
  InterviewReport,
  InterviewStatus,
} from "./types"

export class InterviewStore {
  private readonly root: string

  constructor(
    baseDirectory: string,
    private readonly now: () => string,
  ) {
    this.root = join(baseDirectory, ".spec", "interviews")
  }

  reportDirectory(reportId: string): string {
    return join(this.root, reportId)
  }

  reportPath(reportId: string): string {
    return join(this.reportDirectory(reportId), "report.json")
  }

  async createReport(report: InterviewReport): Promise<Result<true, string>> {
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
      output_awareness: report.metrics.output_awareness,
      question_awareness: report.metrics.question_awareness,
      overall: report.metrics.overall,
      verdict: null,
      message: null,
    }
    return this.upsert(entry)
  }

  async readReport(reportId: string): Promise<Result<InterviewReport, string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(this.reportPath(reportId)).text())
    if (readError !== null || text === null)
      return fail(`interview report is unavailable: ${reportId}`)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) {
      return fail(parseError ?? "interview report is invalid")
    }
    return ok(parsed as InterviewReport)
  }

  async updateStatus(
    reportId: string,
    status: InterviewStatus,
    verdict: string | null,
    message: string | null,
  ): Promise<Result<InterviewRegistryEntry, string>> {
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
      await this.writeJson(this.reportPath(reportId), { ...report[0], status })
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
