import { useState } from "react"
import {
  PipelineLineageModel,
  type PipelineLineagePath,
  type PipelineLineageStep,
} from "../lib/pipeline-lineage-model"
import type { PipelineStep } from "../lib/pipeline-types"

const PATH_LIMIT = 3

export function PipelineLineagePanel({
  paths,
  linkedPipelineStep,
  selectedPipelineStepId,
  onSelectPipelineStep,
}: {
  paths: PipelineLineagePath[]
  linkedPipelineStep?: (step: PipelineLineageStep) => PipelineStep | null
  selectedPipelineStepId?: string | null
  onSelectPipelineStep?: (stepId: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? paths : paths.slice(0, PATH_LIMIT)
  return (
    <section className="pipeline-lineage-panel" aria-label="Source-to-sink lineage">
      <div className="pipeline-lineage-heading">
        <div>
          <span className="card-label">Lineage</span>
          <h2>Source-to-sink paths</h2>
        </div>
        <span className="pipeline-lineage-count">
          {paths.length} path{paths.length === 1 ? "" : "s"}
        </span>
      </div>
      <p className="pipeline-lineage-note">
        Generated static paths with branch and state context. Unresolved and truncated steps stay
        explicit.
      </p>
      {paths.length === 0 ? (
        <p className="pipeline-lineage-empty">No lineage paths resolved for this entry point.</p>
      ) : (
        <>
          <div className="pipeline-lineage-list">
            {visible.map((path) => (
              <PipelineLineageCard
                key={path.id}
                path={path}
                linkedPipelineStep={linkedPipelineStep}
                selectedPipelineStepId={selectedPipelineStepId}
                onSelectPipelineStep={onSelectPipelineStep}
              />
            ))}
          </div>
          {paths.length <= PATH_LIMIT || showAll ? null : (
            <button type="button" className="pipeline-more" onClick={() => setShowAll(true)}>
              +{paths.length - PATH_LIMIT} more lineage paths
            </button>
          )}
        </>
      )}
    </section>
  )
}

function PipelineLineageCard({
  path,
  linkedPipelineStep,
  selectedPipelineStepId,
  onSelectPipelineStep,
}: {
  path: PipelineLineagePath
  linkedPipelineStep?: (step: PipelineLineageStep) => PipelineStep | null
  selectedPipelineStepId?: string | null
  onSelectPipelineStep?: (stepId: string) => void
}) {
  return (
    <article className={`pipeline-lineage-card pipeline-lineage-${path.status}`}>
      <header className="pipeline-lineage-card-head">
        <span className="pipeline-lineage-status">
          {PipelineLineageModel.statusLabel(path.status)}
        </span>
        <span className="pipeline-lineage-confidence">{path.evidenceLabel}</span>
      </header>
      <div className="pipeline-lineage-endpoints">
        <BoundaryEnd role="Source" boundary={path.source} fallback="Unresolved source" />
        <span className="pipeline-lineage-arrow" aria-hidden="true">
          →
        </span>
        <BoundaryEnd role="Sink" boundary={path.sink} fallback="No sink crossing" />
      </div>
      {path.steps.length === 0 ? null : (
        <ol className="pipeline-lineage-steps">
          {path.steps.map((step, index) => (
            <LineageStepRow
              key={step.id}
              step={step}
              index={index}
              linkedPipelineStep={linkedPipelineStep}
              selectedPipelineStepId={selectedPipelineStepId}
              onSelectPipelineStep={onSelectPipelineStep}
            />
          ))}
        </ol>
      )}
      {path.unknowns.length === 0 ? null : (
        <ul className="pipeline-lineage-unknowns">
          {path.unknowns.map((unknown) => (
            <li key={unknown}>{unknown}</li>
          ))}
        </ul>
      )}
      <details className="finding-details">
        <summary>Technical details</summary>
        <dl>
          <dt>Path</dt>
          <dd>
            <code>{path.id}</code>
          </dd>
          <dt>Confidence</dt>
          <dd>{path.confidence}</dd>
          {path.source === null ? null : (
            <>
              <dt>Source</dt>
              <dd>
                <code>{path.source.id}</code>
              </dd>
            </>
          )}
          {path.sink === null ? null : (
            <>
              <dt>Sink</dt>
              <dd>
                <code>{path.sink.id}</code>
              </dd>
            </>
          )}
        </dl>
        {path.steps.length === 0 ? null : (
          <ul className="finding-evidence-details">
            {path.steps.map((step) => (
              <li key={step.id}>
                {step.nodeId} · {step.kind}
                {step.ref === null ? "" : ` · ${step.ref}`}
              </li>
            ))}
          </ul>
        )}
        {path.technicalUnknowns.length === 0 ? null : (
          <ul className="finding-evidence-details">
            {path.technicalUnknowns.map((unknown) => (
              <li key={unknown}>{unknown}</li>
            ))}
          </ul>
        )}
      </details>
    </article>
  )
}

function LineageStepRow({
  step,
  index,
  linkedPipelineStep,
  selectedPipelineStepId,
  onSelectPipelineStep,
}: {
  step: PipelineLineageStep
  index: number
  linkedPipelineStep?: (step: PipelineLineageStep) => PipelineStep | null
  selectedPipelineStepId?: string | null
  onSelectPipelineStep?: (stepId: string) => void
}) {
  const linkedStep = linkedPipelineStep?.(step) ?? null
  const selected = linkedStep !== null && linkedStep.id === selectedPipelineStepId
  const content = (
    <>
      <span className="pipeline-lineage-step-index">{String(index + 1).padStart(2, "0")}</span>
      <span className="pipeline-lineage-step-kind">{step.kindLabel}</span>
      <span className="pipeline-lineage-step-label">{step.label}</span>
      {step.branch === null ? null : (
        <span className="pipeline-lineage-step-branch">{step.branch}</span>
      )}
      {step.state === null ? null : (
        <span className="pipeline-lineage-step-state">{step.state}</span>
      )}
      {linkedStep === null ? (
        <span className="pipeline-lineage-step-unlinked">Unlinked from pipeline</span>
      ) : (
        <span className="pipeline-lineage-step-linked">
          Pipeline step {String(linkedStep.index + 1).padStart(2, "0")}
        </span>
      )}
    </>
  )

  if (linkedStep === null || onSelectPipelineStep === undefined) {
    return <li>{content}</li>
  }

  return (
    <li>
      <button
        type="button"
        className={
          selected
            ? "pipeline-lineage-step-button pipeline-lineage-step-button-selected"
            : "pipeline-lineage-step-button"
        }
        onClick={() => onSelectPipelineStep(linkedStep.id)}
      >
        {content}
      </button>
    </li>
  )
}

function BoundaryEnd({
  role,
  boundary,
  fallback,
}: {
  role: string
  boundary: PipelineLineagePath["source"]
  fallback: string
}) {
  return (
    <div className="pipeline-lineage-end">
      <span className="pipeline-lineage-end-role">{role}</span>
      {boundary === null ? (
        <strong>{fallback}</strong>
      ) : (
        <>
          <strong>{boundary.label}</strong>
          <code>
            {boundary.channel} · {boundary.target}
          </code>
        </>
      )}
    </div>
  )
}
