import { useMemo, useState } from "react"
import type { WorkbenchSession } from "../../types"
import { EmptyState, StaleBanner } from "../components/States"
import { AnalyzeButton, TopBar } from "../components/TopBar"
import { PipelineModel } from "../lib/pipeline-model"
import type { PipelineItem } from "../lib/pipeline-types"
import type { WorkbenchData } from "../state/workbench-data"
import { PipelineAccessPanel } from "./PipelineAccessPanel"
import { PipelineSequence } from "./PipelineSequence"

export function PipelineSurface({
  data,
  session,
  selectedId,
  onAnalyze,
  analyzing,
  onOpenSource,
}: {
  data: WorkbenchData
  session: WorkbenchSession
  selectedId: string | null
  onAnalyze(): void
  analyzing: boolean
  onOpenSource(path: string, line: number): void
}) {
  const items = useMemo(
    () => PipelineModel.build(data.flows, data.entryPoints, data.implementation, data.graph.nodes),
    [data],
  )
  const item = PipelineModel.resolve(items, selectedId)
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const step =
    item?.steps.find((candidate) => candidate.id === selectedStepId) ?? item?.steps[0] ?? null

  if (item === null) {
    return (
      <div className="surface">
        <TopBar
          title="Pipeline"
          actions={<AnalyzeButton running={analyzing} onClick={onAnalyze} />}
        />
        <StaleBanner stale={session.stale} />
        <main id="main" className="surface-main">
          <EmptyState title="No flows yet" action={{ label: "Analyze", onClick: onAnalyze }}>
            Run Analyze with flow analysis enabled to derive entry-point pipelines and their inputs
            and outputs.
          </EmptyState>
        </main>
      </div>
    )
  }

  const target = PipelineModel.sourceTarget(item, step)

  return (
    <div className="surface pipeline-surface">
      <TopBar
        title="Pipeline"
        actions={<AnalyzeButton running={analyzing} onClick={onAnalyze} />}
      />
      <StaleBanner stale={session.stale} />
      <main id="main" className="surface-main pipeline-main">
        <header className="pipeline-header">
          <div className="pipeline-header-title">
            <h1>{item.label}</h1>
            <span className={`pipeline-kind pipeline-kind-${item.kind}`}>{item.kindLabel}</span>
            <code className="pipeline-source-path">{item.sourcePath}</code>
          </div>
          <span className="pipeline-header-count">{item.capabilityCount} caps</span>
        </header>
        <div className="pipeline-grid">
          <PipelineAccessPanel key={`inputs-${item.id}`} title="Inputs" groups={item.inputs} />
          <PipelineSequence
            steps={item.steps}
            selectedStepId={step?.id ?? null}
            onSelect={setSelectedStepId}
            branchLabel={branchLabel(item)}
          />
          <PipelineAccessPanel key={`outputs-${item.id}`} title="Outputs" groups={item.outputs} />
        </div>
        {step === null ? null : (
          <section className="pipeline-step-detail" aria-label="Selected step">
            <span className="pipeline-step-index">{String(step.index + 1).padStart(2, "0")}</span>
            <div className="pipeline-step-copy">
              <h2>{step.label}</h2>
              <code>
                {step.filePath}:{step.line}
              </code>
              <p>{step.summary === "" ? "No deterministic summary is available." : step.summary}</p>
            </div>
            <button
              type="button"
              className="button button-secondary"
              disabled={target === null}
              onClick={() => {
                if (target !== null) onOpenSource(target.path, target.line)
              }}
            >
              Open source
            </button>
          </section>
        )}
        <PipelineUnknowns item={item} />
      </main>
    </div>
  )
}

function PipelineUnknowns({ item }: { item: PipelineItem }) {
  const [open, setOpen] = useState(false)
  const total = item.unknowns.length + item.limits.length
  if (total === 0) return null

  return (
    <section className="pipeline-unknowns" aria-label="Unresolved flow data">
      <div className="pipeline-unknowns-summary">
        <span className="severity-dot severity-warning" aria-hidden="true" />
        <span>
          {item.unknowns.length} unresolved call{item.unknowns.length === 1 ? "" : "s"} ·{" "}
          {limitLabel(item)}
        </span>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Hide unknowns" : "View unknowns"}
        </button>
      </div>
      {open ? (
        <ul className="pipeline-unknowns-list">
          {[...item.unknowns, ...item.limits].map((value) => (
            <li key={value}>{value}</li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function branchLabel(item: PipelineItem): string {
  const parts: string[] = []
  if (item.pathCount > 1) parts.push(`${item.pathCount} bounded paths`)
  if (item.limits.includes("max_depth")) parts.push("depth limit reached")
  if (item.limits.includes("max_steps")) parts.push("step limit reached")
  if (item.limits.includes("max_paths")) parts.push("path limit reached")
  if (item.unknowns.length > 0) parts.push(`${item.unknowns.length} unresolved calls`)

  return parts.length === 0 ? "static flow" : parts.join(" · ")
}

function limitLabel(item: PipelineItem): string {
  if (item.limits.length === 0) return "no limits reached"

  return `${item.limits.length} limit${item.limits.length === 1 ? "" : "s"} reached`
}
