import { realpath, stat } from "node:fs/promises"
import { isAbsolute, join, relative, sep } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { AnalysisRuntime } from "./analysis-runtime"

const MAX_SOURCE_BYTES = 2 * 1024 * 1024
const SOURCE_PAGE_LINES = 400

export interface WorkbenchSourceFile {
  path: string
  language: string
  line_count: number
  text: string
  snapshot_id: string
  start_line: number
  end_line: number
  truncated: boolean
  next_start_line: number | null
}

interface SourceRange {
  start: number
  end: number
}

export class WorkbenchSourceReader {
  constructor(private readonly runtime: AnalysisRuntime) {}

  async read(
    projectId: string,
    requestedPath: string,
    range?: SourceRange,
  ): Promise<Result<WorkbenchSourceFile, string>> {
    if (requestedPath === "" || requestedPath.includes("\u0000") || isAbsolute(requestedPath)) {
      return fail("source path is not valid")
    }
    const project = this.runtime.projectRecords.find(projectId)
    if (project === null) return fail("project not found")
    const snapshot = this.runtime.snapshots.latest(project.id)
    if (snapshot === null) return fail("analysis is not available")
    const artifact = this.runtime.artifacts
      .list(snapshot.id)
      .find((candidate) => candidate.path === requestedPath)
    if (artifact === undefined) return fail("source file is not part of the latest snapshot")

    const [root, rootError] = await attemptAsync(() => realpath(project.repositoryPath))
    if (rootError !== null || root === null) return fail("repository is unavailable")
    const [canonical, canonicalError] = await attemptAsync(() =>
      realpath(join(root, artifact.path)),
    )
    if (canonicalError !== null || canonical === null) {
      return fail("source file is unavailable")
    }
    if (!this.contained(root, canonical)) return fail("source path is outside the repository")

    const [metadata, metadataError] = await attemptAsync(() => stat(canonical))
    if (metadataError !== null || metadata === null || !metadata.isFile()) {
      return fail("source path is not a file")
    }
    if (metadata.size > MAX_SOURCE_BYTES) return fail("source file is too large")

    const [text, readError] = await attemptAsync(() => Bun.file(canonical).text())
    if (readError !== null || text === null) return fail("source file is unreadable")
    const lines = text.replace(/\r?\n$/, "").split(/\r?\n/)
    if (range !== undefined && !this.validRange(range, lines.length)) {
      return fail("source range is not valid")
    }
    const start = range?.start ?? 1
    const requestedEnd = range?.end ?? lines.length
    const end =
      range === undefined
        ? lines.length
        : Math.min(requestedEnd, lines.length, start + SOURCE_PAGE_LINES - 1)
    const truncated = end < requestedEnd
    const snippet = range === undefined ? text : lines.slice(start - 1, end).join("\n")

    return ok({
      path: artifact.path,
      language: artifact.language,
      line_count: lines.length,
      text: snippet,
      snapshot_id: snapshot.id,
      start_line: start,
      end_line: end,
      truncated,
      next_start_line: truncated ? end + 1 : null,
    })
  }

  private validRange(range: SourceRange, lineCount: number): boolean {
    if (!Number.isInteger(range.start) || !Number.isInteger(range.end)) return false
    if (range.start < 1 || range.end < range.start) return false

    return range.end <= lineCount
  }

  private contained(root: string, path: string): boolean {
    const difference = relative(root, path)
    if (difference === "") return true
    if (isAbsolute(difference)) return false

    return difference !== ".." && !difference.startsWith(`..${sep}`)
  }
}
