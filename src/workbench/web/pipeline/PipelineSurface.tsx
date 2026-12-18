import { useMemo, useState } from "react"
import type { ApiFailure } from "../api"
import type {
  WorkbenchCaptureOverlay,
  WorkbenchCaptureOverlayEntryPoint,
  WorkbenchSession,
} from "../../types"
import { EmptyState, StaleBanner } from "../components/States"
import { AnalyzeButton, TopBar } from "../components/TopBar"
import { CaptureOverlayBanner } from "../components/CaptureOverlayBanner"
import { CaptureOverlayControl } from "../components/CaptureOverlayControl"
import { CaptureOverlayModel } from "../lib/capture-overlay-model"
import { HumanLabel } from "../lib/human-label"
import { PipelineLineageModel } from "../lib/pipeline-lineage-model"
import { PipelineModel } from "../lib/pipeline-model"
import type { PipelineItem } from "../lib/pipeline-types"
import type { WorkbenchData } from "../state/workbench-data"
import { PipelineAccessPanel } from "./PipelineAccessPanel"
import { PipelineLineagePanel } from "./PipelineLineagePanel"
import { PipelinePathsPanel } from "./PipelinePathsPanel"
import { PipelineSequence } from "./PipelineSequence"

export function PipelineSurface({
  data,
  session,
  selectedId,
  onAnalyze,
  analyzing,
  onOpenSource,
  captureOverlay,
  captureOverlayLoading,
  captureOverlayFailure,
  captureOverlaySessionId,
  onCaptureOverlaySession,
}: {
  data: WorkbenchData
  session: WorkbenchSession
  selectedId: string | null
  onAnalyze(): void
  analyzing: boolean
  onOpenSource(path: string, line: number): void
  captureOverlay: WorkbenchCaptureOverlay | null
  captureOverlayLoading: boolean
  captureOverlayFailure: ApiFailure | null
  captureOverlaySessionId: string | null
  onCaptureOverlaySession(sessionId: string | null): void
}) {
  const items = useMemo(
    () => PipelineModel.build(data.flows, data.entryPoints, data.implementation, data.graph.nodes),
    [data],
  )
  const item = PipelineModel.resolve(items, selectedId)
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null)
  const step =
    item?.steps.find((candidate) => candidate.id === selectedStepId) ?? item?.steps[0] ?? null
  const lineagePaths = useMemo(
    () =>
      item === null
        ? []
        : PipelineLineageModel.build(data.lineage, data.boundaries, item.entryPointId),
    [data.lineage, data.boundaries, item],
  )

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
  const captureEntryPoints = CaptureOverlayModel.flowEntryPoints(captureOverlay, item.id)
  const captureLinkedStepId = captureEntryPoints.length === 0 ? null : (item.steps[0]?.id ?? null)

  return (
    <div className="surface pipeline-surface">
      <TopBar
        title="Pipeline"
        actions={
          <>
            <CaptureOverlayControl
              overlay={captureOverlay}
              loading={captureOverlayLoading}
              failure={captureOverlayFailure}
              selectedSessionId={captureOverlaySessionId}
              onSelect={onCaptureOverlaySession}
            />
            <AnalyzeButton running={analyzing} onClick={onAnalyze} />
          </>
        }
      />
      <StaleBanner stale={session.stale} />
      <CaptureOverlayBanner
        overlay={captureOverlay}
        failure={captureOverlayFailure}
        selectedSessionId={captureOverlaySessionId}
        onSelect={onCaptureOverlaySession}
      />
      <main id="main" className="surface-main pipeline-main">
        <header className="pipeline-header">
          <div className="pipeline-header-title">
            <h1>{item.label}</h1>
            <span className={`pipeline-kind pipeline-kind-${item.kind}`}>{item.kindLabel}</span>
            <code className="pipeline-source-path">{item.sourcePath}</code>
          </div>
          <div className="pipeline-header-badges">
            {captureEntryPoints.length === 0 ? null : (
              <span className="pipeline-capture-chip">
                Capture linked · {CaptureOverlayModel.nodeInputCount(captureEntryPoints)} input
                {CaptureOverlayModel.nodeInputCount(captureEntryPoints) === 1 ? "" : "s"}
              </span>
            )}
            <span className="pipeline-header-count">{item.capabilityCount} caps</span>
          </div>
        </header>
        <div className="pipeline-grid">
          <PipelineAccessPanel key={`inputs-${item.id}`} title="Inputs" groups={item.inputs} />
          <PipelineSequence
            steps={item.steps}
            selectedStepId={step?.id ?? null}
            onSelect={setSelectedStepId}
            branchLabel={branchLabel(item)}
            captureLinkedStepId={captureLinkedStepId}
          />
          <PipelineAccessPanel key={`outputs-${item.id}`} title="Outputs" groups={item.outputs} />
        </div>
        {captureEntryPoints.length === 0 ? null : (
          <CaptureEvidencePanel entryPoints={captureEntryPoints} />
        )}
        <PipelinePathsPanel paths={item.paths} />
        <PipelineLineagePanel
          key={item.id}
          paths={lineagePaths}
          linkedPipelineStep={(lineageStep) => PipelineModel.stepByNodeRef(item, lineageStep.ref)}
          selectedPipelineStepId={step?.id ?? null}
          onSelectPipelineStep={setSelectedStepId}
        />
        {step === null ? null : (
          <section className="pipeline-step-detail" aria-label="Selected step">
            <span className="pipeline-step-index">{String(step.index + 1).padStart(2, "0")}</span>
            <div className="pipeline-step-copy">
              <h2>{step.label}</h2>
              <code>
                {step.filePath}:{step.line}
              </code>
              <p>{step.summary === "" ? "No deterministic summary is available." : step.summary}</p>
              {step.id === captureLinkedStepId ? (
                <p className="pipeline-capture-note">
                  Capture inputs link to this entry step only; downstream calls remain unobserved.
                </p>
              ) : null}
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

function CaptureEvidencePanel({
  entryPoints,
}: {
  entryPoints: WorkbenchCaptureOverlayEntryPoint[]
}) {
  const inputCount = CaptureOverlayModel.nodeInputCount(entryPoints)
  return (
    <section className="pipeline-capture-panel" aria-label="Capture evidence">
      <div className="pipeline-capture-panel-heading">
        <h2>Capture evidence</h2>
        <span>
          {inputCount} linked input{inputCount === 1 ? "" : "s"}
        </span>
      </div>
      <p>
        Linked to this entry surface only. Downstream calls, branches, state changes, and sinks
        remain unobserved.
      </p>
      <ul>
        {entryPoints.map((entryPoint) => (
          <li key={entryPoint.entry_point_id}>
            <code>{entryPoint.label}</code>
            <span>{entryPoint.scenario_names.join(", ")}</span>
            <span>{entryPoint.observation_summaries.join(" · ")}</span>
          </li>
        ))}
      </ul>
    </section>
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
          {[...item.unknowns, ...item.limits.map(HumanLabel.limit)].map((value) => (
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
