import { cp, mkdir, rm, stat, writeFile } from "node:fs/promises"
import { basename, join, relative, resolve } from "node:path"
import { tmpdir } from "node:os"
import { SPEC_FRAMEWORK_CONFIG_VERSION } from "../config"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"

export interface PreparedSubject {
  source: string
  name: string
  root: string
  commit: string
}

export class SubjectPreparer {
  constructor(private readonly runDirectory: string) {}

  async prepare(source: string): Promise<Result<PreparedSubject, string>> {
    const name = this.name(source)
    const root = join(
      tmpdir(),
      "opencode",
      "spec-framework-subjects",
      basename(this.runDirectory),
      name,
    )
    await rm(root, { recursive: true, force: true })
    await mkdir(
      join(tmpdir(), "opencode", "spec-framework-subjects", basename(this.runDirectory)),
      {
        recursive: true,
      },
    )
    const [toplevel, toplevelError] = await ChildProcess.run(
      ["git", "-C", source, "rev-parse", "--show-toplevel"],
      { cwd: source, timeoutMs: 15000 },
    )
    const repositoryRoot =
      toplevelError === null &&
      toplevel !== null &&
      toplevel.exitCode === 0 &&
      resolve(toplevel.stdout.trim()) === resolve(source)
    if (repositoryRoot) {
      const [clone, cloneError] = await ChildProcess.run(
        ["git", "clone", "--quiet", "--no-hardlinks", source, root],
        { cwd: this.runDirectory, timeoutMs: 120000 },
      )
      if (cloneError === null && clone !== null && clone.exitCode === 0) {
        await this.clean(root)
        await this.ensureConfiguration(root, name)
        await this.excludeGenerated(root)
        const commit = await this.commit(root)
        return ok({ source, name, root, commit })
      }
    }
    const [copied, copyError] = await attemptAsync(async () => {
      await cp(source, root, { recursive: true, force: true })
      return true
    })
    if (copyError !== null || copied !== true) return fail(copyError ?? "subject copy failed")
    await this.clean(root)
    await this.ensureConfiguration(root, name)
    const initialized = await this.initializeGit(root)
    if (initialized[1] !== null) return fail(initialized[1] ?? "subject git initialization failed")
    await this.excludeGenerated(root)
    const commit = await this.commit(root)

    return ok({ source, name, root, commit })
  }

  private async excludeGenerated(root: string): Promise<void> {
    const path = join(root, ".git", "info", "exclude")
    const [existing, readError] = await attemptAsync(() => Bun.file(path).text())
    const base = readError === null && existing !== null ? existing : ""
    await writeFile(
      path,
      `${base.replace(/\s+$/, "")}
.spec/
spec/
spec-framework.json
`,
    )
  }

  private async initializeGit(root: string): Promise<Result<true, string>> {
    const [gitDirectory] = await attemptAsync(() => stat(join(root, ".git")))
    if (gitDirectory !== null) return ok(true)
    const init = await ChildProcess.run(["git", "init", "--quiet"], {
      cwd: root,
      timeoutMs: 15000,
    })
    if (init[1] !== null || init[0] === null || init[0].exitCode !== 0) {
      return fail(init[1] ?? "git init failed")
    }
    const add = await ChildProcess.run(["git", "add", "-A"], { cwd: root, timeoutMs: 30000 })
    if (add[1] !== null || add[0] === null || add[0].exitCode !== 0) {
      return fail(add[1] ?? "git add failed")
    }
    const commit = await ChildProcess.run(
      [
        "git",
        "-c",
        "user.name=spec-framework",
        "-c",
        "user.email=spec-framework@example.invalid",
        "commit",
        "--quiet",
        "--allow-empty",
        "-m",
        "subject snapshot",
      ],
      { cwd: root, timeoutMs: 30000 },
    )
    if (commit[1] !== null || commit[0] === null || commit[0].exitCode !== 0) {
      return fail(commit[1] ?? "git commit failed")
    }

    return ok(true)
  }

  private copyable(source: string, entry: string): boolean {
    const path = relative(source, entry)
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
    if (["spec", "dist", "coverage", ".direnv"].includes(first)) return false
    return true
  }

  private async clean(root: string): Promise<void> {
    await rm(join(root, ".spec"), { recursive: true, force: true })
    await rm(join(root, "spec"), { recursive: true, force: true })
    await rm(join(root, "node_modules"), { recursive: true, force: true })
  }

  private name(source: string): string {
    const value = basename(source).replaceAll(/[^a-zA-Z0-9._-]+/g, "-")

    return value === "" ? "subject" : value
  }

  private async ensureConfiguration(root: string, name: string): Promise<void> {
    const path = join(root, "spec-framework.json")
    if (await Bun.file(path).exists()) return
    const configuration = {
      version: SPEC_FRAMEWORK_CONFIG_VERSION,
      project: { name },
      analysis: { roots: ["."], exclude: [], flow_analysis: true },
      diagnostics: {},
      checks: [],
    }
    await writeFile(path, `${JSON.stringify(configuration, null, 2)}\n`)
  }

  private async commit(root: string): Promise<string> {
    const [result] = await ChildProcess.run(["git", "-C", root, "rev-parse", "HEAD"], {
      cwd: root,
      timeoutMs: 15000,
    })
    if (result === null || result.exitCode !== 0) return "local"

    return result.stdout.trim()
  }
}
