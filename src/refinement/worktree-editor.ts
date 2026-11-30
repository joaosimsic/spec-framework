import { mkdir } from "node:fs/promises"
import { dirname, resolve, sep } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"
import { isRefinementPath } from "./scope"
import type { ToolWorkspace, WorktreeCommandView, WorktreeReadView } from "./types"

const ALLOWED_SCRIPTS = new Set(["typecheck", "lint", "format", "format:check", "test"])

const READ_ONLY_GIT = new Set(["diff", "status", "log", "show"])

const UNSAFE_GIT_FLAGS = [
  "--output",
  "--ext-diff",
  "--textconv",
  "--exec-path",
  "--upload-pack",
  "--receive-pack",
]

const UNSAFE_RG_FLAGS = ["--pre", "--pre-glob", "--hostname-bin"]

export class WorktreeEditor {
  private constructor(
    private readonly workspace: ToolWorkspace,
    private readonly baseTests: Set<string>,
  ) {}

  static async create(workspace: ToolWorkspace): Promise<Result<WorktreeEditor, string>> {
    const [result, processError] = await ChildProcess.run(
      ["git", "ls-tree", "-r", "--name-only", workspace.baseCommit, "--", "tests"],
      { cwd: workspace.path, timeoutMs: 30000 },
    )
    if (processError !== null || result === null)
      return fail(processError ?? "base tests unavailable")
    const tests = new Set(
      result.stdout
        .split(/\r?\n/)
        .map((path) => path.trim())
        .filter((path) => path !== ""),
    )

    return ok(new WorktreeEditor(workspace, tests))
  }

  async read(
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<WorktreeReadView, string>> {
    const candidate = this.candidate(path)
    if (candidate[1] !== null || candidate[0] === null)
      return fail(candidate[1] ?? "path is unavailable")
    const [text, readError] = await attemptAsync(() => Bun.file(candidate[0] ?? "").text())
    if (readError !== null || text === null)
      return fail(readError ?? "worktree file is unavailable")
    const lines = text.split(/\r?\n/)
    if (startLine < 1 || startLine > lines.length) return fail("start line is outside the file")
    const end = Math.min(endLine ?? startLine + 399, lines.length, startLine + 399)
    if (end < startLine) return fail("end line is before start line")

    return ok({
      path,
      start_line: startLine,
      end_line: end,
      text: lines
        .slice(startLine - 1, end)
        .map((line, index) => `${startLine + index}: ${line}`)
        .join("\n"),
    })
  }

  async write(path: string, content: string): Promise<Result<true, string>> {
    const allowed = this.allowedEdit(path)
    if (allowed[1] !== null) return fail(allowed[1] ?? "path is outside the refinement scope")
    if (new TextEncoder().encode(content).byteLength > 1024 * 1024) return fail("file is too large")
    const candidate = this.candidate(path)
    if (candidate[1] !== null || candidate[0] === null)
      return fail(candidate[1] ?? "path is unavailable")
    await mkdir(dirname(candidate[0]), { recursive: true })
    await Bun.write(candidate[0], content)

    return ok(true)
  }

  async edit(path: string, oldText: string, newText: string): Promise<Result<true, string>> {
    const allowed = this.allowedEdit(path)
    if (allowed[1] !== null) return fail(allowed[1] ?? "path is outside the refinement scope")
    const candidate = this.candidate(path)
    if (candidate[1] !== null || candidate[0] === null)
      return fail(candidate[1] ?? "path is unavailable")
    const [current, readError] = await attemptAsync(() => Bun.file(candidate[0] ?? "").text())
    if (readError !== null || current === null)
      return fail(readError ?? "worktree file is unavailable")
    const first = current.indexOf(oldText)
    if (first === -1) return fail("old text was not found")
    if (current.indexOf(oldText, first + oldText.length) !== -1)
      return fail("old text is not unique")
    const updated = `${current.slice(0, first)}${newText}${current.slice(first + oldText.length)}`
    const written = await this.write(path, updated)
    if (written[1] !== null) return fail(written[1] ?? "edit failed")

    return ok(true)
  }

  async bash(command: string[]): Promise<Result<WorktreeCommandView, string>> {
    const validation = this.command(command)
    if (validation[1] !== null) return fail(validation[1] ?? "command is not allowed")
    const [result, processError] = await ChildProcess.run(command, {
      cwd: this.workspace.path,
      timeoutMs: 300000,
    })
    if (processError !== null || result === null) return fail(processError ?? "command failed")

    return ok({
      command,
      exit_code: result.exitCode,
      output: `${result.stdout}${result.stderr}`.slice(-8000),
    })
  }

  private command(command: string[]): Result<true, string> {
    const [executable, subcommand] = command
    if (executable === "bun" && subcommand === "test") return ok(true)
    if (executable === "bun" && subcommand === "run") {
      const script = command[2]
      return script !== undefined && ALLOWED_SCRIPTS.has(script)
        ? ok(true)
        : fail("bun run script is not allowed")
    }
    if (executable === "git" && subcommand !== undefined && READ_ONLY_GIT.has(subcommand)) {
      const unsafe = command.slice(2).find((argument) => this.flag(argument, UNSAFE_GIT_FLAGS))
      return unsafe === undefined ? ok(true) : fail(`git flag is not allowed: ${unsafe}`)
    }
    if (executable === "rg" || executable === "ls") {
      if (executable === "rg") {
        const unsafe = command
          .slice(1)
          .find((argument) => this.flag(argument, UNSAFE_RG_FLAGS))
        if (unsafe !== undefined) return fail(`rg flag is not allowed: ${unsafe}`)
      }
      const paths = command.slice(1)
      if (paths.every((path) => !path.startsWith("/") && !path.includes(".."))) return ok(true)
      return fail("search paths may not escape the worktree")
    }
    return fail(`command is not allowed: ${command.join(" ")}`)
  }

  private flag(argument: string, names: readonly string[]): boolean {
    const [name] = argument.split("=", 1)

    return name !== undefined && names.includes(name)
  }

  private allowedEdit(path: string): Result<true, string> {
    const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "")
    if (!isRefinementPath(normalized)) {
      return fail(`path is outside the refinement scope: ${path}`)
    }
    if (normalized.startsWith("tests/") && this.baseTests.has(normalized)) {
      return fail(`existing test may not be modified: ${path}`)
    }
    return ok(true)
  }

  private candidate(path: string): Result<string, string> {
    const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "")
    if (normalized === "" || normalized.startsWith("/") || normalized.split("/").includes("..")) {
      return fail(`path is invalid: ${path}`)
    }
    if (
      normalized.split("/").some((segment) => [".git", ".spec", "node_modules"].includes(segment))
    ) {
      return fail(`path is not readable: ${path}`)
    }
    const candidate = resolve(this.workspace.path, normalized)
    if (
      candidate !== this.workspace.path &&
      !candidate.startsWith(`${this.workspace.path}${sep}`)
    ) {
      return fail(`path escapes the worktree: ${path}`)
    }
    return ok(candidate)
  }
}
