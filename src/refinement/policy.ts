import { REFINEMENT_CRITERIA, type CriterionName } from "./criteria"
import type { Judgment, Scorecard } from "./types"

export class RefinementPolicy {
  static actionable(judgment: Judgment): Judgment["issues"] {
    return judgment.issues.filter(
      (issue) =>
        issue.classification === "defect" &&
        (issue.severity === "blocker" || issue.severity === "major"),
    )
  }

  static scorecard(judgment: Judgment, revision: number): Scorecard {
    const issues = judgment.issues
    const criteria = Object.fromEntries(
      REFINEMENT_CRITERIA.map((name) => [
        name,
        judgment.criteria.find((criterion) => criterion.name === name)?.score ?? 0,
      ]),
    ) as Record<CriterionName, number>

    return {
      revision,
      verdict: judgment.verdict,
      actionable: this.actionable(judgment).length,
      blockers: issues.filter((issue) => issue.severity === "blocker").length,
      majors: issues.filter((issue) => issue.severity === "major").length,
      minors: issues.filter((issue) => issue.severity === "minor").length,
      criteria,
    }
  }

  static improved(previous: Scorecard, current: Scorecard): boolean {
    if (current.blockers < previous.blockers) return true
    if (current.actionable < previous.actionable) return true

    return (
      current.actionable === previous.actionable && this.severity(current) < this.severity(previous)
    )
  }

  static severity(scorecard: Scorecard): number {
    return scorecard.blockers * 10 + scorecard.majors * 3 + scorecard.minors
  }

  static regressed(previous: Scorecard, current: Scorecard): boolean {
    if (current.blockers > previous.blockers) return true

    return current.actionable > previous.actionable
  }

  static repeatedBlockers(previous: Scorecard, current: Scorecard): boolean {
    return previous.blockers > 0 && current.blockers > 0
  }

  static number(value: number): string {
    return String(value).padStart(3, "0")
  }
}
