import { stat } from "node:fs/promises"
import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { PatchGuard } from "./patch-guard"
import { ChildProcess } from "./process"
import { isRefinementPath } from "./scope"
import type { RefinementApplyView, RefinementPatchSummary } from "./types"

export interface PatchRun {
  id: string
  directory: string
  subjectName: string
  subjectSource?: string
}

export class PatchApplier {
  constructor(private readonly repositoryRoot: string) {}

  async inspect(patchPath: string): Promise<Result<RefinementPatchSummary, string>> {
    const [patch, patchError] = await attemptAsync(() => stat(patchPath))
    if (patchError !== null || patch === null) {
      return fail(`refinement patch is unavailable: ${patchPath}`)
    }
    if (patch.size === 0) return fail("refinement patch is empty")
    const numbers = await ChildProcess.run(["git", "apply", "--numstat", "-z", patchPath], {
      cwd: this.repositoryRoot,
      timeoutMs: 30000,
    })
    if (numbers[1] !== null || numbers[0] === null || numbers[0].exitCode !== 0) {
      return fail(numbers[1] ?? `cannot read refinement patch: ${numbers[0]?.stderr.trim() ?? ""}`)
    }
    const files: string[] = []
    let additions = 0
    let deletions = 0
    for (const entry of numbers[0].stdout.split("\0")) {
      if (entry === "") continue
      const [added = "", removed = "", ...pathParts] = entry.split("\t")
      const path = pathParts.join("\t").trim()
      if (path === "") continue
      files.push(path)
      additions += Number.parseInt(added, 10) || 0
      deletions += Number.parseInt(removed, 10) || 0
    }
    if (files.length === 0) return fail("refinement patch is empty")
    const summary = await ChildProcess.run(["git", "apply", "--stat", patchPath], {
      cwd: this.repositoryRoot,
      timeoutMs: 30000,
    })
    const statText =
      summary[1] === null && summary[0] !== null && summary[0].exitCode === 0
        ? summary[0].stdout.trim().slice(-4000)
        : ""

    return ok({ path: patchPath, files, additions, deletions, stat: statText })
  }

  async apply(run: PatchRun, patchPath: string): Promise<Result<RefinementApplyView, string>> {
    const inspected = await this.inspect(patchPath)
    if (inspected[1] !== null || inspected[0] === null) {
      return fail(inspected[1] ?? "refinement patch is unavailable")
    }
    for (const path of inspected[0].files) {
      if (!isRefinementPath(path)) {
        return fail(`refinement patch changes a path outside the refinement scope: ${path}`)
      }
    }
    const existingTests = await this.existingTests()
    if (existingTests[1] !== null || existingTests[0] === null) {
      return fail(existingTests[1] ?? "cannot read existing tests")
    }
    for (const path of inspected[0].files) {
      if (path.startsWith("tests/") && existingTests[0].has(path)) {
        return fail(`refinement patch modifies an existing test: ${path}`)
      }
    }
    const literals = await this.subjectLiterals(patchPath, run)
    if (literals[1] !== null) return fail(literals[1] ?? "patch contains a subject literal")
    const check = await ChildProcess.run(["git", "apply", "--check", patchPath], {
      cwd: this.repositoryRoot,
      timeoutMs: 30000,
    })
    if (check[1] !== null || check[0] === null) {
      return fail(check[1] ?? "cannot check the refinement patch")
    }
    if (check[0].exitCode !== 0) {
      return fail(
        `refinement patch does not apply to the working tree: ${check[0].stderr.trim() || "conflict"}`,
      )
    }
    const applied = await ChildProcess.run(["git", "apply", patchPath], {
      cwd: this.repositoryRoot,
      timeoutMs: 30000,
    })
    if (applied[1] !== null || applied[0] === null) {
      return fail(applied[1] ?? "cannot apply the refinement patch")
    }
    if (applied[0].exitCode !== 0) {
      return fail(
        `refinement patch did not apply: ${applied[0].stderr.trim() || "git apply failed"}`,
      )
    }
    const appliedAt = new Date().toISOString()
    const written = await attemptAsync(() =>
      Bun.write(
        join(run.directory, "applied.json"),
        `${JSON.stringify(
          {
            version: 1,
            run_id: run.id,
            patch_path: patchPath,
            paths: inspected[0].files,
            applied_at: appliedAt,
          },
          null,
          2,
        )}\n`,
      ),
    )
    if (written[1] !== null || written[0] === 0) {
      return fail(
        `patch applied but the applied record was not written: ${written[1] ?? "write failed"}`,
      )
    }

    return ok({
      run_id: run.id,
      patch_path: patchPath,
      paths: inspected[0].files,
      applied_at: appliedAt,
    })
  }

  private async existingTests(): Promise<Result<Set<string>, string>> {
    const result = await ChildProcess.run(
      ["git", "ls-tree", "-r", "--name-only", "HEAD", "--", "tests"],
      { cwd: this.repositoryRoot, timeoutMs: 30000 },
    )
    if (result[1] !== null || result[0] === null) {
      return fail(result[1] ?? "cannot read existing tests")
    }
    if (result[0].exitCode !== 0) {
      return fail(`cannot read existing tests: ${result[0].stderr.trim() || "git ls-tree failed"}`)
    }

    return ok(
      new Set(
        result[0].stdout
          .split(/\r?\n/)
          .map((path) => path.trim())
          .filter((path) => path !== ""),
      ),
    )
  }

  private async subjectLiterals(
    patchPath: string,
    run: PatchRun,
  ): Promise<Result<true, string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(patchPath).text())
    if (readError !== null || text === null) {
      return fail(readError ?? "cannot read the refinement patch")
    }
    const paths = run.subjectSource === undefined ? [] : [run.subjectSource]
    const literals = PatchGuard.subjectLiterals(text, run.subjectName, paths)

    return literals.length === 0 ? ok(true) : fail(literals.join("; "))
  }
}
