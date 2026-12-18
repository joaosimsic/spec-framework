import { createHash } from "node:crypto"
import { lstat, mkdir, readlink, rm, stat, symlink } from "node:fs/promises"
import { join, resolve } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "../refinement/process"
import { ChecklistCatalog } from "./catalog"
import { ChecklistProcessGuard } from "./process-guard"
import type {
  ChecklistGateResult,
  ChecklistHead,
  ChecklistItem,
  ChecklistRunState,
  ChecklistWorkspaceView,
} from "./types"

export interface ChecklistWorkspaceOptions {
  gateTimeoutMs?: number
  guard?: ChecklistProcessGuard
}

const LINKED_MODULE_PATHS = ["node_modules", "plugin/opencode/node_modules"] as const

export class ChecklistWorkspace implements ChecklistWorkspaceView {
  private acceptedCommit: string

  private constructor(
    readonly worktree: string,
    readonly branch: string,
    readonly baseCommit: string,
    private readonly repositoryRoot: string,
    acceptedCommit: string,
    private readonly gateTimeoutMs: number,
    private readonly guard: ChecklistProcessGuard,
  ) {
    this.acceptedCommit = acceptedCommit
  }

  static async prepare(
    baseDirectory: string,
    runDirectory: string,
    runId: string,
    options: ChecklistWorkspaceOptions = {},
  ): Promise<Result<ChecklistWorkspace, string>> {
    const repository = await ChecklistWorkspace.repositoryRoot(baseDirectory)
    if (repository[1] !== null || repository[0] === null) {
      return fail(repository[1] ?? "not a git repository")
    }
    const root = repository[0]
    await mkdir(runDirectory, { recursive: true })
    const tree = await ChecklistWorkspace.snapshotTree(root, runDirectory)
    if (tree[1] !== null || tree[0] === null) return fail(tree[1] ?? "base snapshot failed")
    const baseCommit = await ChecklistWorkspace.snapshotCommit(root, tree[0])
    if (baseCommit[1] !== null || baseCommit[0] === null) {
      return fail(baseCommit[1] ?? "base snapshot commit failed")
    }
    const worktreeRoot = join(root, ".spec", "checklist", "worktrees", runId)
    const worktree = join(worktreeRoot, "worktree")
    await rm(worktree, { recursive: true, force: true })
    await mkdir(worktreeRoot, { recursive: true })
    const branch = `spec-checklist/${runId}`
    const added = await ChildProcess.run(
      ["git", "worktree", "add", "-b", branch, worktree, baseCommit[0]],
      { cwd: root, timeoutMs: 60000 },
    )
    if (added[1] !== null || added[0] === null || added[0].exitCode !== 0) {
      return fail(added[1] ?? added[0]?.stderr ?? "checklist worktree failed")
    }
    const linked = await ChecklistWorkspace.linkModules(root, worktree)
    if (linked[1] !== null) {
      await ChildProcess.run(["git", "worktree", "remove", "--force", worktree], {
        cwd: root,
        timeoutMs: 30000,
      })
      return fail(linked[1])
    }
    return ok(
      new ChecklistWorkspace(
        worktree,
        branch,
        baseCommit[0],
        root,
        baseCommit[0],
        options.gateTimeoutMs ?? 600000,
        options.guard ?? new ChecklistProcessGuard(),
      ),
    )
  }

  static async open(
    baseDirectory: string,
    state: ChecklistRunState,
    options: ChecklistWorkspaceOptions = {},
  ): Promise<Result<ChecklistWorkspace, string>> {
    const repository = await ChecklistWorkspace.repositoryRoot(baseDirectory)
    if (repository[1] !== null || repository[0] === null) {
      return fail(repository[1] ?? "not a git repository")
    }
    const accepted = state.accepted.at(-1)?.commit ?? state.base_commit
    return ok(
      new ChecklistWorkspace(
        state.worktree,
        state.branch,
        state.base_commit,
        repository[0],
        accepted,
        options.gateTimeoutMs ?? 600000,
        options.guard ?? new ChecklistProcessGuard(),
      ),
    )
  }

