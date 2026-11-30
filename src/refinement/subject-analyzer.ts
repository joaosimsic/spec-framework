import { createHash } from "node:crypto"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"

export interface AnalysisRun {
  exitCode: number
  output: string
}

export interface DeterminismResult {
  firstHash: string
  secondHash: string
  deterministic: boolean
}

export class SubjectAnalyzer {
  constructor(private readonly toolRoot: string) {}

  async analyze(subjectRoot: string): Promise<Result<AnalysisRun, string>> {
    const [result, processError] = await ChildProcess.run(
      ["bun", "run", join(this.toolRoot, "bin", "spec.ts"), "analyze", "--json"],
      {
        cwd: subjectRoot,
        environment: { SPEC_AI_DISABLED: "1" },
        timeoutMs: 600000,
      },
    )
    if (processError !== null || result === null)
      return fail(processError ?? "analysis did not run")
    if (result.exitCode !== 0) {
      return fail(`analysis exited ${result.exitCode}: ${result.stderr.trim().slice(0, 2000)}`)
    }

    return ok({ exitCode: result.exitCode, output: result.stdout })
  }

  async hash(subjectRoot: string): Promise<Result<string, string>> {
    const path = join(subjectRoot, "spec", "generated", "spec.gen.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail("generated spec is unavailable")

    return ok(createHash("sha256").update(text, "utf8").digest("hex"))
  }

  async deterministic(subjectRoot: string): Promise<Result<DeterminismResult, string>> {
    const first = await this.analyze(subjectRoot)
    if (first[1] !== null) return fail(first[1])
    const firstHash = await this.hash(subjectRoot)
    if (firstHash[1] !== null || firstHash[0] === null) return fail(firstHash[1] ?? "hash failed")
    await rm(join(subjectRoot, ".spec"), { recursive: true, force: true })
    await rm(join(subjectRoot, "spec"), { recursive: true, force: true })
    const second = await this.analyze(subjectRoot)
    if (second[1] !== null) return fail(second[1])
    const secondHash = await this.hash(subjectRoot)
    if (secondHash[1] !== null || secondHash[0] === null)
      return fail(secondHash[1] ?? "hash failed")

    return ok({
      firstHash: firstHash[0],
      secondHash: secondHash[0],
      deterministic: firstHash[0] === secondHash[0],
    })
  }
}
