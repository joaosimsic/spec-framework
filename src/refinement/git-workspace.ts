import { cp, mkdir, rm, stat, symlink } from "node:fs/promises"
import { basename, dirname, join, relative } from "node:path"
import { tmpdir } from "node:os"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"
import type { CandidateWorkspace, RunWorkspace, ToolWorkspaceFactory } from "./types"

class DependencyLinker {
  constructor(private readonly repositoryPath: string) {}

  async link(path: string): Promise<Result<true, string>> {
    const modules = await this.modulePaths()
    if (modules[1] !== null || modules[0] === null) {
      return fail(modules[1] ?? "workspace modules are unavailable")
    }
    for (const modulePath of modules[0]) {
      const source = join(this.repositoryPath, modulePath)
      const [found] = await attemptAsync(() => stat(source))
      if (found === null) continue
      const target = join(path, modulePath)
      await mkdir(dirname(target), { recursive: true })
      const [, linkError] = await attemptAsync(() => symlink(source, target, "dir"))
      if (linkError !== null) {
        return fail(`cannot link ${modulePath} into the worktree: ${linkError}`)
      }
    }

    return ok(true)
  }

  async exclude(path: string): Promise<Result<true, string>> {
    const file = join(path, ".git", "info", "exclude")
    const [existing, readError] = await attemptAsync(() => Bun.file(file).text())
    const base = readError === null && existing !== null ? existing : ""
    const [, writeError] = await attemptAsync(() =>
      Bun.write(file, `${base.replace(/\s+$/, "")}\nnode_modules\n`),
    )

    return writeError === null ? ok(true) : fail(`cannot exclude node_modules: ${writeError}`)
  }

  private async modulePaths(): Promise<Result<string[], string>> {
    const [workspaces, workspacesError] = await attemptAsync(async () => {
      const path = join(this.repositoryPath, "package.json")
      if (!(await Bun.file(path).exists())) return []
      const parsed = JSON.parse(await Bun.file(path).text()) as unknown
      if (!this.isRecord(parsed) || !Array.isArray(parsed["workspaces"])) return []

      return parsed["workspaces"].filter(
        (value): value is string => typeof value === "string" && value !== "",
      )
    })
    if (workspacesError !== null || workspaces === null) {
      return fail(workspacesError ?? "workspaces are unavailable")
    }
    const paths = ["node_modules"]
    for (const workspace of workspaces) {
      const normalized = workspace.replaceAll("\\", "/").replace(/\/$/, "")
      if (
        normalized === "" ||
        normalized.startsWith("/") ||
        normalized.split("/").includes("..") ||
        normalized.includes("*")
      ) {
        continue
      }
      paths.push(`${normalized}/node_modules`)
    }

    return ok([...new Set(paths)])
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}

export class GitToolWorkspaceFactory implements ToolWorkspaceFactory {
  private readonly linker: DependencyLinker

  constructor(private readonly repositoryPath: string) {
    this.linker = new DependencyLinker(repositoryPath)
  }

  async create(runDirectory: string): Promise<Result<RunWorkspace, string>> {
    const path = join(
      tmpdir(),
      "opencode",
      "spec-framework-refinement",
      basename(runDirectory),
      "worktree",
    )
    await rm(path, { recursive: true, force: true })
    await mkdir(join(tmpdir(), "opencode", "spec-framework-refinement", basename(runDirectory)), {
      recursive: true,
    })
    const base = await this.snapshot(path)
    if (base[1] !== null || base[0] === null) return fail(base[1] ?? "tool workspace failed")
    const linked = await this.linker.link(path)
    if (linked[1] !== null) {
      await rm(path, { recursive: true, force: true })
      return fail(linked[1] ?? "cannot link workspace dependencies")
    }
    const excluded = await this.linker.exclude(path)
    if (excluded[1] !== null) {
      await rm(path, { recursive: true, force: true })
      return fail(excluded[1] ?? "cannot exclude workspace dependencies")
    }

    return ok(new GitRunWorkspace(path, base[0], base[0], runDirectory, this.linker))
  }