  async changedPaths(): Promise<Result<string[], string>> {
    const diff = await ChildProcess.run(
      ChecklistWorkspace.scoped(["git", "diff", "--name-only", "HEAD"]),
      {
        cwd: this.worktree,
        timeoutMs: 30000,
      },
    )
    if (diff[1] !== null || diff[0] === null) return fail(diff[1] ?? "diff failed")
    const untracked = await ChildProcess.run(
      ["git", "ls-files", "--others", "--exclude-standard"],
      { cwd: this.worktree, timeoutMs: 30000 },
    )
    if (untracked[1] !== null || untracked[0] === null) return fail(untracked[1] ?? "status failed")
    const paths = `${diff[0].stdout}${untracked[0].stdout}`
      .split(/\r?\n/)
      .map((path) => path.trim())
      .filter((path) => path !== "" && !ChecklistWorkspace.isLinkedModulePath(path))
    return ok([...new Set(paths)].sort())
  }

  async diffStat(): Promise<Result<string, string>> {
    const result = await ChildProcess.run(
      ChecklistWorkspace.scoped(["git", "diff", "HEAD", "--stat"]),
      { cwd: this.worktree, timeoutMs: 30000 },
    )
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "diff stat failed")
    return ok(result[0].stdout.trim())
  }

  async diffHead(): Promise<Result<string, string>> {
    const result = await ChildProcess.run(
      ChecklistWorkspace.scoped(["git", "diff", "HEAD", "--binary"]),
      { cwd: this.worktree, timeoutMs: 30000 },
    )
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "diff failed")
    return ok(result[0].stdout)
  }

  async progressSignature(): Promise<Result<string, string>> {
    const diff = await this.diffHead()
    if (diff[1] !== null || diff[0] === null) return fail(diff[1] ?? "diff failed")
    const untracked = await ChildProcess.run(
      ["git", "ls-files", "--others", "--exclude-standard", "-z"],
      { cwd: this.worktree, timeoutMs: 30000 },
    )
    if (untracked[1] !== null || untracked[0] === null) {
      return fail(untracked[1] ?? "cannot list untracked files")
    }
    const hash = createHash("sha256")
    hash.update(diff[0])
    const paths = untracked[0].stdout
      .split("\0")
      .filter((path) => path !== "" && !ChecklistWorkspace.isLinkedModulePath(path))
    for (const path of paths) {
      hash.update(path)
      const fullPath = join(this.worktree, path)
      const [info, statError] = await attemptAsync(() => lstat(fullPath))
      if (statError !== null || info === null) {
        return fail(statError ?? `cannot inspect untracked path: ${path}`)
      }
      if (info.isSymbolicLink()) {
        const [target, linkError] = await attemptAsync(() => readlink(fullPath))
        if (linkError !== null || target === null) {
          return fail(linkError ?? `cannot read symlink: ${path}`)
        }
        hash.update(target)
        continue
      }
      if (info.isDirectory()) continue
      const [content, readError] = await attemptAsync(() => Bun.file(fullPath).arrayBuffer())
      if (readError !== null || content === null) {
        return fail(readError ?? `cannot read untracked file: ${path}`)
      }
      hash.update(new Uint8Array(content))
    }
    return ok(hash.digest("hex"))
  }

  async head(): Promise<Result<ChecklistHead, string>> {
    const commit = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
      cwd: this.worktree,
      timeoutMs: 15000,
    })
    if (commit[1] !== null || commit[0] === null || commit[0].exitCode !== 0) {
      return fail(commit[1] ?? "commit hash unavailable")
    }
    const message = await ChildProcess.run(["git", "log", "-1", "--format=%s"], {
      cwd: this.worktree,
      timeoutMs: 15000,
    })
    if (message[1] !== null || message[0] === null || message[0].exitCode !== 0) {
      return fail(message[1] ?? "commit message unavailable")
    }
    return ok({ commit: commit[0].stdout.trim(), message: message[0].stdout.trim() })
  }

  async adoptCommit(commit: string): Promise<Result<true, string>> {
    const head = await this.head()
    if (head[1] !== null || head[0] === null) return fail(head[1] ?? "head unavailable")
    if (head[0].commit !== commit) return fail("worktree head does not match recovered commit")
    this.acceptedCommit = commit
    return ok(true)
  }

  async reset(): Promise<Result<true, string>> {
    const reset = await ChildProcess.run(["git", "reset", "--hard", this.acceptedCommit], {
      cwd: this.worktree,
      timeoutMs: 30000,
    })
    if (reset[1] !== null || reset[0] === null || reset[0].exitCode !== 0) {
      return fail(reset[1] ?? reset[0]?.stderr ?? "candidate reset failed")
    }
    const clean = await ChildProcess.run(
      ["git", "clean", "-fd", ...LINKED_MODULE_PATHS.flatMap((path) => ["-e", path])],
      {
        cwd: this.worktree,
        timeoutMs: 30000,
      },
    )
    if (clean[1] !== null || clean[0] === null || clean[0].exitCode !== 0) {
      return fail(clean[1] ?? clean[0]?.stderr ?? "candidate clean failed")
    }
    return ok(true)
  }

  async markChecked(item: ChecklistItem): Promise<Result<true, string>> {
    if (item.checked) return ok(true)
    const path = join(this.worktree, "CHECKLIST.md")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "checklist is unavailable")
    const toggled = ChecklistCatalog.toggle(text, item.hash)
    if (toggled[1] !== null || toggled[0] === null)
      return fail(toggled[1] ?? "checklist toggle failed")
    const [written, writeError] = await attemptAsync(() => Bun.write(path, toggled[0]))
    if (writeError !== null || written === 0) return fail(writeError ?? "checklist was not written")
    return ok(true)
  }

  async commit(message: string): Promise<Result<string, string>> {
    const added = await ChildProcess.run(
      ["git", "add", "-A", "--", ".", ...ChecklistWorkspace.excludePathspecs()],
      {
        cwd: this.worktree,
        timeoutMs: 30000,
      },
    )
    if (added[1] !== null || added[0] === null || added[0].exitCode !== 0) {
      return fail(added[1] ?? added[0]?.stderr ?? "git add failed")
    }
    const committed = await ChildProcess.run(
      [
        "git",
        "-c",
        "user.name=spec-framework",
        "-c",
        "user.email=spec-framework@example.invalid",
        "commit",
        "--quiet",
        "-m",
        message,
      ],
      { cwd: this.worktree, timeoutMs: 30000 },
    )
    if (committed[1] !== null || committed[0] === null || committed[0].exitCode !== 0) {
      return fail(committed[1] ?? committed[0]?.stderr ?? "git commit failed")
    }
    const head = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
      cwd: this.worktree,
      timeoutMs: 15000,
    })
    if (head[1] !== null || head[0] === null || head[0].exitCode !== 0) {
      return fail(head[1] ?? "commit hash unavailable")
    }
    this.acceptedCommit = head[0].stdout.trim()
    return ok(this.acceptedCommit)
  }

  async gate(): Promise<Result<ChecklistGateResult, string>> {
    const changed = await this.changedPaths()
    if (changed[1] !== null || changed[0] === null) return fail(changed[1] ?? "diff failed")
    const decisionChanges = changed[0].filter(
      (path) => path === "docs/design-decisions" || path.startsWith("docs/design-decisions/"),
    )
    if (decisionChanges.length > 0) {
      return ok({
        passed: false,
        commands: [],
        failures: [
          `automated checklist roles may not add or modify decision records: ${decisionChanges.join(", ")}`,
        ],
      })
    }
    const commands: Array<{ name: string; command: string[] }> = [
      { name: "format", command: ["bun", "run", "format:check"] },
      { name: "lint", command: ["bun", "run", "lint"] },
      { name: "typecheck", command: ["bun", "run", "typecheck"] },
      { name: "tests", command: ["bun", "test"] },
    ]
    const touchesWorkbench = changed[0].some(
      (path) =>
        path.startsWith("src/workbench/web/") && !path.startsWith("src/workbench/web/dist/"),
    )
    if (touchesWorkbench) {
      commands.push({ name: "workbench", command: ["bun", "run", "build:workbench"] })
    }
    const results: ChecklistGateResult["commands"] = []
    const failures: string[] = []
    for (const gate of commands) {
      const [result, processError] = await ChildProcess.run(gate.command, {
        cwd: this.worktree,
        timeoutMs: this.gateTimeoutMs,
        killProcessGroup: true,
        wrapCommand: (command) => this.guard.wrapGate(command),
      })
      if (processError !== null || result === null) {
        return fail(`infra: gate ${gate.name} did not complete: ${processError ?? "did not run"}`)
      }
      results.push({
        name: gate.name,
        command: gate.command.join(" "),
        exitCode: result.exitCode,
        output: `${result.stdout}${result.stderr}`.slice(-4000),
      })
      if (result.exitCode !== 0) {
        failures.push(`${gate.name} exited ${result.exitCode}`)
        break
      }
    }
    return ok({ passed: failures.length === 0, commands: results, failures })
  }

  async close(): Promise<void> {
    await ChildProcess.run(["git", "worktree", "remove", "--force", this.worktree], {
      cwd: this.repositoryRoot,
      timeoutMs: 30000,
    })
  }

  private static scoped(command: string[]): string[] {
    return [...command, "--", ".", ...ChecklistWorkspace.excludePathspecs()]
  }

  private static excludePathspecs(): string[] {
    return LINKED_MODULE_PATHS.map((path) => `:(exclude)${path}`)
  }

  private static isLinkedModulePath(path: string): boolean {
    const normalized = path.replaceAll("\\", "/")
    return LINKED_MODULE_PATHS.some(
      (linked) => normalized === linked || normalized.startsWith(`${linked}/`),
    )
  }

  private static async repositoryRoot(directory: string): Promise<Result<string, string>> {
    const result = await ChildProcess.run(["git", "rev-parse", "--show-toplevel"], {
      cwd: resolve(directory),
      timeoutMs: 15000,
    })
    if (result[1] !== null || result[0] === null || result[0].exitCode !== 0) {
      return fail(result[1] ?? "not a git repository")
    }
    return ok(resolve(result[0].stdout.trim()))
  }

  private static async snapshotTree(
    root: string,
    runDirectory: string,
  ): Promise<Result<string, string>> {
    const index = join(runDirectory, "base.index")
    await rm(index, { force: true })
    const environment = { GIT_INDEX_FILE: index }
    const read = await ChildProcess.run(["git", "read-tree", "HEAD"], {
      cwd: root,
      environment,
      timeoutMs: 30000,
    })
    if (read[1] !== null || read[0] === null || read[0].exitCode !== 0) {
      return fail(read[1] ?? read[0]?.stderr ?? "cannot read base tree")
    }
    const added = await ChildProcess.run(["git", "add", "-A"], {
      cwd: root,
      environment,
      timeoutMs: 60000,
    })
    if (added[1] !== null || added[0] === null || added[0].exitCode !== 0) {
      return fail(added[1] ?? added[0]?.stderr ?? "cannot snapshot working tree")
    }
    const written = await ChildProcess.run(["git", "write-tree"], {
      cwd: root,
      environment,
      timeoutMs: 30000,
    })
    if (written[1] !== null || written[0] === null || written[0].exitCode !== 0) {
      return fail(written[1] ?? written[0]?.stderr ?? "cannot write base tree")
    }
    return ok(written[0].stdout.trim())
  }

  private static async snapshotCommit(root: string, tree: string): Promise<Result<string, string>> {
    const result = await ChildProcess.run(
      [
        "git",
        "-c",
        "user.name=spec-framework",
        "-c",
        "user.email=spec-framework@example.invalid",
        "commit-tree",
        tree,
        "-p",
        "HEAD",
        "-m",
        "checklist base snapshot",
      ],
      { cwd: root, timeoutMs: 30000 },
    )
    if (result[1] !== null || result[0] === null || result[0].exitCode !== 0) {
      return fail(result[1] ?? result[0]?.stderr ?? "cannot create base snapshot")
    }
    return ok(result[0].stdout.trim())
  }

  private static async linkModules(root: string, worktree: string): Promise<Result<true, string>> {
    for (const relative of ["node_modules", "plugin/opencode/node_modules"]) {
      const source = join(root, relative)
      const target = join(worktree, relative)
      const [present] = await attemptAsync(() => stat(source))
      if (present === null) continue
      const [existing] = await attemptAsync(() => stat(target))
      if (existing !== null) continue
      await mkdir(resolve(target, ".."), { recursive: true })
      const [, linkError] = await attemptAsync(() => symlink(source, target, "dir"))
      if (linkError !== null) return fail(`cannot link ${relative}: ${linkError}`)
    }
    return ok(true)
  }
}
