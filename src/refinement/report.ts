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
      "| Iteration | Verdict | Blockers | Majors | Minors | Actionable | Reverted |",
      "| ---: | --- | ---: | ---: | ---: | ---: | --- |",
      ...report.iterations.map(
        (iteration) =>
          `| ${iteration.iteration} | ${iteration.scorecard.verdict} | ${iteration.scorecard.blockers} | ${iteration.scorecard.majors} | ${iteration.scorecard.minors} | ${iteration.scorecard.actionable} | ${iteration.reverted ? "yes" : "no"} |`,
      ),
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
}
