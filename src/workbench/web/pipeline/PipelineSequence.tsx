import { useEffect, useState } from "react"
import type { PipelineStep } from "../lib/pipeline-types"

const LONG_FLOW = 6
const STEP_LIMIT = 9

export function PipelineSequence({
  steps,
  selectedStepId,
  onSelect,
  branchLabel,
}: {
  steps: PipelineStep[]
  selectedStepId: string | null
  onSelect(id: string): void
  branchLabel: string
}) {
  const [showAll, setShowAll] = useState(false)
  const long = steps.length > LONG_FLOW
  const visible = long && !showAll ? steps.slice(0, STEP_LIMIT) : steps

  useEffect(() => {
    setShowAll(false)
  }, [steps])

  return (
    <section
      className={
        long
          ? "pipeline-lane pipeline-sequence pipeline-sequence-long"
          : "pipeline-lane pipeline-sequence"
      }
      aria-label="Capability sequence"
    >
      <div className="pipeline-lane-heading">
        <h2>
          <span className="pipeline-dot" aria-hidden="true" />
          Capability sequence
        </h2>
        <span>{steps.length}</span>
      </div>
      <p className="pipeline-sequence-meta">
        {long
          ? `Steps 01-${String(visible.length).padStart(2, "0")} of ${steps.length}`
          : `${steps.length} ${steps.length === 1 ? "capability" : "capabilities"}`}
        <span>{branchLabel}</span>
      </p>
      {long ? (
        <div className="pipeline-timeline">
          {visible.map((step) => (
            <SequenceRow
              key={step.id}
              step={step}
              selected={step.id === selectedStepId}
              onSelect={onSelect}
            />
          ))}
          {steps.length <= STEP_LIMIT || showAll ? null : (
            <button
              type="button"
              className="pipeline-more timeline-more"
              onClick={() => setShowAll(true)}
            >
              +{steps.length - STEP_LIMIT} more steps
            </button>
          )}
        </div>
      ) : (
        <div className="pipeline-cards">
          {steps.map((step, index) => (
            <div key={step.id} className="pipeline-card-wrap">
              {index === 0 ? null : <span className="pipeline-card-arrow">→</span>}
              <button
                type="button"
                className={
                  step.id === selectedStepId
                    ? "pipeline-card pipeline-card-selected"
                    : "pipeline-card"
                }
                onClick={() => onSelect(step.id)}
              >
                <span className="pipeline-card-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="pipeline-card-title">{step.label}</span>
                <span className="pipeline-card-kind">{stepKind(step)}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function SequenceRow({
  step,
  selected,
  onSelect,
}: {
  step: PipelineStep
  selected: boolean
  onSelect(id: string): void
}) {
  return (
    <button
      type="button"
      className={selected ? "timeline-row timeline-row-selected" : "timeline-row"}
      onClick={() => onSelect(step.id)}
    >
      <span className="timeline-index">{String(step.index + 1).padStart(2, "0")}</span>
      <span className="timeline-dot" aria-hidden="true" />
      <span className="timeline-label">{step.label}</span>
      <span className="timeline-kind">{stepKind(step)}</span>
    </button>
  )
}

function stepKind(step: PipelineStep): string {
  if (step.kind === "component") return "capability"
  if (step.kind === "interface") return "interface"

  return step.kindLabel.toLowerCase()
}
