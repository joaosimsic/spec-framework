import type { GapFinding } from "../../../gap"
import type { WorkbenchDesignProposal, WorkbenchFinding } from "../../types"
import type { ReviewQueue, ReviewRow, ReviewSelection } from "./review-types"

export class ReviewQueueModel {
  static build(
    proposals: WorkbenchDesignProposal[],
    gaps: GapFinding[],
    findings: WorkbenchFinding[],
  ): ReviewQueue {
    return {
      proposals: proposals.filter((proposal) => proposal.status === "pending"),
      gaps,
      findings: findings.filter(
        (finding) => finding.status === "open" || finding.status === "needs_investigation",
      ),
    }
  }

  static firstSelection(queue: ReviewQueue): ReviewSelection | null {
    const proposal = queue.proposals[0]
    if (proposal !== undefined) return { kind: "proposal", id: proposal.id }
    const gap = queue.gaps[0]
    if (gap !== undefined) return { kind: "gap", id: gap.id }
    const finding = queue.findings[0]
    if (finding !== undefined) return { kind: "finding", id: finding.id }

    return null
  }

  static resolveSelection(
    queue: ReviewQueue,
    selection: ReviewSelection | null,
  ): ReviewSelection | null {
    if (selection !== null && ReviewQueueModel.find(queue, selection) !== null) return selection

    return ReviewQueueModel.firstSelection(queue)
  }

  static find(
    queue: ReviewQueue,
    selection: ReviewSelection,
  ): WorkbenchDesignProposal | GapFinding | WorkbenchFinding | null {
    switch (selection.kind) {
      case "proposal":
        return queue.proposals.find((proposal) => proposal.id === selection.id) ?? null
      case "gap":
        return queue.gaps.find((gap) => gap.id === selection.id) ?? null
      case "finding":
        return queue.findings.find((finding) => finding.id === selection.id) ?? null
    }
  }

  static search(rows: ReviewRow[], query: string): ReviewRow[] {
    const value = query.trim().toLowerCase()
    if (value === "") return rows

    return rows.filter((row) => `${row.title} ${row.subtitle}`.toLowerCase().includes(value))
  }
}
