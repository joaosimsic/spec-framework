import type { WorkbenchChecklistRunDetail } from "../../types"
import { ActionButton } from "../components/ActionButton"
import { EmptyState, FailureState, LoadingState } from "../components/States"
import { TopBar } from "../components/TopBar"
import type { ChecklistDataState } from "../state/checklist-data"

const PHASES = ["triage", "implement", "gate", "review", "commit"] as const

export function ChecklistSurface({ data }: { data: ChecklistDataState }) {
  const detail = data.detail
  if (data.failure !== null && detail === null) {
    return (
      <div className="surface">
        <TopBar title="Checklist" />
        <main id="main" className="surface-main checklist-main">
          <FailureState
            title="Checklist unavailable"
            failure={data.failure}
            onRetry={() => void data.refresh()}
          />
        </main>
      </div>
    )
  }
  if (detail === null) {
    return (
      <div className="surface">
        <TopBar title="Checklist" />
        <main id="main" className="surface-main checklist-main">
          {data.loading ? (
            <LoadingState label="Loading checklist run." />
          ) : (
            <EmptyState
              title="No checklist run selected"
              action={{
                label: data.busy ? "Starting" : "Start run",
                onClick: () => void data.start(),
              }}
            >
              Start an attached run here, or run <code>bun run checklist</code> in a terminal.
            </EmptyState>
          )}
        </main>
      </div>
    )
  }
  const run = detail.run
  const active = run.status === "running" || run.status === "waiting"
  const current = run.current
  const blocked = run.blocked
  const accepted = run.accepted
  const phaseIndex =
    current === null || current.phase === "retry" ? -1 : PHASES.indexOf(current.phase)
  const activeLog = detail.log_tail

  return (
    <div className="surface">
      <TopBar
        title="Checklist"
        subtitle={`${run.run_id} · ${run.branch}`}
        actions={
          <>
            <span className={`checklist-status checklist-status-${run.status}`}>{run.status}</span>
            {active ? (
              <ActionButton
                variant="secondary"
                disabled={data.busy}
                onClick={() => void data.attach(run.run_id)}
              >
                Attach run
              </ActionButton>
            ) : null}
            <ActionButton
              variant="secondary"
              disabled={!active || data.busy}
              onClick={() => void data.cancel(run.run_id)}
            >
              {active ? "Cancel run" : "Stopped"}
            </ActionButton>
          </>
        }
      />
      <main id="main" className="surface-main checklist-main">
        {data.failure === null ? null : (
          <div role="alert" className="checklist-card checklist-error">
            {data.failure.message}
          </div>
        )}
        <section className="checklist-overview" aria-label="Run overview">
          <div className="checklist-metric">
            <span>Accepted</span>
            <strong>
              {accepted.length}/{detail.items.length || accepted.length + blocked.length}
            </strong>
          </div>
          <div className="checklist-metric">
            <span>Blocked</span>
            <strong>{blocked.length}</strong>
          </div>
          <div className="checklist-metric">
            <span>Active role</span>
            <strong>
              {detail.active_role === null
                ? "none"
                : `${detail.active_role.agent.replace("spec-checklist-", "")} · pid ${detail.active_role.pid}`}
            </strong>
          </div>
          <div className="checklist-message">
            <span>Status</span>
            <p>{run.message}</p>
          </div>
        </section>

        <div className="checklist-grid">
          <section className="checklist-card checklist-focus" aria-label="Current item">
            {current === null ? (
              <div className="checklist-idle">
                <h2>{run.status === "waiting" ? "Waiting for work" : "No active item"}</h2>
                <p>{run.message}</p>
              </div>
            ) : (
              <>
                <div className="checklist-card-heading">
                  <div>
                    <span className="checklist-eyebrow">Current item</span>
                    <h2>
                      <span className="checklist-item-id">{current.id}</span> {current.title}
                    </h2>
                  </div>
                  <span className="checklist-attempt">
                    attempt {current.attempt} · window {current.worker_windows} · stalls{" "}
                    {current.worker_stalls}
                  </span>
                </div>
                <ol className="checklist-stepper" aria-label="Item phases">
                  {PHASES.map((phase, index) => (
                    <li
                      key={phase}
                      className={
                        index === phaseIndex
                          ? "checklist-step checklist-step-active"
                          : index < phaseIndex ||
                              (current.phase === "retry" && phase === "implement")
                            ? "checklist-step checklist-step-done"
                            : "checklist-step"
                      }
                    >
                      <span>
                        {phase === "implement" && current.phase === "retry" ? "retry" : phase}
                      </span>
                    </li>
                  ))}
                </ol>
                {current.defects.length === 0 ? null : (
                  <div className="checklist-defects">
                    <span>Defects carried into the next attempt</span>
                    <ul>
                      {current.defects.map((defect, index) => (
                        <li key={`${index}-${defect}`}>{defect}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <Artifacts detail={detail} />
              </>
            )}
          </section>

          <section className="checklist-card" aria-label="Checklist items">
            <div className="checklist-card-heading">
              <h2>Checklist board</h2>
              <span className="checklist-count">{detail.items.length} items</span>
            </div>
            <ul className="checklist-board">
              {detail.items.map((item) => (
                <li key={item.hash} className={`checklist-board-row checklist-board-${item.state}`}>
                  <span className={`checklist-mark checklist-mark-${item.state}`}>
                    {item.state === "accepted"
                      ? "✓"
                      : item.state === "blocked"
                        ? "!"
                        : item.state === "active"
                          ? "▶"
                          : "·"}
                  </span>
                  <span className="checklist-board-id">{item.id}</span>
                  <span className="checklist-board-title">{item.title}</span>
                  <span className="checklist-board-state">{item.state}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="checklist-grid">
          <section className="checklist-card" aria-label="Live timeline">
            <div className="checklist-card-heading">
              <h2>Live timeline</h2>
              <span className="checklist-count">{detail.events.length} events</span>
            </div>
            <ol className="checklist-timeline">
              {[...detail.events].reverse().map((event, index) => (
                <li key={`${event.at}-${index}`}>
                  <time>{event.at.slice(11, 19)}</time>
                  <span className="checklist-event-kind">{event.kind}</span>
                  <span>{event.message}</span>
                </li>
              ))}
            </ol>
          </section>

          <section className="checklist-card" aria-label="Live output">
            <div className="checklist-card-heading">
              <h2>Live output</h2>
              <span className="checklist-count">{activeLog?.name ?? "no log yet"}</span>
            </div>
            <pre className="checklist-log">
              {activeLog?.text ?? "Role output appears here when a process starts."}
            </pre>
          </section>
        </div>

        <div className="checklist-grid">
          <section className="checklist-card" aria-label="Accepted commits">
            <div className="checklist-card-heading">
              <h2>Accepted commits</h2>
              <span className="checklist-count">{accepted.length}</span>
            </div>
            {accepted.length === 0 ? (
              <p className="checklist-muted">No accepted items yet.</p>
            ) : (
              <ul className="checklist-accepted">
                {accepted.map((item) => (
                  <li key={item.id}>
                    <span className="checklist-item-id">{item.id}</span>
                    <span>{item.title}</span>
                    <code title={item.commit}>{item.commit.slice(0, 10)}</code>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="checklist-card" aria-label="Blocked items">
            <div className="checklist-card-heading">
              <h2>Blocked</h2>
              <span className="checklist-count">{blocked.length}</span>
            </div>
            {blocked.length === 0 ? (
              <p className="checklist-muted">Nothing blocked.</p>
            ) : (
              <ul className="checklist-blocked">
                {blocked.map((item) => (
                  <li key={item.hash}>
                    <div className="checklist-blocked-heading">
                      <strong>
                        <span className="checklist-item-id">{item.id}</span> {item.title}
                      </strong>
                      <ActionButton
                        variant="secondary"
                        disabled={data.busy}
                        onClick={() => void data.unblock(run.run_id, item.id)}
                      >
                        Unblock
                      </ActionButton>
                    </div>
                    <p>{item.reason}</p>
                    <span className="checklist-attempt">
                      attempts {item.attempts} ·{" "}
                      {item.needs_human ? "needs human decision" : "automatic block"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="checklist-card" aria-label="Uncommitted changes">
          <div className="checklist-card-heading">
            <h2>Working changes</h2>
            <span className="checklist-count">
              {detail.changes === null ? "no worktree" : `${detail.changes.paths.length} files`}
            </span>
          </div>
          {detail.changes === null ? (
            <p className="checklist-muted">No active worktree candidate.</p>
          ) : (
            <>
              <pre className="checklist-diff-stat">
                {detail.changes.diff_stat || "No diff yet."}
              </pre>
              <pre className="checklist-log checklist-diff">
                {detail.changes.diff || "No diff yet."}
              </pre>
            </>
          )}
        </section>
      </main>
    </div>
  )
}

function Artifacts({ detail }: { detail: WorkbenchChecklistRunDetail }) {
  const entries: Array<[string, unknown]> = [
    ["triage", detail.artifacts.triage],
    ["implementation", detail.artifacts.implementation],
    ["gate", detail.artifacts.gate],
    ["review", detail.artifacts.review],
  ]
  return (
    <div className="checklist-artifacts">
      {entries.map(([name, value]) => (
        <details key={name}>
          <summary>
            {name} {value === null ? "· pending" : "· recorded"}
          </summary>
          <pre>{value === null ? "No artifact yet." : JSON.stringify(value, null, 2)}</pre>
        </details>
      ))}
    </div>
  )
}
