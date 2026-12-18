import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { InterviewReport, InterviewStatus, QualityGate, QualityMetrics } from "./types"

export class InterviewReportWriter {
  static async write(
    directory: string,
    report: InterviewReport,
  ): Promise<Result<{ path: string; markdown: string }, string>> {
    const markdown = this.markdown(report)
    const path = join(directory, "report.md")
    const written = await this.writeText(
      join(directory, "report.json"),
      JSON.stringify(report, null, 2),
    )
    if (written[1] !== null) return fail(written[1])
    const rendered = await this.writeText(path, markdown)
    if (rendered[1] !== null) return fail(rendered[1])
    return ok({ path, markdown })
  }

  static async writeValidation(
    directory: string,
    report: InterviewReport,
    gate: QualityGate,
    status: InterviewStatus,
  ): Promise<Result<{ path: string; markdown: string }, string>> {
    const markdown = this.validationMarkdown(report, gate, status)
    const path = join(directory, "validation.md")
    const written = await this.writeText(
      join(directory, "validation.json"),
      JSON.stringify(gate, null, 2),
    )
    if (written[1] !== null) return fail(written[1])
    const rendered = await this.writeText(path, markdown)
    if (rendered[1] !== null) return fail(rendered[1])
    return ok({ path, markdown })
  }

  static markdown(report: InterviewReport): string {
    const metrics = report.metrics
    const lines = [
      "# Output-quality report",
      "",
      `Status: ${report.status}`,
      `Report: ${report.report_id}`,
      `Subject: ${report.subject_name}`,
      `Scope: ${report.scope}`,
      `Output hash: ${report.output_hash}`,
      `Packet view: ${report.packet_view?.hash ?? "not recorded"}`,
      `Source verification hash: ${report.source_verification.hash}`,
      `Source verification: ${report.source_verification.rows} claims checked, ${report.source_verification.unsupported_claims} unsupported`,
      `Created: ${report.created_at}`,
      "",
      "Quality evidence only; not approval or a verdict on the codebase.",
      "",
      "## Quality metrics",
      "",
      ...this.qualityMetricLines(metrics),
      "",
      "## Task completion by category",
      "",
      "| Category | Fair tasks | Completed | Completion |",
      "| --- | ---: | ---: | ---: |",
      ...Object.entries(metrics.by_category).map(
        ([category, values]) =>
          `| ${category} | ${values.fair_tasks} | ${values.completed_fair_tasks} | ${values.completion_percent.toFixed(2)}% |`,
      ),
      "",
      "## Information gaps",
      "",
      ...this.informationGapLines(report),
      "",
      "## Explicit unknowns",
      "",
      ...this.explicitUnknownLines(report),
      "",
      "## Reviewer tasks",
      "",
      "| Id | Topic | Category | Prompt | Key information |",
      "| --- | --- | --- | --- | --- |",
      ...report.tasks.map(
        (task) =>
          `| ${this.cell(task.id)} | ${this.cell(task.topic ?? "not recorded")} | ${task.category} | ${this.cell(task.prompt)} | ${this.cell(task.key_information.map((item) => `${item.fact} @ ${item.surface_location}`).join("; "))} |`,
      ),
      "",
      "## Responses",
      "",
      "| Task | Requires source | Summary |",
      "| --- | --- | --- |",
      ...report.responses.map(
        (response) =>
          `| ${this.cell(response.task_id)} | ${response.requires_source ? "yes" : "no"} | ${this.cell(response.summary)} |`,
      ),
      "",
      "## Assessments",
      "",
      "| Task | Outcome | Fair | Why |",
      "| --- | --- | --- | --- |",
      ...report.assessments.map(
        (assessment) =>
          `| ${this.cell(assessment.task_id)} | ${assessment.outcome} | ${assessment.fair ? "yes" : "no"} | ${this.cell(assessment.why)} |`,
      ),
      "",
      "## Remaining refinements",
      "",
      ...this.suggestionLines(report),
      "",
    ]

    return lines.join("\n")
  }

