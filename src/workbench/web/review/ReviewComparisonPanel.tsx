import type { ApiFailure } from "../api"
import { ActionButton } from "../components/ActionButton"
import { ComparisonPresentation } from "../lib/comparison-presentation"
import type { WorkbenchSnapshotComparison } from "../../types"

export function ReviewComparisonPanel({
  baseLabel,
  comparison,
  loading,
  failure,
  onRetry,
}: {
  baseLabel: string
  comparison: WorkbenchSnapshotComparison | null
  loading: boolean
  failure: ApiFailure | null
  onRetry(): void
}) {
  if (loading) {
    return (
      <section className="review-comparison-panel" aria-label="Snapshot comparison">
        <p className="review-runtime-note" role="status">
          Comparing with {baseLabel}.
        </p>
      </section>
    )
  }
  if (failure !== null) {
    return (
      <section className="review-comparison-panel review-comparison-panel-error" role="alert">
        <div className="review-comparison-heading">
          <div>
            <span className="card-label">Snapshot comparison</span>
            <h2>Comparison unavailable</h2>
          </div>
          <ActionButton onClick={onRetry}>Retry</ActionButton>
        </div>
        <p>{failure.message}</p>
      </section>
    )
  }
  if (comparison === null) return null

  const summary = ComparisonPresentation.summary(comparison)
  const rows = ComparisonPresentation.findingRows(comparison)
  const changedIds = summary.impact.flatMap((row) => [
    ...row.ids.added.map((id) => `${row.label} added: ${id}`),
    ...row.ids.removed.map((id) => `${row.label} removed: ${id}`),
    ...row.ids.changed.map((id) => `${row.label} changed: ${id}`),
  ])
  const evidenceReferences = rows.flatMap((row) =>
    row.evidence.flatMap((item) =>
      item.reference === null ? [] : [`${row.title}: ${item.reference}`],
    ),
  )

  return (
    <section className="review-comparison-panel" aria-label="Snapshot comparison">
      <header className="review-comparison-heading">
        <div>
          <span className="card-label">Snapshot comparison</span>
          <h2>Changes since {baseLabel}</h2>
        </div>
        <span className="review-comparison-status">
          {summary.hasChanges ? "Differences found" : "No differences found"}
        </span>
      </header>
      <div className="review-comparison-chips" aria-label="Finding changes">
        <span className="review-change-chip review-change-new">New {summary.findings.new}</span>
        <span className="review-change-chip review-change-changed">
          Changed {summary.findings.changed}
        </span>
        <span className="review-change-chip review-change-persisted">
          Persisted {summary.findings.persisted}
        </span>
        <span className="review-change-chip review-change-resolved">
          Resolved {summary.findings.resolved}
        </span>
      </div>
      <div className="review-impact-grid" aria-label="Boundary and lineage changes">
        {summary.impact.map((row) => (
          <div key={row.label} className="review-impact-card">
            <span>{row.label}</span>
            <strong>
              {row.added + row.removed + row.changed === 0
                ? "No changes"
                : `${row.added} added · ${row.removed} removed · ${row.changed} changed`}
            </strong>
          </div>
        ))}
      </div>
      {summary.hasChanges ? null : (
        <p className="review-comparison-empty">
          Findings, boundaries, and lineage paths match the base snapshot.
        </p>
      )}
      {rows.length === 0 ? null : (
        <div className="review-comparison-findings">
          <h3>Finding changes</h3>
          <ul className="review-comparison-list">
            {rows.map((row) => (
              <li key={row.id} className="review-comparison-row">
                <div className="review-comparison-row-head">
                  <span className={`review-change-chip review-change-${row.change}`}>
                    {row.changeLabel}
                  </span>
                  <strong>{row.title}</strong>
                  <span className="review-comparison-confidence">{row.evidenceLabel}</span>
                </div>
                <p>{row.note}</p>
                {row.evidence.length === 0 ? null : (
                  <ul className="review-comparison-evidence">
                    {row.evidence.map((item, index) => (
                      <li
                        key={`${item.change}-${item.detail}-${index}`}
                        className={`review-comparison-evidence-${item.change}`}
                      >
                        <span>{item.label}</span>
                        <code>{item.detail}</code>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {changedIds.length === 0 && rows.length === 0 && evidenceReferences.length === 0 ? null : (
        <details className="finding-details">
          <summary>Technical details</summary>
          <dl>
            {rows.length === 0 ? null : (
              <>
                <dt>Finding IDs</dt>
                <dd>{rows.map((row) => row.id).join(", ")}</dd>
              </>
            )}
            {evidenceReferences.length === 0 ? null : (
              <>
                <dt>Evidence references</dt>
                <dd>{evidenceReferences.join(", ")}</dd>
              </>
            )}
            {changedIds.length === 0 ? null : (
              <>
                <dt>Boundary and lineage changes</dt>
                <dd>{changedIds.join(", ")}</dd>
              </>
            )}
          </dl>
        </details>
      )}
    </section>
  )
}
