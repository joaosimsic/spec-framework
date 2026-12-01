import { cp, mkdir, rm, stat, symlink } from "node:fs/promises"
import { basename, dirname, join, relative } from "node:path"
import { tmpdir } from "node:os"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"
import type { ToolCheckpoint, ToolWorkspace, ToolWorkspaceFactory } from "./types"

export class GitToolWorkspaceFactory implements ToolWorkspaceFactory {
  constructor(private readonly repositoryPath: string) {}

  async create(runDirectory: string): Promise<Result<ToolWorkspace, string>> {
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
    const linked = await this.linkModules(path)
    if (linked[1] !== null) {
      await rm(path, { recursive: true, force: true })
      return fail(linked[1] ?? "cannot link workspace dependencies")
    }

    return ok(new GitToolWorkspace(path, base[0], this.repositoryPath))
  }

  private async linkModules(path: string): Promise<Result<true, string>> {
    const modules = await this.modulePaths()
    if (modules[1] !== null || modules[0] === null) {
      return fail(modules[1] ?? "workspace modules are unavailable")
    }
    let linked = false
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
      linked = true
    }
    if (!linked) return ok(true)
    const [, excludeError] = await attemptAsync(() => this.exclude(path, ["node_modules"]))

    return excludeError === null ? ok(true) : fail(`cannot exclude node_modules: ${excludeError}`)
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

  private async exclude(path: string, entries: string[]): Promise<void> {
    const file = join(path, ".git", "info", "exclude")
    const [existing, readError] = await attemptAsync(() => Bun.file(file).text())
    const base = readError === null && existing !== null ? existing : ""
    await Bun.write(file, `${base.replace(/\s+$/, "")}\n${entries.join("\n")}\n`)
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

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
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

export class GitToolWorkspace implements ToolWorkspace {
  constructor(
    readonly path: string,
    readonly baseCommit: string,
    private readonly repositoryPath: string,
  ) {}

  async checkpoint(
    label: string,
    outputDirectory: string,
  ): Promise<Result<ToolCheckpoint, string>> {
    await mkdir(outputDirectory, { recursive: true })
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const patch = await ChildProcess.run(["git", "diff", "--cached", "--binary", "--full-index"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (patch[1] !== null || patch[0] === null) return fail(patch[1] ?? "checkpoint diff failed")
    const safeLabel = label.replaceAll(/[^a-zA-Z0-9._-]+/g, "-")
    const path = join(outputDirectory, `${safeLabel}.patch`)
    await Bun.write(path, patch[0].stdout)

    return ok({ path, label })
  }

  async revert(checkpoint: ToolCheckpoint): Promise<Result<void, string>> {
    const reset = await ChildProcess.run(["git", "reset", "--hard", this.baseCommit], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (reset[1] !== null) return fail(reset[1])
    const clean = await ChildProcess.run(["git", "clean", "-fd"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (clean[1] !== null) return fail(clean[1])
    const [patch, patchError] = await attemptAsync(() => Bun.file(checkpoint.path).text())
    if (patchError !== null || patch === null) return fail(patchError ?? "checkpoint is unreadable")
    if (patch.trim() !== "") {
      const applied = await ChildProcess.run(["git", "apply", "--binary", checkpoint.path], {
        cwd: this.path,
        timeoutMs: 30000,
      })
      if (applied[1] !== null) return fail(applied[1])
    }
    const staged = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })

    return staged[1] === null ? ok(undefined) : fail(staged[1])
  }

  async diff(): Promise<Result<string, string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const diff = await ChildProcess.run(["git", "diff", "--cached", "--binary", "--full-index"], {
      cwd: this.path,
      timeoutMs: 30000,
    })

    return diff[1] === null && diff[0] !== null
      ? ok(diff[0].stdout)
      : fail(diff[1] ?? "diff failed")
  }

  async changedPaths(): Promise<Result<string[], string>> {
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
    if (added[1] !== null) return fail(added[1])
    const changed = await ChildProcess.run(["git", "diff", "--cached", "--name-only"], {
      cwd: this.path,
      timeoutMs: 30000,
    })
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
    await ChildProcess.run(["git", "worktree", "remove", "--force", this.path], {
      cwd: this.repositoryPath,
      timeoutMs: 30000,
    })
    await rm(this.path, { recursive: true, force: true })

    return ok(undefined)
  }
}
