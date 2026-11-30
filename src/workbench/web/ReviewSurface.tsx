import { useState } from "react"
import { decideDesignProposal, patchFinding } from "./api"
import { ActionButton } from "./components/ActionButton"
import { EmptyState, StaleBanner } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { ReviewPresentation, ReviewQueueModel } from "./lib/review"
import type { ReviewQueue, ReviewSelection } from "./lib/review"
import { FindingReader } from "./review/FindingReader"
import { GapReader } from "./review/GapReader"
import { ProposalReader } from "./review/ProposalReader"
import type { WorkbenchData } from "./state/workbench-data"
import type { WorkbenchSession } from "../types"

export function ReviewSurface({
  data,
  session,
  queue,
  selection,
  onSelection,
  onOpenMap,
  onAnalyze,
  analyzing,
  onStatus,
  onError,
  onReload,
}: {
  data: WorkbenchData
  session: WorkbenchSession
  queue: ReviewQueue
  selection: ReviewSelection | null
  onSelection(selection: ReviewSelection | null): void
  onOpenMap(elementId: string): void
  onAnalyze(): void
  analyzing: boolean
  onStatus(message: string): void
  onError(message: string): void
  onReload(): Promise<void>
}) {
  const resolved = ReviewQueueModel.resolveSelection(queue, selection)
  const nodes = data.graph.nodes
  const design = data.design
  const nodeById = new Map(nodes.map((node) => [node.id, node] as const))
  const targets = new Map(design.elements.map((element) => [element.id, element] as const))
  const proposal =
    resolved?.kind === "proposal"
      ? (queue.proposals.find((item) => item.id === resolved.id) ?? null)
      : null
  const finding =
    resolved?.kind === "finding"
      ? (queue.findings.find((item) => item.id === resolved.id) ?? null)
      : null
  const gap =
    resolved?.kind === "gap" ? (queue.gaps.find((item) => item.id === resolved.id) ?? null) : null
  const title =
    resolved === null ? "Review" : ReviewPresentation.selectionTitle(resolved, queue, nodes, design)
  const [deciding, setDeciding] = useState(false)

  const decideProposal = async (accept: boolean): Promise<void> => {
    if (proposal === null) return
    setDeciding(true)
    const [decided, decideError] = await decideDesignProposal(proposal.id, accept)
    setDeciding(false)
    if (decideError !== null || decided === null) {
      onError(decideError?.message ?? "Proposal was not decided.")
      return
    }
    onStatus(`Proposal ${accept ? "accepted" : "rejected"}.`)
    await onReload()
  }

  const decideFinding = async (
    findingId: string,
    status: "confirmed" | "rejected" | "needs_investigation",
  ): Promise<void> => {
    setDeciding(true)
    const [updated, updateError] = await patchFinding(findingId, status, "")
    setDeciding(false)
    if (updateError !== null || updated === null) {
      onError(updateError?.message ?? "Finding was not updated.")
      return
    }
    onStatus(`Finding marked ${status.replaceAll("_", " ")}.`)
    await onReload()
  }

  return (
    <div className="surface review-surface">
      <TopBar
        title={title}
        actions={
          <>
            <AnalyzeButton running={analyzing} onClick={onAnalyze} />
            {proposal === null ? null : (
              <>
                <ActionButton disabled={deciding} onClick={() => void decideProposal(false)}>
                  Reject
                </ActionButton>
                <ActionButton
                  variant="primary"
                  disabled={deciding}
                  onClick={() => void decideProposal(true)}
                >
                  Accept
                </ActionButton>
              </>
            )}
          </>
        }
      />
      <StaleBanner stale={session.stale} />
      <main id="main" className="surface-main review-main">
        {proposal !== null ? (
          <ProposalReader proposal={proposal} />
        ) : finding !== null ? (
          <FindingReader
            finding={finding}
            deciding={deciding}
            onDecide={(status) => void decideFinding(finding.id, status)}
          />
        ) : gap !== null ? (
          <GapReader
            detail={ReviewPresentation.gapDetail(gap, nodeById, targets)}
            onOpenMap={onOpenMap}
            onReviewProposals={() => {
              const first = queue.proposals[0]
              if (first === undefined) {
                onStatus("No pending proposals.")
                return
              }
              onSelection({ kind: "proposal", id: first.id })
            }}
          />
        ) : (
          <EmptyState
            title={data.design.elements.length === 0 ? "No target design yet" : "Nothing to review"}
          >
            {data.design.elements.length === 0
              ? "Describe the architecture in a discussion, then review the proposals here."
              : "Pending proposals, gaps, and findings appear here."}
          </EmptyState>
        )}
      </main>
    </div>
  )
}
