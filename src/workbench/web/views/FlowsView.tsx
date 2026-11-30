import { useCallback, useState } from "react"
import { fail, ok } from "../../../core/result"
import { getCurrentProject, getProjectFlows } from "../api"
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
import type { WorkbenchFlow } from "../../types"
import type { WorkbenchViewProps } from "./types"

export function FlowsView(_props: WorkbenchViewProps) {
  const load = useCallback(async () => {
    const [project, projectError] = await getCurrentProject()
    if (projectError !== null || project === null) return fail(projectError ?? missing("project"))
    const [flows, flowsError] = await getProjectFlows(project.id)
    if (flowsError !== null || flows === null) return fail(flowsError ?? missing("flows"))

    return ok(flows)
  }, [])
  const flows = useApiResource<WorkbenchFlow[]>(load)
  const [selected, setSelected] = useState<string | null>(null)
  const flow = flows.data?.find((candidate) => candidate.id === selected) ?? null

  if (flows.loading) return <LoadingPanel label="Loading functional flows." />
  if (flows.failure !== null)
    return <FailurePanel failure={flows.failure} onRetry={() => void flows.reload()} />
  if (flows.data === null || flows.data.length === 0) {
    return (
      <EmptyState title="No flows">
        <p>Run an analysis first. Flows appear when entry points reach data or calls.</p>
      </EmptyState>
    )
  }
  const steps = flows.data.reduce((total, item) => total + item.steps.length, 0)

  return (
    <div className="view">
      <ViewHeader
        eyebrow="Flows"
        title="Entry points and paths"
        description="Static evidence only. Unknowns and limits stay visible."
      />
      <SummaryGrid
        items={[
          { label: "flows", value: flows.data.length },
          { label: "steps", value: steps },
        ]}
      />
      <div className="console-split">
        <section className="panel list-panel" aria-label="Flows">
          <h2 className="section-title">
            Entry points
            <span className="count">{flows.data.length}</span>
          </h2>
          <ul className="row-list">
            {flows.data.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-current={selected === item.id ? "true" : undefined}
                  className={selected === item.id ? "row row-selected" : "row"}
                  onClick={() => setSelected(item.id)}
                >
                  <span className="row-main">{flowTitle(item)}</span>
                  <span className="meta">{item.steps.length} steps</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <aside className="panel inspector" aria-live="polite" aria-label="Flow detail">
          {flow === null ? (
            <p className="empty">Select a flow to trace it.</p>
          ) : (
            <>
              <div className="inspector-head">
                <p className="eyebrow">Flow</p>
                <h2>{flowTitle(flow)}</h2>
                <div className="chip-row">
                  <Chip>{flow.confidence}</Chip>
                </div>
              </div>
              <DetailSection title="Steps" count={flow.steps.length}>
                <ol className="step-list">
                  {flow.steps.map((step, index) => (
                    <li key={`${step.nodeId}:${index}`}>
                      <code>{step.filePath}</code>
                      <span className="meta">
                        {" "}
                        line {step.line} · {step.kind}
                      </span>
                    </li>
                  ))}
                </ol>
              </DetailSection>
              <DetailSection title="Sources" count={flow.sources.length}>
                <AccessList values={flow.sources} />
              </DetailSection>
              <DetailSection title="Sinks" count={flow.sinks.length}>
                <AccessList values={flow.sinks} />
              </DetailSection>
              {flow.unknowns.length > 0 && (
                <DetailSection title="Unknowns" count={flow.unknowns.length}>
                  <ul className="plain-list">
                    {flow.unknowns.map((value) => (
                      <li key={value}>{value}</li>
                    ))}
                  </ul>
                </DetailSection>
              )}
              {flow.limitsReached.length > 0 && (
                <DetailSection title="Limits reached" count={flow.limitsReached.length}>
                  <ul className="plain-list">
                    {flow.limitsReached.map((value) => (
                      <li key={value}>{value}</li>
                    ))}
                  </ul>
                </DetailSection>
              )}
              <details className="technical-details">
                <summary>Technical details</summary>
                <p className="technical-value">{flow.id}</p>
                <p className="technical-value">{flow.entryPointId}</p>
                <p className="technical-value">{flow.evidence}</p>
              </details>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function AccessList({
  values,
}: {
  values: Array<{ nodeId: string; channel: string; source: string; line: number }>
}) {
  if (values.length === 0) return <p className="empty">None observed.</p>

  return (
    <ul className="plain-list">
      {values.map((value) => (
        <li key={`${value.nodeId}:${value.channel}:${value.line}`}>
          <span className="tag">{value.channel}</span> <code>{value.source}</code>{" "}
          <span className="meta">line {value.line}</span>
        </li>
      ))}
    </ul>
  )
}

function flowTitle(flow: WorkbenchFlow): string {
  const first = flow.steps[0]
  if (first !== undefined) return first.filePath

  return flow.entryPointId
}

function missing(value: string) {
  return { code: "FLOWS-NOT-FOUND", message: `${value} unavailable` }
}