  private async snapshot(path: string): Promise<Result<string, string>> {
    const copied = await attemptAsync(() =>
      cp(this.repositoryPath, path, {
        recursive: true,
        force: true,
        filter: (source) => this.copyable(source),
      }),
    )
    if (copied[1] !== null) return fail(copied[1] ?? "tool snapshot failed")
    const init = await ChildProcess.run(["git", "init", "--quiet"], { cwd: path, timeoutMs: 15000 })
    if (init[1] !== null || init[0] === null || init[0].exitCode !== 0) {
      return fail(init[1] ?? "tool snapshot git init failed")
    }
    await ChildProcess.run(["git", "add", "-A"], { cwd: path, timeoutMs: 60000 })
    const commit = await ChildProcess.run(
      [
        "git",
        "-c",
        "user.name=spec-framework-refinement",
        "-c",
        "user.email=refinement@example.invalid",
        "commit",
        "--quiet",
        "--allow-empty",
        "-m",
        "working tree snapshot",
      ],
      { cwd: path, timeoutMs: 60000 },
    )
    if (commit[1] !== null || commit[0] === null || commit[0].exitCode !== 0) {
      return fail(commit[1] ?? "tool snapshot commit failed")
    }
    const head = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
      cwd: path,
      timeoutMs: 15000,
    })
    if (head[1] !== null || head[0] === null || head[0].exitCode !== 0) {
      return fail(head[1] ?? "tool snapshot commit unavailable")
    }

    return ok(head[0].stdout.trim())
  }

  private copyable(source: string): boolean {
    const path = relative(this.repositoryPath, source)
    if (path === "") return true
    const segments = path.split("/")
    const first = segments[0] ?? path
    if (
      segments.some(
        (segment) =>
          [".git", ".spec", "node_modules"].includes(segment) || segment.startsWith(".env"),
      )
    ) {
      return false
    }
    if (["spec", "dist", "coverage", ".direnv", "_apalache-out"].includes(first)) {
      return false
    }
    if (path.startsWith("src/workbench/web/dist")) return false
    return true
  }
}

export class GitRunWorkspace implements RunWorkspace {
  readonly baseCommit: string
  acceptedCommit: string
  private readonly candidates = new Set<CandidateWorkspace>()

  constructor(
    readonly path: string,
    baseCommit: string,
    acceptedCommit: string,
    private readonly runDirectory: string,
    private readonly linker: DependencyLinker,
  ) {
    this.baseCommit = baseCommit
    this.acceptedCommit = acceptedCommit
  }

  async createCandidate(label: string): Promise<Result<CandidateWorkspace, string>> {
    const safeLabel = label.replaceAll(/[^a-zA-Z0-9._-]+/g, "-")
    const path = join(this.runDirectory, "candidates", safeLabel)
    await rm(path, { recursive: true, force: true })
    await mkdir(dirname(path), { recursive: true })
    const added = await ChildProcess.run(
      ["git", "worktree", "add", "--detach", path, this.acceptedCommit],
      { cwd: this.path, timeoutMs: 60000 },
    )
    if (added[1] !== null || added[0] === null || added[0].exitCode !== 0) {
      return fail(added[1] ?? "candidate worktree failed")
    }
    const linked = await this.linker.link(path)
    if (linked[1] !== null) {
      await this.removeWorktree(path)
      return fail(linked[1] ?? "cannot link candidate dependencies")
    }
    const candidate = new GitCandidateWorkspace(path, this.acceptedCommit, this.path)
    this.candidates.add(candidate)

    return ok(candidate)
  }

  async promote(candidate: CandidateWorkspace): Promise<Result<true, string>> {
    if (candidate.headCommit === null) {
      return fail("candidate is not committed")
    }
    const reset = await ChildProcess.run(["git", "reset", "--hard", candidate.headCommit], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (reset[1] !== null || reset[0] === null || reset[0].exitCode !== 0) {
      return fail(reset[1] ?? "candidate promotion failed")
    }
    this.acceptedCommit = candidate.headCommit
    this.candidates.delete(candidate)
    await this.removeWorktree(candidate.path)

    return ok(true)
  }

  async discard(candidate: CandidateWorkspace): Promise<Result<true, string>> {
    this.candidates.delete(candidate)
    await this.removeWorktree(candidate.path)

    return ok(true)
  }

  async acceptedDiff(): Promise<Result<string, string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const diff = await ChildProcess.run(
      ["git", "diff", "--cached", this.baseCommit, "--binary", "--full-index"],
      { cwd: this.path, timeoutMs: 30000 },
    )

    return diff[1] === null && diff[0] !== null
      ? ok(diff[0].stdout)
      : fail(diff[1] ?? "accepted diff failed")
  }

