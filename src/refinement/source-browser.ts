import { join, resolve, sep } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"
import type { SourceListView, SourceReadView, SourceSearchMatch, SourceSearchView } from "./types"

const SOURCE_PAGE_LINES = 400

export class SourceBrowser {
  private constructor(
    private readonly root: string,
    private readonly files: Set<string>,
    private readonly cache: Map<string, string>,
  ) {}

  static async create(
    subjectRoot: string,
    cache = new Map<string, string>(),
  ): Promise<Result<SourceBrowser, string>> {
    const path = join(subjectRoot, "spec", "generated", "spec.gen.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail("generated spec is unavailable")
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null || !this.isRecord(parsed)) {
      return fail(parseError ?? "generated spec is invalid")
    }
    const implementation = parsed["implementation"]
    if (!this.isRecord(implementation) || !Array.isArray(implementation["files"])) {
      return fail("generated spec has no implementation files")
    }
    const files = new Set(
      implementation["files"].filter((file) => this.isFile(file)).map((file) => file.path),
    )

    return ok(new SourceBrowser(resolve(subjectRoot), files, cache))
  }

  list(query = ""): SourceListView {
    const needle = query.trim().toLowerCase()
    const values = [...this.files]
      .filter((path) => needle === "" || path.toLowerCase().includes(needle))
      .sort()
    return { files: values.slice(0, 300), truncated: values.length > 300 }
  }

  async read(
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, string>> {
    const allowed = this.allowed(path)
    if (allowed[1] !== null || allowed[0] === null)
      return fail(allowed[1] ?? "source is unavailable")
    const [text, readError] = await this.text(allowed[0] ?? "")
    if (readError !== null || text === null) return fail(readError ?? "source is unavailable")
    const lines = text.replace(/\r?\n$/, "").split(/\r?\n/)
    if (startLine < 1 || startLine > lines.length) return fail("start line is outside the file")
    const requestedEnd = endLine ?? startLine + SOURCE_PAGE_LINES - 1
    if (requestedEnd < startLine) return fail("end line is before start line")
    const end = Math.min(requestedEnd, lines.length, startLine + SOURCE_PAGE_LINES - 1)
    const truncated = end < Math.min(requestedEnd, lines.length)

    return ok({
      path,
      start_line: startLine,
      end_line: end,
      line_count: lines.length,
      truncated,
      next_start_line: truncated ? end + 1 : null,
      text: lines
        .slice(startLine - 1, end)
        .map((line, index) => `${startLine + index}: ${line}`)
        .join("\n"),
    })
  }

  async search(query: string): Promise<Result<SourceSearchView, string>> {
    if (query.trim() === "") return fail("search query is empty")
    const rg = Bun.which("rg")
    if (rg === null) return this.scan(query)
    const [result, processError] = await ChildProcess.run(
      [
        rg,
        "-n",
        "--no-heading",
        "--color",
        "never",
        "--max-count",
        "5",
        "--fixed-strings",
        "--",
        query,
        ".",
      ],
      { cwd: this.root, timeoutMs: 30000 },
    )
    if (processError !== null || result === null) return fail(processError ?? "search failed")
    if (result.exitCode !== 0 && result.exitCode !== 1) return fail("search failed")
    const matches = result.stdout
      .split(/\r?\n/)
      .map((line) => this.match(line))
      .filter((match): match is SourceSearchMatch => match !== null)
      .filter((match) => this.files.has(match.path))
      .slice(0, 100)

    return ok({ matches, truncated: matches.length >= 100 })
  }

  private async scan(query: string): Promise<Result<SourceSearchView, string>> {
    const needle = query.toLowerCase()
    const matches: SourceSearchMatch[] = []
    for (const path of [...this.files].sort()) {
      if (matches.length >= 100) break
      const [text, readError] = await this.text(join(this.root, path))
      if (readError !== null || text === null) continue
      const lines = text.split(/\r?\n/)
      for (let index = 0; index < lines.length && matches.length < 100; index++) {
        const line = lines[index] ?? ""
        if (!line.toLowerCase().includes(needle)) continue
        matches.push({ path, line: index + 1, text: line.slice(0, 200) })
      }
    }

    return ok({ matches, truncated: matches.length >= 100 })
  }

  private match(line: string): SourceSearchMatch | null {
    const first = line.indexOf(":")
    if (first <= 0) return null
    const second = line.indexOf(":", first + 1)
    if (second <= first) return null
    const path = line.slice(0, first).replace(/^\.\//, "")
    const lineNumber = Number(line.slice(first + 1, second))
    if (!Number.isInteger(lineNumber) || lineNumber < 1) return null
    return { path, line: lineNumber, text: line.slice(second + 1).slice(0, 200) }
  }

  private async text(path: string): Promise<Result<string, string>> {
    const cached = this.cache.get(path)
    if (cached !== undefined) return ok(cached)
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "source is unavailable")
    this.cache.set(path, text)

    return ok(text)
  }

  private allowed(path: string): Result<string, string> {
    const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "")
    if (!this.files.has(normalized)) return fail(`source is outside the latest snapshot: ${path}`)
    const candidate = resolve(this.root, normalized)
    if (candidate !== this.root && !candidate.startsWith(`${this.root}${sep}`)) {
      return fail(`source path escapes the subject: ${path}`)
    }
    return ok(candidate)
  }

  private static isFile(value: unknown): value is { path: string } {
    return this.isRecord(value) && typeof value["path"] === "string"
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
