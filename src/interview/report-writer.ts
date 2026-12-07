import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { InterviewReport, InterviewStatus, ValidationGate } from "./types"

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
    gate: ValidationGate,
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
    const lines = [
      "# Interview report",
      "",
      `Status: ${report.status}`,
      `Report: ${report.report_id}`,
      `Subject: ${report.subject_name}`,
      `Output hash: ${report.output_hash}`,
      `Packet view: ${report.packet_view?.hash ?? "not recorded"}`,
      `Created: ${report.created_at}`,
      "",
      "## Awareness",
      "",
      `Output awareness: ${report.metrics.output_awareness.toFixed(2)} / 4`,
      `Question awareness: ${report.metrics.question_awareness.toFixed(2)} / 4`,
      `Coverage: ${report.metrics.coverage.toFixed(2)} / 4`,
      `Overall: ${report.metrics.overall.toFixed(2)} / 4`,
      "",
      "## Questions",
      "",
      "| Id | Kind | Category | Prompt |",
      "| --- | --- | --- | --- |",
      ...report.questions.map(
        (question) =>
          `| ${this.cell(question.id)} | ${question.kind} | ${question.category} | ${this.cell(question.prompt)} |`,
      ),
      "",
      "## Answers",
      "",
      "| Question | Clear | Answerable from output | Answer |",
      "| --- | --- | --- | --- |",
      ...report.answers.map(
        (answer) =>
          `| ${this.cell(answer.question_id)} | ${answer.clear ? "yes" : "no"} | ${answer.answerable_from_output ? "yes" : "no"} | ${this.cell(answer.answer)} |`,
      ),
      "",
      "## Grades",
      "",
      "| Question | Correctness | Fair | Score | Why |",
      "| --- | --- | --- | ---: | --- |",
      ...report.grades.map(
        (grade) =>
          `| ${this.cell(grade.question_id)} | ${grade.correctness} | ${grade.fair ? "yes" : "no"} | ${grade.score} | ${this.cell(grade.why)} |`,
      ),
      "",
      "## Improvement Suggestions",
      "",
      ...this.suggestionLines(report),
      "",
    ]

    return lines.join("\n")
  }

  static validationMarkdown(
    report: InterviewReport,
    gate: ValidationGate,
    status: InterviewStatus,
  ): string {
    return [
      "# Interview validation",
      "",
      `Report: ${report.report_id}`,
      `Status: ${status}`,
      `Verdict: ${gate.verdict}`,
      `Packet view: ${gate.packet_view_hash}`,
      `Summary: ${gate.summary}`,
      "",
      "## Criteria",
      "",
      "| Criterion | Score | Note |",
      "| --- | ---: | --- |",
      ...gate.criteria.map(
        (criterion) => `| ${criterion.name} | ${criterion.score} | ${this.cell(criterion.note)} |`,
      ),
      "",
      "## Reasons",
      "",
      ...gate.reasons.map((reason) => `- ${reason}`),
      "",
      "## Suggestion Reviews",
      "",
      ...this.reviewLines(gate),
      "",
    ].join("\n")
  }

  private static suggestionLines(report: InterviewReport): string[] {
    if (report.suggestions.length === 0) return ["- none"]
    return report.suggestions.flatMap((suggestion) => [
      `### ${suggestion.id}: ${suggestion.title}`,
      "",
      `Question: ${suggestion.question_id}`,
      `Target: ${suggestion.target}`,
      `Effort: ${suggestion.effort}`,
      `Risk: ${suggestion.risk}`,
      `Change: ${suggestion.change}`,
      `Expected output: ${suggestion.expected_output}`,
      "",
    ])
  }

  private static reviewLines(gate: ValidationGate): string[] {
    if (gate.suggestions.length === 0) return ["- none"]
    return gate.suggestions.map(
      (suggestion) =>
        `- ${suggestion.suggestion_id}: improves=${suggestion.improve ? "yes" : "no"} worth=${suggestion.worth_implementing ? "yes" : "no"} — ${suggestion.note}`,
    )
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
