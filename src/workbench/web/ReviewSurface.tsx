import { useState } from "react"
import { EvidenceLabels } from "../../evidence"
import { decideDesignProposal, patchFinding, type ApiFailure } from "./api"
import { ActionButton } from "./components/ActionButton"
import { EmptyState, StaleBanner } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { ComparisonPresentation } from "./lib/comparison-presentation"
import { ReviewPresentation } from "./lib/review-presentation"
import { ReviewQueueModel } from "./lib/review-queue"
import type { ReviewQueue, ReviewSelection } from "./lib/review-types"
import { FindingReader } from "./review/FindingReader"
import { GapReader } from "./review/GapReader"
import { ProposalReader } from "./review/ProposalReader"
import { ReviewComparisonPanel } from "./review/ReviewComparisonPanel"
import { useSnapshotComparison, useSnapshotHistory } from "./state/comparison-data"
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
  runtimeLoading,
  runtimeFailure,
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
  runtimeLoading: boolean
  runtimeFailure: ApiFailure | null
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
  const [deciding, setDeciding] = useState(false)
  const [compareFromId, setCompareFromId] = useState<string | null>(null)
  const snapshotHistory = useSnapshotHistory(session.project_id, session.snapshot_id, true)
  const comparison = useSnapshotComparison(session.project_id, compareFromId, session.snapshot_id)
  const snapshots = snapshotHistory.history?.snapshots ?? []
  const baseSnapshots = snapshots.filter((snapshot) => snapshot.id !== session.snapshot_id)
  const selectedBase =
    compareFromId === null
      ? null
      : (snapshots.find((snapshot) => snapshot.id === compareFromId) ?? null)
  const baseLabel =
    selectedBase === null ? "earlier snapshot" : ComparisonPresentation.snapshotLabel(selectedBase)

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
    annotation: string,
  ): Promise<void> => {
    setDeciding(true)
    const [updated, updateError] = await patchFinding(findingId, status, annotation)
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
        title="Review"
        actions={
          <>
            {compareFromId !== null || baseSnapshots.length > 0 ? (
              <label className="review-compare-control">
                <span>Compare</span>
                <select
                  aria-label="Compare with an earlier snapshot"
                  value={compareFromId ?? ""}
                  disabled={snapshotHistory.loading && baseSnapshots.length === 0}
                  onChange={(event) =>
                    setCompareFromId(event.target.value === "" ? null : event.target.value)
                  }
                >
                  <option value="">Current only</option>
                  {baseSnapshots.map((snapshot) => (
                    <option key={snapshot.id} value={snapshot.id}>
                      {ComparisonPresentation.snapshotLabel(snapshot)}
                    </option>
                  ))}
                  {compareFromId !== null && selectedBase === null ? (
                    <option value={compareFromId}>Selected snapshot unavailable</option>
                  ) : null}
                </select>
              </label>
            ) : null}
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
        {runtimeFailure === null ? null : (
          <div className="review-runtime-warning" role="alert">
            <strong>Runtime capture findings are unavailable.</strong>
            <p>{runtimeFailure.message}</p>
          </div>
        )}
        {runtimeLoading ? (
          <p className="review-runtime-note" role="status">
            Refreshing runtime capture findings.
          </p>
        ) : null}
        <details className="finding-details review-evidence-labels">
          <summary>Evidence labels</summary>
          <ul className="finding-unknowns">
            {EvidenceLabels.labels.map((label) => (
              <li key={label}>
                {EvidenceLabels.display(label)}: {data.evidenceLabels.counts[label]}
              </li>
            ))}
            <li>Total: {data.evidenceLabels.total}</li>
          </ul>
        </details>
        {compareFromId === null ? null : (
          <ReviewComparisonPanel
            baseLabel={baseLabel}
            comparison={comparison.comparison}
            loading={comparison.loading}
            failure={comparison.failure}
            onRetry={() => void comparison.reload()}
          />
        )}
        {proposal !== null ? (
          <ProposalReader proposal={proposal} design={design} />
        ) : finding !== null ? (
          <FindingReader
            finding={finding}
            deciding={deciding}
            onDecide={(status, annotation) => void decideFinding(finding.id, status, annotation)}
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
            title={data.design.elements.length === 0 ? "No target design yet" : "Queue is clear"}
          >
            {data.design.elements.length === 0
              ? "Describe the architecture you want in a discussion. Pending design proposals, gaps, and findings will appear here."
              : "No pending proposals, gaps, or findings."}
          </EmptyState>
        )}
      </main>
    </div>
  )
}
