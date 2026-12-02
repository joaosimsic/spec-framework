import { basename, join } from "node:path"
import { fail, ok, type Result } from "../core/result"
import { PatchGuard } from "./patch-guard"
import { ChildProcess } from "./process"
import { isRefinementPath } from "./scope"
import { SubjectAnalyzer, type DeterminismResult } from "./subject-analyzer"
import type { GateCommandResult, GateReport, GateRequest, GateRunner } from "./types"

export interface GateAnalyzer {
  deterministic(
    subjectRoot: string,
    outputDirectory?: string,
  ): Promise<Result<DeterminismResult, string>>
}

export type GateAnalyzerFactory = (toolRoot: string) => GateAnalyzer

export class RefinementGateRunner implements GateRunner {
  constructor(
    private readonly analyzerFactory: GateAnalyzerFactory = (toolRoot) =>
      new SubjectAnalyzer(toolRoot),
  ) {}

  async run(request: GateRequest): Promise<Result<GateReport, string>> {
    const analyzer = this.analyzerFactory(request.workspace.path)
    const paths = await request.workspace.changedPaths()
    if (paths[1] !== null || paths[0] === null) return fail(paths[1] ?? "changed paths failed")
    const guard = await this.guard(request, paths[0])
    if (guard[1] !== null || guard[0] === null) return fail(guard[1] ?? "path guard failed")
    const commands: GateCommandResult[] = []
    const failures: string[] = [...guard[0]]
    if (failures.length > 0) {
      return ok({
        passed: false,
        commands,
        deterministic: false,
        changedPaths: paths[0],
        failures: [...new Set(failures)],
      })
    }
    const gates: Array<{ name: string; command: string[] }> = [
      { name: "format", command: ["bun", "run", "format:check"] },
      { name: "lint", command: ["bun", "run", "lint"] },
      { name: "typecheck", command: ["bun", "run", "typecheck"] },
      { name: "tests", command: ["bun", "test"] },
    ]
    for (const gate of gates) {
      const [result, processError] = await ChildProcess.run(gate.command, {
        cwd: request.workspace.path,
        timeoutMs: 600000,
      })
      if (processError !== null || result === null) {
        failures.push(`${gate.name}: ${processError ?? "did not run"}`)
        break
      }
      commands.push({
        name: gate.name,
        command: gate.command,
        exitCode: result.exitCode,
        output: `${result.stdout}${result.stderr}`.slice(-4000),
      })
      if (result.exitCode !== 0) {
        failures.push(`${gate.name} exited ${result.exitCode}`)
        break
      }
    }
    if (failures.length > 0) {
      return ok({
        passed: false,
        commands,
        deterministic: false,
        changedPaths: paths[0],
        failures: [...new Set(failures)],
      })
    }
    const finalPaths = await request.workspace.changedPaths()
    const changedPaths = finalPaths[0] ?? paths[0]
    if (finalPaths[1] !== null || finalPaths[0] === null) {
      failures.push(finalPaths[1] ?? "changed paths failed after commands")
    } else {
      const finalGuard = await this.guard(request, finalPaths[0])
      if (finalGuard[1] !== null || finalGuard[0] === null) {
        failures.push(finalGuard[1] ?? "path guard failed after commands")
      } else {
        failures.push(...finalGuard[0])
      }
    }
    if (failures.length > 0) {
      return ok({
        passed: false,
        commands,
        deterministic: false,
        changedPaths,
        failures: [...new Set(failures)],
      })
    }
    const determinism = await analyzer.deterministic(
      request.subjectRoot,
      join(request.evaluationDirectory, "determinism"),
    )
    if (determinism[1] !== null || determinism[0] === null) {
      failures.push(`determinism: ${determinism[1] ?? "analysis failed"}`)
    } else if (!determinism[0].deterministic) {
      failures.push("generated spec is not deterministic")
    }
    const hashes =
      determinism[1] === null && determinism[0] !== null
        ? {
            firstHash: determinism[0].firstHash,
            secondHash: determinism[0].secondHash,
            ...(determinism[0].firstPath === undefined
              ? {}
              : { firstPath: determinism[0].firstPath }),
            ...(determinism[0].secondPath === undefined
              ? {}
              : { secondPath: determinism[0].secondPath }),
            ...(determinism[0].diffPath === undefined ? {} : { diffPath: determinism[0].diffPath }),
            ...(determinism[0].diff === undefined ? {} : { diff: determinism[0].diff }),
          }
        : null

    return ok({
      passed: failures.length === 0,
      commands,
      deterministic: determinism[0]?.deterministic === true,
      determinism: hashes,
      changedPaths,
      failures: [...new Set(failures)],
    })
  }

  private async guard(
    request: GateRequest,
    changedPaths: string[],
  ): Promise<Result<string[], string>> {
    const failures: string[] = []
    const baseTests = await this.baseTests(request.workspace.path, request.workspace.baseCommit)
    if (baseTests[1] !== null || baseTests[0] === null)
      return fail(baseTests[1] ?? "base tests failed")
    const status = await this.status(request.workspace.path, request.workspace.baseCommit)
    if (status[1] !== null || status[0] === null) return fail(status[1] ?? "status failed")
    const statusByPath = new Map(status[0].map((entry) => [entry.path, entry.status]))
    for (const path of changedPaths) {
      if (!isRefinementPath(path)) {
        failures.push(`path is outside the refinement scope: ${path}`)
        continue
      }
      if (path.startsWith("tests/") && baseTests[0].has(path)) {
        const entryStatus = statusByPath.get(path)
        if (entryStatus !== "A") failures.push(`existing test may not be modified: ${path}`)
      }
    }
    const diff = await ChildProcess.run(["git", "diff", "--cached", "-U0"], {
      cwd: request.workspace.path,
      timeoutMs: 30000,
    })
    if (diff[1] !== null || diff[0] === null) return fail(diff[1] ?? "diff failed")
    const subjectName = basename(request.subjectRoot)
    failures.push(...PatchGuard.subjectLiterals(diff[0].stdout, subjectName, [request.subjectRoot]))

    return ok(failures)
  }

  private async baseTests(
    workspacePath: string,
    baseCommit: string,
  ): Promise<Result<Set<string>, string>> {
    const result = await ChildProcess.run(
      ["git", "ls-tree", "-r", "--name-only", baseCommit, "--", "tests"],
      {
        cwd: workspacePath,
        timeoutMs: 30000,
      },
    )
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "test list failed")

    return ok(
      new Set(
        result[0].stdout
          .split(/\r?\n/)
          .map((path) => path.trim())
          .filter((path) => path !== ""),
      ),
    )
  }

  private async status(
    workspacePath: string,
    baseCommit: string,
  ): Promise<Result<Array<{ status: string; path: string }>, string>> {
    const result = await ChildProcess.run(
      ["git", "diff", "--cached", "--name-status", baseCommit],
      { cwd: workspacePath, timeoutMs: 30000 },
    )
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "status failed")
    const entries = result[0].stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .map((line) => {
        const [status = "", path = ""] = line.split(/\s+/)
        return { status, path }
      })
      .filter((entry) => entry.path !== "")

    return ok(entries)
  }
}
