import { join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { PatchApplier } from "./patch-applier"
import type {
  Judgment,
  JudgmentSummary,
  PersistedRefinementState,
  RefinementPatchSummary,
  RefinementReviewView,
} from "./types"

export interface ReviewRun {
  id: string
  directory: string
  state: PersistedRefinementState
}

export class RefinementReviewAssembler {
  constructor(private readonly patches: PatchApplier) {}

  async build(run: ReviewRun): Promise<Result<RefinementReviewView, string>> {
    const reportPath = join(run.directory, "report.md")
    const [report] = await this.readText(reportPath)
    const judgment = await this.judgment(run.state.latest_artifacts.judgment)
    if (judgment[1] !== null) return fail(judgment[1] ?? "judgment is unavailable")
    const patchPath = run.state.diff_path ?? join(run.directory, "final.patch")
    const [patchFile] = await attemptAsync(() => Bun.file(patchPath).stat())
    const patch =
      patchFile !== null && patchFile.size > 0
        ? await this.patches.inspect(patchPath)
        : ([null, null] as const)
    if (patch[1] !== null) return fail(patch[1] ?? "refinement patch is unavailable")
    const [applied] = await attemptAsync(() =>
      Bun.file(join(run.directory, "applied.json")).exists(),
    )

    return ok({
      run_id: run.id,
      phase: run.state.phase,
      report,
      scorecard: this.scorecard(run.state),
      judgment: judgment[0],
      patch: patch[0] as RefinementPatchSummary | null,
      artifacts: {
        ...run.state.latest_artifacts,
        report: report === null ? null : reportPath,
        patch: patch[0] === null ? null : patch[0].path,
      },
      applied: applied === true,
    })
  }

  private async readText(path: string): Promise<[string | null, string | null]> {
    const [exists] = await attemptAsync(() => Bun.file(path).exists())
    if (exists !== true) return [null, null]

    return attemptAsync(() => Bun.file(path).text())
  }

  private async judgment(path: string | null): Promise<Result<JudgmentSummary | null, string>> {
    if (path === null) return ok(null)
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(`judgment is unavailable: ${path}`)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null || typeof parsed !== "object") {
      return fail(`judgment is invalid: ${path}`)
    }
    const judgment = parsed as Judgment
    if (
      typeof judgment.verdict !== "string" ||
      typeof judgment.summary !== "string" ||
      !Array.isArray(judgment.issues)
    ) {
      return fail(`judgment is invalid: ${path}`)
    }

    return ok({
      verdict: judgment.verdict,
      summary: judgment.summary,
      issue_count: judgment.issues.length,
    })
  }

  private scorecard(state: PersistedRefinementState): string {
    const lines = [
      `| Iteration | Actionable | Blockers | Majors | Minors | Gate failures |`,
      `| ---: | ---: | ---: | ---: | ---: | ---: |`,
      `| ${state.iteration} | ${state.actionable} | ${state.blockers} | ${state.majors} | ${state.minors} | ${state.gate_failures} |`,
      "",
      "| Criterion | Score |",
      "| --- | ---: |",
    ]
    const criteria = Object.entries(state.criteria).sort(([left], [right]) =>
      left.localeCompare(right),
    )
    if (criteria.length === 0) lines.push("| none | 0 |")
    else {
      for (const [name, score] of criteria) lines.push(`| ${name} | ${score} |`)
    }

    return lines.join("\n")
  }
}