  static validationMarkdown(
    report: InterviewReport,
    gate: QualityGate,
    status: InterviewStatus,
  ): string {
    return [
      "# Output-quality gate",
      "",
      `Report: ${report.report_id}`,
      `Status: ${status}`,
      `Outcome: ${gate.outcome}`,
      `Output hash: ${report.output_hash}`,
      `Packet view: ${gate.packet_view_hash}`,
      `Source verification hash: ${gate.source_verification_hash}`,
      `Summary: ${gate.summary}`,
      "",
      "Quality evidence only; not approval or a verdict on the codebase.",
      "",
      "## Quality metrics",
      "",
      ...this.qualityMetricLines(report.metrics),
      "",
      "## Information gaps",
      "",
      ...this.informationGapLines(report),
      "",
      "## Explicit unknowns",
      "",
      ...this.explicitUnknownLines(report),
      "",
      "## Failures",
      "",
      ...(gate.failures.length === 0 ? ["- none"] : gate.failures.map((failure) => `- ${failure}`)),
      "",
      "## Reasons",
      "",
      ...gate.reasons.map((reason) => `- ${reason}`),
      "",
      "## Remaining refinements",
      "",
      ...this.suggestionLines(report),
      "",
      "## Suggestion Reviews",
      "",
      ...this.reviewLines(gate),
      "",
      "## Actionable Suggestions",
      "",
      ...this.actionableLines(gate),
      "",
    ].join("\n")
  }

  private static qualityMetricLines(metrics: QualityMetrics): string[] {
    return [
      `Reviewer task completion: ${metrics.completed_fair_tasks}/${metrics.fair_tasks} fair tasks (${metrics.reviewer_task_completion.toFixed(2)}%)`,
      `Lineage clarity: ${metrics.lineage_clarity.toFixed(2)}%`,
      `Runtime-capture clarity: ${metrics.runtime_capture_clarity.toFixed(2)}%`,
      `Source-dependent fair answers: ${metrics.source_dependent_fair_answers}`,
      `Unsupported claims: ${metrics.unsupported_claims}`,
      `Unverified claims: ${metrics.unverified_claims}`,
      `Missing information gaps: ${metrics.missing_information_gaps}`,
      `Hidden information gaps: ${metrics.hidden_information_gaps}`,
      `Information gaps total: ${metrics.information_gaps_total}`,
      `Unknown calibration: ${metrics.unknown_calibration.toFixed(2)}% (${metrics.source_unknown_verdicts} source-confirmed of ${metrics.explicit_unknowns} declared)`,
      `Refinement actionability: ${metrics.refinement_actionability.toFixed(2)}%`,
      `Report reproducible: ${metrics.report_reproducible ? "yes" : "no"}`,
    ]
  }

  private static informationGapLines(report: InterviewReport): string[] {
    const gapLines = report.responses.flatMap((response) =>
      response.information_gaps.map(
        (gap) =>
          `- ${response.task_id} [${gap.kind}] ${this.cell(gap.description)} — surface: ${gap.surface_location ?? "explicitly missing"}`,
      ),
    )
    return gapLines.length === 0 ? ["- none"] : gapLines
  }

  private static explicitUnknownLines(report: InterviewReport): string[] {
    const unknownLines = report.responses.flatMap((response) =>
      response.explicit_unknowns.map((unknown) => `- ${response.task_id} ${this.cell(unknown)}`),
    )
    return unknownLines.length === 0 ? ["- none"] : unknownLines
  }

  private static suggestionLines(report: InterviewReport): string[] {
    if (report.suggestions.length === 0) return ["- none"]
    return report.suggestions.flatMap((suggestion) => [
      `### ${suggestion.id}: ${suggestion.title}`,
      "",
      `Task: ${suggestion.task_id}`,
      `Target: ${suggestion.target}`,
      `Effort: ${suggestion.effort}`,
      `Risk: ${suggestion.risk}`,
      `Change: ${suggestion.change}`,
      `Expected output: ${suggestion.expected_output}`,
      "",
    ])
  }

  private static reviewLines(gate: QualityGate): string[] {
    if (gate.suggestion_reviews.length === 0) return ["- none"]
    return gate.suggestion_reviews.map(
      (review) =>
        `- ${review.suggestion_id}: actionable=${review.actionable ? "yes" : "no"} — ${review.note}`,
    )
  }

  private static actionableLines(gate: QualityGate): string[] {
    const actionable = gate.suggestion_reviews
      .filter((review) => review.actionable)
      .map((review) => review.suggestion_id)
    return actionable.length === 0 ? ["- none"] : actionable.map((id) => `- ${id}`)
  }

  private static cell(value: string): string {
    return value.replaceAll("|", "\\|").replaceAll("\n", " ")
  }

  private static async writeText(path: string, value: string): Promise<Result<true, string>> {
    const text = `${value.trimEnd()}\n`
    const [written, writeError] = await attemptAsync(() => Bun.write(path, text))
    if (writeError !== null || written === 0) return fail(writeError ?? "write failed")
    return ok(true)
  }
}
