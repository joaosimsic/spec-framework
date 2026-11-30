import { useCallback } from "react"
import { fail, ok } from "../../../core/result"
import { decideDesignProposal, getDesignProposals, getDesignTarget } from "../api"
import {
  Chip,
  DetailSection,
  EmptyState,
  FailurePanel,
  LoadingPanel,
  SummaryGrid,
  ViewHeader,
} from "../components/Panels"
import { useApiResource } from "../components/useApiResource"
import type { WorkbenchDesignProposal, WorkbenchTargetDesign } from "../../types"
import type { WorkbenchViewProps } from "./types"

interface TargetViewData {
  design: WorkbenchTargetDesign
  proposals: WorkbenchDesignProposal[]
}

const KIND_ORDER = ["system", "component", "interface", "data_store", "external_system"]
const KIND_LABELS: Record<string, string> = {
  system: "system",
  component: "component",
  interface: "interface",
  data_store: "data store",
  external_system: "external system",
}

export function TargetView({ onStatus, onError }: WorkbenchViewProps) {
  const load = useCallback(async () => {
    const [design, designError] = await getDesignTarget()
    if (designError !== null || design === null) return fail(designError ?? missing("design"))
    const [proposals, proposalsError] = await getDesignProposals()
    if (proposalsError !== null || proposals === null)
      return fail(proposalsError ?? missing("proposals"))

    return ok({ design, proposals })
  }, [])
  const target = useApiResource<TargetViewData>(load)

  async function decide(proposal: WorkbenchDesignProposal, accept: boolean): Promise<void> {
    const [decided, decideError] = await decideDesignProposal(proposal.id, accept)
    if (decideError !== null || decided === null) {
      onError(decideError?.message ?? "proposal was not decided")
      return
    }
    const [design, designError] = await getDesignTarget()
    if (designError !== null || design === null) {
      onError(designError?.message ?? "design could not be reloaded")
      return
    }
    const [proposals, proposalsError] = await getDesignProposals()
    if (proposalsError !== null || proposals === null) {
      onError(proposalsError?.message ?? "proposals could not be reloaded")
      return
    }
    target.setData({ design, proposals })
    onStatus(`Proposal ${proposal.id} ${accept ? "accepted" : "rejected"}.`)
  }

  if (target.loading) return <LoadingPanel label="Loading the target design." />
  if (target.failure !== null)
    return <FailurePanel failure={target.failure} onRetry={() => void target.reload()} />
  if (target.data === null)
    return <EmptyState title="Target design unavailable">Try again.</EmptyState>

  const pending = target.data.proposals.filter((proposal) => proposal.status === "pending")
  const decided = target.data.proposals.filter((proposal) => proposal.status !== "pending")
  const isEmpty = target.data.design.elements.length === 0

  return (
    <div className="view">
      <ViewHeader
        eyebrow="Target"
        title="Designed architecture"
        description="Authored state, owned by a human. Drafts arrive as proposals; nothing changes until you accept."
      />
      <SummaryGrid
        items={[
          { label: "elements", value: target.data.design.elements.length },
          { label: "relations", value: target.data.design.relations.length },
          {
            label: "pending proposals",
            value: pending.length,
            tone: pending.length > 0 ? "warn" : undefined,
          },
          { label: "reviewed", value: decided.length, tone: "muted" },
        ]}
      />

      {isEmpty && pending.length === 0 ? (
        <EmptyState title="No target design yet">
          <p>
            Describe the architecture you want in a discussion, then let the agent draft changes.
          </p>
          <ol className="steps">
            <li>Open the repository in opencode with the spec plugin.</li>
            <li>Discuss boundaries, responsibilities, and relations.</li>
            <li>Ask the agent to record each change with `spec_design_propose`.</li>
            <li>Review and accept the proposals here.</li>
          </ol>
        </EmptyState>
      ) : (
        <div className="console-split">
          <section className="panel design-panel" aria-label="Target design">
            {isEmpty ? (
              <p className="empty">The design has no elements yet.</p>
            ) : (
              <DesignBody design={target.data.design} />
            )}
          </section>
          <aside className="panel review-panel" aria-live="polite" aria-label="Proposals">
            <h2 className="section-title">
              Pending review
              <span className="count">{pending.length}</span>
            </h2>
            {pending.length === 0 ? (
              <p className="empty">Nothing waits for review.</p>
            ) : (
              <ul className="proposal-list">
                {pending.map((proposal) => (
                  <li key={proposal.id} className="proposal-card">
                    <p className="proposal-title">{describeOperation(proposal)}</p>
                    <p className="proposal-rationale">{proposal.rationale}</p>
                    <div className="button-row">
                      <button
                        type="button"
                        className="button-primary"
                        onClick={() => void decide(proposal, true)}
                      >
                        Accept
                      </button>
                      <button type="button" onClick={() => void decide(proposal, false)}>
                        Reject
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <h2 className="section-title">
              History
              <span className="count">{decided.length}</span>
            </h2>
            {decided.length === 0 ? (
              <p className="empty">No review history yet.</p>
            ) : (
              <ul className="plain-list history-list">
                {decided.map((proposal) => (
                  <li key={proposal.id}>
                    <span className={`tag tag-${proposal.status}`}>{proposal.status}</span>{" "}
                    {describeOperation(proposal)}
                  </li>
                ))}
              </ul>
            )}
            <details className="technical-details">
              <summary>Stored proposals</summary>
              <p className="technical-value">design/proposals.json</p>
            </details>
          </aside>
        </div>
      )}
    </div>
  )
}

function DesignBody({ design }: { design: WorkbenchTargetDesign }) {
  const grouped = KIND_ORDER.map((kind) => ({
    kind,
    elements: design.elements.filter((element) => element.kind === kind),
  })).filter((group) => group.elements.length > 0)
  const names = new Map(design.elements.map((element) => [element.id, element.name] as const))

  return (
    <>
      {grouped.map((group) => (
        <DetailSection
          key={group.kind}
          title={KIND_LABELS[group.kind] ?? group.kind}
          count={group.elements.length}
        >
          <ul className="design-list">
            {group.elements.map((element) => (
              <li key={element.id} className="design-element">
                <div className="design-element-head">
                  <strong>{element.name}</strong>
                  {element.anchors.map((anchor) => (
                    <Chip key={anchor} tone="accent">
                      {anchor}
                    </Chip>
                  ))}
                </div>
                <p>{element.responsibility}</p>
                {element.notes === "" ? null : <p className="meta">{element.notes}</p>}
              </li>
            ))}
          </ul>
        </DetailSection>
      ))}
      <DetailSection title="Relations" count={design.relations.length}>
        {design.relations.length === 0 ? (
          <p className="empty">No relations yet.</p>
        ) : (
          <ul className="plain-list">
            {design.relations.map((relation) => (
              <li key={relation.id}>
                {names.get(relation.source_id) ?? relation.source_id}{" "}
                <span className="tag">{relation.kind}</span>{" "}
                {names.get(relation.target_id) ?? relation.target_id}
                {relation.note === "" ? null : <p className="meta">{relation.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </DetailSection>
    </>
  )
}

function describeOperation(proposal: WorkbenchDesignProposal): string {
  switch (proposal.operation.kind) {
    case "add_element":
      return `Add ${proposal.operation.element.name}`
    case "update_element":
      return `Update ${proposal.operation.element.name}`
    case "remove_element":
      return `Remove ${proposal.operation.element_id}`
    case "add_relation":
      return `Add relation ${proposal.operation.relation.id}`
    case "update_relation":
      return `Update relation ${proposal.operation.relation.id}`
    case "remove_relation":
      return `Remove relation ${proposal.operation.relation_id}`
  }
}

function missing(value: string) {
  return { code: "TARGET-NOT-FOUND", message: `${value} unavailable` }
}