  async diff(): Promise<Result<string, string>> {
    return this.acceptedDiff()
  }

  async changedPaths(): Promise<Result<string[], string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const changed = await ChildProcess.run(
      ["git", "diff", "--cached", this.baseCommit, "--name-only"],
      { cwd: this.path, timeoutMs: 30000 },
    )
    if (changed[1] !== null || changed[0] === null)
      return fail(changed[1] ?? "changed paths failed")

    return ok(
      changed[0].stdout
        .split(/\r?\n/)
        .map((path) => path.trim())
        .filter((path) => path !== "")
        .sort(),
    )
  }

  async close(): Promise<Result<void, string>> {
    for (const candidate of this.candidates) {
      await this.removeWorktree(candidate.path)
    }
    this.candidates.clear()
    await rm(this.path, { recursive: true, force: true })

    return ok(undefined)
  }

  private async removeWorktree(path: string): Promise<void> {
    await ChildProcess.run(["git", "worktree", "remove", "--force", path], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    await rm(path, { recursive: true, force: true })
    await ChildProcess.run(["git", "worktree", "prune"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
  }
}

export class GitCandidateWorkspace implements CandidateWorkspace {
  headCommit: string | null

  constructor(
    readonly path: string,
    readonly baseCommit: string,
    private readonly acceptedPath: string,
  ) {
    this.headCommit = null
  }

  async commit(label: string): Promise<Result<string, string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const changed = await ChildProcess.run(["git", "diff", "--cached", "--name-only"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (changed[1] !== null || changed[0] === null) {
      return fail(changed[1] ?? "candidate changes are unavailable")
    }
    if (changed[0].stdout.trim() === "") {
      return this.headCommit === null ? fail("candidate contains no changes") : ok(this.headCommit)
    }
    const committed = await ChildProcess.run(
      [
        "git",
        "-c",
        "user.name=spec-framework-refinement",
        "-c",
        "user.email=refinement@example.invalid",
        "commit",
        "--quiet",
        "-m",
        label,
      ],
      { cwd: this.path, timeoutMs: 30000 },
    )
    if (committed[1] !== null || committed[0] === null || committed[0].exitCode !== 0) {
      return fail(committed[1] ?? "candidate commit failed")
    }
    const head = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
      cwd: this.path,
      timeoutMs: 15000,
    })
    if (head[1] !== null || head[0] === null || head[0].exitCode !== 0) {
      return fail(head[1] ?? "candidate commit is unavailable")
    }
    this.headCommit = head[0].stdout.trim()

    return ok(this.headCommit)
  }

  async diff(): Promise<Result<string, string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const diff = await ChildProcess.run(
      ["git", "diff", "--cached", this.baseCommit, "--binary", "--full-index"],
      { cwd: this.path, timeoutMs: 30000 },
    )

    return diff[1] === null && diff[0] !== null
      ? ok(diff[0].stdout)
      : fail(diff[1] ?? "candidate diff failed")
  }

  async changedPaths(): Promise<Result<string[], string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const changed = await ChildProcess.run(
      ["git", "diff", "--cached", this.baseCommit, "--name-only"],
      { cwd: this.path, timeoutMs: 30000 },
    )
    if (changed[1] !== null || changed[0] === null)
      return fail(changed[1] ?? "candidate changed paths failed")

    return ok(
      changed[0].stdout
        .split(/\r?\n/)
        .map((path) => path.trim())
        .filter((path) => path !== "")
        .sort(),
    )
  }

  async close(): Promise<Result<void, string>> {
    await ChildProcess.run(["git", "worktree", "remove", "--force", this.path], {
      cwd: this.acceptedPath,
      timeoutMs: 30000,
    })
    await rm(this.path, { recursive: true, force: true })

    return ok(undefined)
  }
}
