import type { WorkbenchChecklistRunSummary } from "../../types"

export function ChecklistNavigator({
  runs,
  selectedRunId,
  busy,
  loading,
  onSelect,
  onStart,
}: {
  runs: WorkbenchChecklistRunSummary[]
  selectedRunId: string | null
  busy: boolean
  loading: boolean
  onSelect(runId: string): void
  onStart(): void
}) {
  return (
    <aside className="navigator checklist-navigator" aria-label="Checklist runs">
      <div className="navigator-header">
        <div>
          <span className="navigator-eyebrow">Attached runner</span>
          <h2 className="navigator-project">Checklist</h2>
        </div>
      </div>
      <button
        type="button"
        className="button button-primary checklist-start"
        disabled={busy}
        onClick={onStart}
      >
        {busy ? "Starting" : "Start run"}
      </button>
      {loading && runs.length === 0 ? (
        <p className="navigator-note">Loading runs.</p>
      ) : runs.length === 0 ? (
        <p className="navigator-note">
          No runs yet. Start a run here or with <code>bun run checklist</code>.
        </p>
      ) : (
        <div className="checklist-run-list" role="list">
          {runs.map((run) => (
            <button
              key={run.run_id}
              type="button"
              role="listitem"
              className={
                run.run_id === selectedRunId
                  ? "checklist-run-item checklist-run-item-active"
                  : "checklist-run-item"
              }
              aria-current={run.run_id === selectedRunId ? "true" : undefined}
              onClick={() => onSelect(run.run_id)}
            >
              <span className="checklist-run-top">
                <span className={`checklist-status checklist-status-${run.status}`}>
                  {run.status}
                </span>
                <span className="checklist-run-counts">
                  {run.accepted_count} done · {run.blocked_count} blocked
                </span>
              </span>
              <strong>{run.run_id.replace("CHECK-", "")}</strong>
              <span className="checklist-run-message">
                {run.current_id === null
                  ? run.message
                  : `${run.current_id} · ${run.current_phase ?? "active"}`}
              </span>
            </button>
          ))}
        </div>
      )}
    </aside>
  )
}
