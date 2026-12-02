import type { Judgment, Scorecard } from "./types"

export class RefinementPolicy {
  static actionable(judgment: Judgment): Judgment["issues"] {
    return judgment.issues.filter(
      (issue) =>
        issue.classification === "defect" &&
        (issue.severity === "blocker" || issue.severity === "major"),
    )
  }

  static scorecard(judgment: Judgment, iteration: number): Scorecard {
    const issues = judgment.issues
    return {
      iteration,
      verdict: judgment.verdict,
      actionable: this.actionable(judgment).length,
      blockers: issues.filter((issue) => issue.severity === "blocker").length,
      majors: issues.filter((issue) => issue.severity === "major").length,
      minors: issues.filter((issue) => issue.severity === "minor").length,
      criteria: Object.fromEntries(
        judgment.criteria.map((criterion) => [criterion.name, criterion.score]),
      ),
    }
  }

  static improved(previous: Scorecard, current: Scorecard): boolean {
    const previousScore = Object.values(previous.criteria).reduce(
      (total, value) => total + value,
      0,
    )
    const currentScore = Object.values(current.criteria).reduce((total, value) => total + value, 0)

    return (
      current.actionable < previous.actionable ||
      currentScore > previousScore ||
      this.severity(current) < this.severity(previous)
    )
  }

  static severity(scorecard: Scorecard): number {
    return scorecard.blockers * 10 + scorecard.majors * 3 + scorecard.minors
  }

  static regressed(previous: Scorecard, current: Scorecard): boolean {
    if (current.blockers > previous.blockers) return true

    return this.severity(current) > this.severity(previous)
  }

  static repeatedBlockers(previous: Scorecard, current: Scorecard): boolean {
    return previous.blockers > 0 && current.blockers > 0
  }

  static number(value: number): string {
    return String(value).padStart(3, "0")
  }
}
