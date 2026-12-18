import { useCallback, useState } from "react"
import { fail, ok } from "../../../core/result"
import { getDesignProposalPreview } from "../api"
import { FailureState, LoadingState } from "../components/States"
import { useApiResource } from "../components/useApiResource"
import type { WorkbenchDesignProposal, WorkbenchTargetDesign } from "../../types"
import { ProposalChanges } from "../lib/proposal-changes"
import { ReviewPresentation } from "../lib/review-presentation"
import { ProposalDiff } from "./ProposalDiff"

export function ProposalReader({
  proposal,
  design,
}: {
  proposal: WorkbenchDesignProposal
  design: WorkbenchTargetDesign
}) {
  const [showDiff, setShowDiff] = useState(false)
  const load = useCallback(async () => {
    const [preview, previewError] = await getDesignProposalPreview(proposal.id)
    if (previewError !== null || preview === null) {
      return fail(
        previewError ?? { code: "PROPOSAL-PREVIEW", message: "proposal preview unavailable" },
      )
    }

    return ok(preview)
  }, [proposal.id])
  const preview = useApiResource(load)
  const changes = ProposalChanges.of(proposal, design)
  const references = changes.flatMap((change) =>
    change.reference === null ? [] : [`${change.label}: ${change.reference}`],
  )

  return (
    <div className="review-reader">
      <header className="reader-header">
        <span className="reader-eyebrow">Proposal</span>
        <h1>{ReviewPresentation.proposalTitle(proposal)}</h1>
        <p>{proposal.rationale}</p>
      </header>
      <section className="reader-card proposal-changes">
        <h2 className="card-label">Changes</h2>
        <ul className="proposal-change-list">
          {changes.map((change, index) => (
            <li key={`${change.action}-${index}`} className="proposal-change-row">
              <span
                className={`proposal-change-action proposal-change-${change.action.toLowerCase()}`}
              >
                {change.action}
              </span>
              <span className="proposal-change-kind">{change.kind}</span>
              <span className="proposal-change-label">· {change.label}</span>
              <p>{change.detail}</p>
            </li>
          ))}
        </ul>
        <details className="finding-details">
          <summary>Technical details</summary>
          <dl>
            <dt>Proposal</dt>
            <dd>
              <code>{proposal.id}</code>
            </dd>
            {references.length === 0 ? null : (
              <>
                <dt>References</dt>
                <dd>{references.join(", ")}</dd>
              </>
            )}
          </dl>
        </details>
        <button
          type="button"
          className="proposal-diff-toggle"
          aria-expanded={showDiff}
          onClick={() => setShowDiff((value) => !value)}
        >
          {showDiff ? "Hide raw diff ←" : "View raw diff →"}
        </button>
      </section>
      {showDiff ? (
        preview.loading ? (
          <LoadingState label="Preparing proposal diff." />
        ) : preview.failure !== null ? (
          <FailureState failure={preview.failure} onRetry={() => void preview.reload()} />
        ) : preview.data === null ? null : (
          <ProposalDiff
            path={preview.data.path}
            before={preview.data.before}
            after={preview.data.after}
          />
        )
      ) : null}
    </div>
  )
}
