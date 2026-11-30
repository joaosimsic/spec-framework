import { useCallback } from "react"
import { fail, ok } from "../../../core/result"
import { getDesignProposalPreview } from "../api"
import { FailureState, LoadingState } from "../components/States"
import { useApiResource } from "../components/useApiResource"
import type { WorkbenchDesignProposal } from "../../types"
import { ProposalDiff } from "./ProposalDiff"

export function ProposalReader({ proposal }: { proposal: WorkbenchDesignProposal }) {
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

  if (preview.loading) return <LoadingState label="Preparing proposal diff." />
  if (preview.failure !== null) {
    return <FailureState failure={preview.failure} onRetry={() => void preview.reload()} />
  }
  if (preview.data === null) return null

  return (
    <div className="review-reader">
      <blockquote className="proposal-rationale">{proposal.rationale}</blockquote>
      <ProposalDiff
        path={preview.data.path}
        before={preview.data.before}
        after={preview.data.after}
      />
    </div>
  )
}
