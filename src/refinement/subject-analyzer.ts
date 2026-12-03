import { createHash } from "node:crypto"
import { mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"

const MAX_DIFF_LINES = 240

export interface AnalysisRun {
  exitCode: number
  output: string
}

export interface DeterminismResult {
  firstHash: string
  secondHash: string
  deterministic: boolean
  firstPath?: string
  secondPath?: string
  diffPath?: string
  diff?: string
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

  async deterministic(
    subjectRoot: string,
    outputDirectory?: string,
  ): Promise<Result<DeterminismResult, string>> {
    await rm(join(subjectRoot, ".spec"), { recursive: true, force: true })
    await rm(join(subjectRoot, "spec"), { recursive: true, force: true })
    const first = await this.analyze(subjectRoot)
    if (first[1] !== null) return fail(first[1])
    const firstText = await this.generatedSpec(subjectRoot)
    if (firstText[1] !== null || firstText[0] === null)
      return fail(firstText[1] ?? "generated spec is unavailable")
    const firstHash = this.hash(firstText[0])
    await rm(join(subjectRoot, ".spec"), { recursive: true, force: true })
    await rm(join(subjectRoot, "spec"), { recursive: true, force: true })
    const second = await this.analyze(subjectRoot)
    if (second[1] !== null) return fail(second[1])
    const secondText = await this.generatedSpec(subjectRoot)
    if (secondText[1] !== null || secondText[0] === null)
      return fail(secondText[1] ?? "generated spec is unavailable")
    const secondHash = this.hash(secondText[0])
    const artifacts =
      outputDirectory === undefined
        ? {}
        : await this.determinismArtifacts(outputDirectory, firstText[0], secondText[0])

    return ok({
      firstHash,
      secondHash,
      deterministic: firstHash === secondHash,
      ...artifacts,
    })
  }

  private async generatedSpec(subjectRoot: string): Promise<Result<string, string>> {
    const path = join(subjectRoot, "spec", "generated", "spec.gen.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail("generated spec is unavailable")

    return ok(text)
  }

  private hash(text: string): string {
    return createHash("sha256").update(text, "utf8").digest("hex")
  }

  private async determinismArtifacts(
    outputDirectory: string,
    first: string,
    second: string,
  ): Promise<Pick<DeterminismResult, "firstPath" | "secondPath" | "diffPath" | "diff">> {
    await mkdir(outputDirectory, { recursive: true })
    const firstPath = join(outputDirectory, "first.json")
    const secondPath = join(outputDirectory, "second.json")
    await Bun.write(firstPath, first)
    await Bun.write(secondPath, second)
    if (first === second) return { firstPath, secondPath }
    const diff = await ChildProcess.run(
      ["git", "diff", "--no-index", "--no-color", "--unified=3", "--", firstPath, secondPath],
      { cwd: outputDirectory, timeoutMs: 30000 },
    )
    if (diff[1] !== null || diff[0] === null) {
      return { firstPath, secondPath }
    }
    const text = diff[0].stdout.trim()
    if (text === "") return { firstPath, secondPath }
    const diffPath = join(outputDirectory, "determinism.diff")
    await Bun.write(diffPath, `${text}\n`)

    return {
      firstPath,
      secondPath,
      diffPath,
      diff: text.split(/\r?\n/).slice(0, MAX_DIFF_LINES).join("\n"),
    }
  }
}
