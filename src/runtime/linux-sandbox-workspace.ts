import { cp, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, relative, resolve, sep } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

export class LinuxSandboxWorkspace {
  private cleaned = false

  private constructor(
    readonly path: string,
    private readonly ephemeralRoot: string | null,
  ) {}

  static async create(
    repositoryRoot: string,
    filesystem: "read-only" | "copy",
  ): Promise<Result<LinuxSandboxWorkspace, RuntimeSandboxFailure>> {
    if (filesystem === "read-only") {
      return ok(new LinuxSandboxWorkspace(resolve(repositoryRoot), null))
    }
    const root = await attemptAsync(() => mkdtemp(join(tmpdir(), "spec-framework-capture-")))
    if (root[1] !== null || root[0] === null) {
      return fail(
        RuntimeSandboxFailureFactory.launch(root[1] ?? "sandbox workspace is unavailable"),
      )
    }
    const workspacePath = join(root[0], "workspace")
    const copied = await attemptAsync(() =>
      cp(resolve(repositoryRoot), workspacePath, {
        recursive: true,
        filter: (source) => this.included(repositoryRoot, source),
      }),
    )
    if (copied[1] !== null) {
      await rm(root[0], { recursive: true, force: true })
      return fail(RuntimeSandboxFailureFactory.launch(copied[1]))
    }

    return ok(new LinuxSandboxWorkspace(workspacePath, root[0]))
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.cleaned || this.ephemeralRoot === null) {
      this.cleaned = true
      return ok(true)
    }
    const root = this.ephemeralRoot
    this.cleaned = true
    const removed = await attemptAsync(() => rm(root, { recursive: true, force: true }))
    if (removed[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.launch(removed[1]))
    }
    return ok(true)
  }

  private static included(repositoryRoot: string, source: string): boolean {
    const relativePath = relative(resolve(repositoryRoot), source)
    if (relativePath === "") return true
    const first = relativePath.split(sep)[0]
    return first !== ".spec" && first !== ".git"
  }
}
