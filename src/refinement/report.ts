import { join } from "node:path"
import type { RefinementReport } from "./types"

export class RefinementReportWriter {
  static async write(runDirectory: string, report: RefinementReport): Promise<string> {
    const path = join(runDirectory, "report.md")
    await Bun.write(path, this.markdown(report))
    await Bun.write(join(runDirectory, "scorecard.json"), `${JSON.stringify(report, null, 2)}\n`)

    return path
  }

  static markdown(report: RefinementReport): string {
    const lines = [
      "# Refinement loop report",
      "",
      `Status: ${report.phase}`,
      `Message: ${report.message}`,
      `Subject: ${report.manifest.subjectName} @ ${report.manifest.subjectCommit}`,
      `Tool base: ${report.manifest.toolBaseCommit}`,
      `Worktree: ${report.worktreePath}`,
      `Diff: ${report.diffPath}`,
      "",
      "## Iterations",
      "",
      "| Iteration | Verdict | Blockers | Majors | Minors | Actionable | Severity | Reverted |",
      "| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |",
      ...report.iterations.map(
        (iteration) =>
          `| ${iteration.iteration} | ${iteration.scorecard.verdict} | ${iteration.scorecard.blockers} | ${iteration.scorecard.majors} | ${iteration.scorecard.minors} | ${iteration.scorecard.actionable} | ${this.severity(iteration.scorecard)} | ${iteration.reverted ? "yes" : "no"} |`,
      ),
      "",
      "## Convergence",
      "",
      `Requested evaluations: ${report.manifest.iterationsRequested}`,
      `Completed evaluations: ${report.iterations.length}`,
      `Final judgment: ${this.finalJudgment(report)}`,
      `Final revision judged: ${this.revisionJudged(report) ? "yes" : "no"}`,
      `Stop reason: ${report.message}`,
      "",
    ]
    for (const iteration of report.iterations) {
      lines.push(
        `### Iteration ${iteration.iteration}`,
        "",
        `- blind analysis: ${iteration.blindFile}`,
        `- judgment: ${iteration.judgmentFile}`,
        `- plan: ${iteration.planFile ?? "none"}`,
        `- revision: ${iteration.revisionFile ?? "none"}`,
        `- checkpoint: ${iteration.checkpoint?.path ?? "none"}`,
        `- summary: ${iteration.judgment.summary}`,
        ...this.usageLines(iteration),
        "",
        "Issues:",
      )
      if (iteration.judgment.issues.length === 0) lines.push("- none")
      else {
        for (const issue of iteration.judgment.issues) {
          lines.push(
            `- ${issue.id} [${issue.classification}/${issue.severity}] ${issue.criterion}: ${issue.reality}`,
          )
        }
      }
      lines.push("")
    }

    return lines.join("\n")
  }

  private static usageLines(iteration: RefinementReport["iterations"][number]): string[] {
    const values = Object.entries(iteration.usage)
    if (values.length === 0) return []

    return [
      "- usage:",
      ...values.map(
        ([role, usage]) =>
          `  - ${role}: $${usage.cost.toFixed(4)} | ${usage.input_tokens} in / ${usage.output_tokens} out / ${usage.reasoning_tokens} reasoning | cache ${usage.cache_read_tokens}/${usage.cache_write_tokens} | ${Math.round(usage.duration_ms)} ms`,
      ),
    ]
  }

  private static finalJudgment(report: RefinementReport): string {
    const last = report.iterations.at(-1)
    if (last === undefined) return "none"

    return `${last.scorecard.verdict} (${last.scorecard.blockers} blockers, ${last.scorecard.majors} majors, ${last.scorecard.minors} minors)`
  }

  private static revisionJudged(report: RefinementReport): boolean {
    const lastRevision = [...report.iterations]
      .reverse()
      .find((iteration) => iteration.revisionFile !== null)
    if (lastRevision === undefined) return true
    const lastJudgment = report.iterations.at(-1)

    return lastJudgment !== undefined && lastJudgment.iteration > lastRevision.iteration
  }

  private static severity(scorecard: RefinementReport["iterations"][number]["scorecard"]): number {
    return scorecard.blockers * 10 + scorecard.majors * 3 + scorecard.minors
  }
}
