import { REVIEWER_TASK_CATEGORIES, type ReviewerTaskCategory } from "./quality"
import type { QualityCategoryMetrics, QualityMetrics, QualityMetricsInput } from "./types"

export class QualityMetricsCalculator {
  static compute(input: QualityMetricsInput): QualityMetrics {
    const assessmentByTask = new Map(
      input.assessments.map((assessment) => [assessment.task_id, assessment]),
    )
    const byCategory = Object.fromEntries(
      REVIEWER_TASK_CATEGORIES.map((category) => [category, this.emptyCategory()]),
    ) as Record<ReviewerTaskCategory, QualityCategoryMetrics>
    for (const task of input.tasks) {
      const category = byCategory[task.category]
      category.tasks += 1
      const assessment = assessmentByTask.get(task.id)
      if (assessment?.fair !== true) continue
      category.fair_tasks += 1
      if (assessment.outcome === "completed") category.completed_fair_tasks += 1
    }
    for (const categoryName of REVIEWER_TASK_CATEGORIES) {
      const category = byCategory[categoryName]
      category.completion_percent = this.percent(category.completed_fair_tasks, category.fair_tasks)
    }
    const fairTasks = REVIEWER_TASK_CATEGORIES.reduce(
      (total, categoryName) => total + byCategory[categoryName].fair_tasks,
      0,
    )
    const completedFairTasks = REVIEWER_TASK_CATEGORIES.reduce(
      (total, categoryName) => total + byCategory[categoryName].completed_fair_tasks,
      0,
    )
    const verdictByClaim = new Map(
      input.sourceVerification.rows.map((row) => [row.claim_id, row.verdict]),
    )
    const claims = input.responses.flatMap((response) => response.claims)
    const gaps = input.responses.flatMap((response) => response.information_gaps)
    const explicitUnknowns = input.responses.reduce(
      (total, response) => total + response.explicit_unknowns.length,
      0,
    )
    const sourceUnknownVerdicts = input.sourceVerification.rows.filter(
      (row) => row.verdict === "unknown",
    ).length
    const actionableSuggestions = input.suggestions.filter(
      (suggestion) => suggestion.evidence.length > 0,
    ).length

    return {
      fair_tasks: fairTasks,
      completed_fair_tasks: completedFairTasks,
      reviewer_task_completion: this.percent(completedFairTasks, fairTasks),
      by_category: byCategory,
      lineage_clarity: byCategory["lineage"].completion_percent,
      runtime_capture_clarity: byCategory["runtime-capture"].completion_percent,
      source_dependent_fair_answers: input.responses.filter((response) => {
        if (!response.requires_source) return false
        return assessmentByTask.get(response.task_id)?.fair === true
      }).length,
      unsupported_claims: input.sourceVerification.rows.filter(
        (row) => row.verdict === "unsupported" || row.verdict === "contradicted",
      ).length,
      unverified_claims: claims.filter((claim) => !verdictByClaim.has(claim.id)).length,
      missing_information_gaps: gaps.filter((gap) => gap.kind === "missing").length,
      hidden_information_gaps: gaps.filter((gap) => gap.kind === "hidden").length,
      information_gaps_total: gaps.length,
      explicit_unknowns: explicitUnknowns,
      source_unknown_verdicts: sourceUnknownVerdicts,
      unknown_calibration:
        explicitUnknowns === 0
          ? 100
          : this.percent(Math.min(sourceUnknownVerdicts, explicitUnknowns), explicitUnknowns),
      refinement_actionability:
        input.suggestions.length === 0
          ? 100
          : this.percent(actionableSuggestions, input.suggestions.length),
      report_reproducible: input.reproducible,
    }
  }

  static gateFailures(metrics: QualityMetrics, input: QualityMetricsInput): string[] {
    const failures: string[] = []
    if (metrics.source_dependent_fair_answers > 0) {
      failures.push(`source-dependent fair answers: ${metrics.source_dependent_fair_answers}`)
    }
    if (metrics.unsupported_claims > 0) {
      failures.push(`unsupported claims: ${metrics.unsupported_claims}`)
    }
    if (metrics.unverified_claims > 0) {
      failures.push(`unverified claims: ${metrics.unverified_claims}`)
    }
    if (metrics.completed_fair_tasks < metrics.fair_tasks) {
      failures.push(
        `fair tasks incomplete: ${metrics.completed_fair_tasks}/${metrics.fair_tasks} completed`,
      )
    }
    const implicitGaps = input.responses
      .flatMap((response) => response.information_gaps)
      .filter((gap) => this.isImplicitGap(gap)).length
    if (implicitGaps > 0) {
      failures.push(`implicit information gaps: ${implicitGaps}`)
    }
    if (!metrics.report_reproducible) {
      failures.push("report is not reproducible")
    }
    return failures
  }

  private static isImplicitGap(
    gap: QualityMetricsInput["responses"][number]["information_gaps"][number],
  ): boolean {
    if (gap.description.trim() === "") return true
    if (gap.kind !== "hidden") return false
    return gap.surface_location === null || gap.surface_location.trim() === ""
  }

  private static emptyCategory(): QualityCategoryMetrics {
    return { tasks: 0, fair_tasks: 0, completed_fair_tasks: 0, completion_percent: 0 }
  }

  private static percent(numerator: number, denominator: number): number {
    if (denominator === 0) return 0
    return Math.round((numerator / denominator) * 10000) / 100
  }
}
