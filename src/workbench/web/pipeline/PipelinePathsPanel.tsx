import type { PipelineBoundedPath } from "../lib/pipeline-types"

export function PipelinePathsPanel({ paths }: { paths: PipelineBoundedPath[] }) {
  if (paths.length === 0) return null

  return (
    <section className="pipeline-paths-panel" aria-label="Bounded path alternatives">
      <div className="pipeline-paths-heading">
        <div>
          <span className="card-label">Branch-aware flows</span>
          <h2>Bounded path alternatives</h2>
        </div>
        <span className="pipeline-paths-count">
          {paths.length} bounded path{paths.length === 1 ? "" : "s"}
        </span>
      </div>
      <p className="pipeline-paths-note">
        Deterministic alternatives resolved for this entry point alongside the primary capability
        sequence. Depth, step, and path limits and unresolved calls stay explicit below.
      </p>
      <ol className="pipeline-paths-list">
        {paths.map((path, pathIndex) => (
          <li key={path.id} className="pipeline-paths-row">
            <span className="pipeline-paths-index">{String(pathIndex + 1).padStart(2, "0")}</span>
            <span className="pipeline-paths-steps">
              {path.steps.map((step, stepIndex) => (
                <span key={`${path.id}:${stepIndex}`} className="pipeline-paths-step">
                  {stepIndex === 0 ? null : <span className="pipeline-paths-arrow">→</span>}
                  {step.label}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
