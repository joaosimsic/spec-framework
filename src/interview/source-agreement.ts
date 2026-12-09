import { EquivalenceMatrix, type EquivalenceReport, type EquivalenceStatus } from "../equivalence"
import type {
  InterviewSourceAgreement,
  InterviewSourceAgreementMismatch,
  InterviewSourceReview,
  InterviewSourceVerdict,
} from "./types"

const MATCHED_STATUSES = new Set<EquivalenceStatus>(["represented", "redacted_equivalent"])

export class SourceAgreement {
  static compute(
    matrix: EquivalenceReport,
    review: InterviewSourceReview,
  ): InterviewSourceAgreement {
    const rowById = new Map(matrix.rows.map((row) => [row.id, row]))
    let matched = 0
    let unknown = 0
    const mismatches: InterviewSourceAgreementMismatch[] = []
    for (const row of review.rows) {
      const expected = rowById.get(row.row_id)
      const verdict = row.verdict
      if (verdict === "unknown") unknown++
      if (this.matches(expected?.status, verdict)) {
        matched++
        continue
      }
      mismatches.push({
        row_id: row.row_id,
        expected: expected?.status ?? "not_reviewed",
        verdict,
      })
    }
    const reviewed = review.rows.length
    return {
      reviewed_rows: reviewed,
      matched_rows: matched,
      mismatched_rows: mismatches.length,
      unknown_rows: unknown,
      agreement: this.percentage(matched, reviewed, matrix),
      mismatches,
    }
  }

  static hardContradiction(mismatch: InterviewSourceAgreementMismatch): boolean {
    return (
      MATCHED_STATUSES.has(mismatch.expected as EquivalenceStatus) &&
      (mismatch.verdict === "missing" || mismatch.verdict === "wrong")
    )
  }

  private static matches(
    expected: EquivalenceStatus | undefined,
    verdict: InterviewSourceVerdict,
  ): boolean {
    if (expected === undefined) return false
    if (MATCHED_STATUSES.has(expected) && verdict === "represented") return true
    return expected === verdict
  }

  private static percentage(matched: number, reviewed: number, matrix: EquivalenceReport): number {
    if (reviewed === 0) return EquivalenceMatrix.reviewRows(matrix).length === 0 ? 100 : 0
    return Math.round((matched / reviewed) * 10000) / 100
  }
}
