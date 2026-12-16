import { useEffect, useState } from "react"
import type { PipelineStep } from "../lib/pipeline-types"

const LONG_FLOW = 6
const STEP_LIMIT = 9

export function PipelineSequence({
  steps,
  selectedStepId,
  onSelect,
  branchLabel,
  captureLinkedStepId,
}: {
  steps: PipelineStep[]
  selectedStepId: string | null
  onSelect(id: string): void
  branchLabel: string
  captureLinkedStepId: string | null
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
              captured={step.id === captureLinkedStepId}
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
                className={[
                  "pipeline-card",
                  step.id === selectedStepId ? "pipeline-card-selected" : "",
                  step.id === captureLinkedStepId ? "pipeline-card-capture" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => onSelect(step.id)}
              >
                <span className="pipeline-card-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="pipeline-card-title">{step.label}</span>
                <span className="pipeline-card-kind">
                  {stepKind(step)}
                  {step.id === captureLinkedStepId ? " · capture linked" : ""}
                </span>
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
  captured,
  onSelect,
}: {
  step: PipelineStep
  selected: boolean
  captured: boolean
  onSelect(id: string): void
}) {
  return (
    <button
      type="button"
      className={[
        "timeline-row",
        selected ? "timeline-row-selected" : "",
        captured ? "timeline-row-capture" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={() => onSelect(step.id)}
    >
      <span className="timeline-index">{String(step.index + 1).padStart(2, "0")}</span>
      <span className="timeline-dot" aria-hidden="true" />
      <span className="timeline-label">{step.label}</span>
      <span className="timeline-kind">
        {stepKind(step)}
        {captured ? " · capture linked" : ""}
      </span>
    </button>
  )
}

function stepKind(step: PipelineStep): string {
  if (step.kind === "component") return "capability"
  if (step.kind === "interface") return "interface"

  return step.kindLabel.toLowerCase()
}
