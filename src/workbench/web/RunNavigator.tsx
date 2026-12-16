import type { WorkbenchCaptureScenario, WorkbenchCaptureSessionSummary } from "../types"
import { RunModel, type RunSelection } from "./lib/run-model"

export function RunNavigator({
  projectName,
  scenarios,
  sessions,
  selection,
  onSelect,
}: {
  projectName: string
  scenarios: WorkbenchCaptureScenario[]
  sessions: WorkbenchCaptureSessionSummary[]
  selection: RunSelection | null
  onSelect(selection: RunSelection): void
}) {
  return (
    <aside className="navigator run-navigator" aria-label="Runtime capture navigator">
      <div className="navigator-header review-header">
        <h2 className="navigator-project">{projectName}</h2>
        <p className="navigator-note">Declared scenarios and captured sessions.</p>
      </div>
      <div className="navigator-scroll review-queue">
        <section className="queue-group" aria-label="Scenarios">
          <div className="queue-heading">
            <h3>Scenarios</h3>
            <span>{scenarios.length}</span>
          </div>
          {scenarios.length === 0 ? (
            <p className="queue-empty">None declared.</p>
          ) : (
            <ul className="queue-list">
              {scenarios.map((scenario) => {
                const selected = selection?.kind === "scenario" && selection.id === scenario.id
                return (
                  <li key={scenario.id}>
                    <button
                      type="button"
                      className={selected ? "queue-row queue-row-selected" : "queue-row"}
                      aria-current={selected ? "true" : undefined}
                      onClick={() => onSelect({ kind: "scenario", id: scenario.id })}
                    >
                      <span className="queue-title">{scenario.name}</span>
                      <span className="queue-subtitle">
                        {scenario.adapters
                          .map((adapter) => RunModel.adapterLabel(adapter))
                          .join(" · ")}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        <section className="queue-group" aria-label="Captured sessions">
          <div className="queue-heading">
            <h3>Captured sessions</h3>
            <span>{sessions.length}</span>
          </div>
          {sessions.length === 0 ? (
            <p className="queue-empty">No captures yet.</p>
          ) : (
            <ul className="queue-list">
              {sessions.map((session) => {
                const selected = selection?.kind === "session" && selection.id === session.id
                return (
                  <li key={session.id}>
                    <button
                      type="button"
                      className={selected ? "queue-row queue-row-selected" : "queue-row"}
                      aria-current={selected ? "true" : undefined}
                      onClick={() => onSelect({ kind: "session", id: session.id })}
                    >
                      <span className="queue-title">
                        {RunModel.sessionTitle(session, scenarios)}
                      </span>
                      <span className="queue-subtitle">{RunModel.sessionSubtitle(session)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </aside>
  )
}
