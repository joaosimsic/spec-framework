import { join } from "node:path"
import { RefinementPolicy } from "./policy"
import type { CandidateRejection, EvaluationRecord, RefinementReport } from "./types"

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
      "## Evaluations",
      "",
      "| Revision | Attempt | Kind | Verdict | Accepted | Blockers | Majors | Minors | Actionable | Severity |",
      "| ---: | ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |",
      ...this.evaluations(report),
      "",
      "## Rejected Candidates",
      "",
      ...this.rejections(report.rejections),
      "",
      "## Convergence",
      "",
      `Max revisions: ${report.manifest.maxRevisions ?? "unlimited"}`,
      `Max gate retries: ${report.manifest.maxGateRetries}`,
      `Max verification retries: ${report.manifest.maxVerificationRetries}`,
      `Completed evaluations: ${report.evaluations.length}`,
      `Pre-judgment rejections: ${report.rejections.length}`,
      `Accepted revision: ${report.acceptedRevision}`,
      `Accepted changes: ${report.acceptedRevision > 0 ? "yes" : "no"}`,
      `Final judgment: ${this.finalJudgment(report)}`,
      `Stop reason: ${report.message}`,
      "",
    ]
    for (const evaluation of report.evaluations) {
      lines.push(
        `### Revision ${evaluation.revision} attempt ${evaluation.attempt} (${evaluation.kind})`,
        "",
        `- blind analysis: ${evaluation.blindFile}`,
        `- judgment: ${evaluation.judgmentFile}`,
        `- plan: ${evaluation.planFile ?? "none"}`,
        `- revision: ${evaluation.revisionFile ?? "none"}`,
        `- candidate patch: ${evaluation.candidatePatchFile ?? "none"}`,
        `- gate: ${evaluation.gateReport === null ? "none" : evaluation.gateReport.passed ? "passed" : "failed"}`,
        `- accepted: ${evaluation.accepted ? "yes" : "no"}`,
        ...(evaluation.rejection === null ? [] : [`- rejection: ${evaluation.rejection}`]),
        `- summary: ${evaluation.judgment.summary}`,
        ...this.usageLines(evaluation),
        "",
        "Issues:",
      )
      if (evaluation.judgment.issues.length === 0) lines.push("- none")
      else {
        for (const issue of evaluation.judgment.issues) {
          lines.push(
            `- ${issue.id} [${issue.classification}/${issue.severity}] ${issue.criterion}: ${issue.reality}`,
          )
        }
      }
      lines.push("")
    }

    return lines.join("\n")
  }

  private static rejections(rejections: CandidateRejection[]): string[] {
    if (rejections.length === 0) return ["- none"]
    const lines = [
      "| Revision | Attempt | Reason | Expected delta | Changed delta |",
      "| ---: | ---: | --- | --- | --- |",
      ...rejections.map(
        (rejection) =>
          `| ${rejection.revision} | ${rejection.attempt} | ${rejection.reason} | ${rejection.expectedDelta.join(", ") || "none"} | ${rejection.changedSections.join(", ") || "none"} |`,
      ),
      "",
    ]
    for (const rejection of rejections) {
      lines.push(
        `### Rejected revision ${rejection.revision} attempt ${rejection.attempt}`,
        "",
        `- candidate patch: ${rejection.candidatePatchFile ?? "none"}`,
        `- plan: ${rejection.planFile ?? "none"}`,
        `- gate: ${rejection.gateFile ?? "none"}`,
        `- delta: ${rejection.deltaFile ?? "none"}`,
        `- reason: ${rejection.reason}`,
        "",
      )
    }

    return lines
  }

  private static evaluations(report: RefinementReport): string[] {
    if (report.evaluations.length === 0) {
      return ["| 0 | 0 | baseline | none | no | 0 | 0 | 0 | 0 | 0 |"]
    }

    return report.evaluations.map(
      (evaluation) =>
        `| ${evaluation.revision} | ${evaluation.attempt} | ${evaluation.kind} | ${evaluation.scorecard.verdict} | ${evaluation.accepted ? "yes" : "no"} | ${evaluation.scorecard.blockers} | ${evaluation.scorecard.majors} | ${evaluation.scorecard.minors} | ${evaluation.scorecard.actionable} | ${RefinementPolicy.severity(evaluation.scorecard)} |`,
    )
  }

  private static usageLines(evaluation: EvaluationRecord): string[] {
    const values = Object.entries(evaluation.usage)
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
    const accepted = report.evaluations.find(
      (evaluation) => evaluation.revision === report.acceptedRevision,
    )
    const last = accepted ?? report.evaluations.at(-1)
    if (last === undefined) return "none"

    return `${last.scorecard.verdict} (${last.scorecard.blockers} blockers, ${last.scorecard.majors} majors, ${last.scorecard.minors} minors)`
  }
}
