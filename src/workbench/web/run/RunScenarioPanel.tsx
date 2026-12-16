import { useState } from "react"
import type { WorkbenchCaptureScenario, WorkbenchCaptureSessionSummary } from "../../types"
import { ActionButton } from "../components/ActionButton"
import { RunModel } from "../lib/run-model"

export function RunScenarioPanel({
  scenario,
  sessions,
  hasSnapshot,
  launching,
  onLaunch,
}: {
  scenario: WorkbenchCaptureScenario
  sessions: WorkbenchCaptureSessionSummary[]
  hasSnapshot: boolean
  launching: boolean
  onLaunch(scenarioId: string): Promise<boolean>
}) {
  const [confirmed, setConfirmed] = useState(false)
  const launch = RunModel.launchState(scenario, sessions, hasSnapshot)

  async function start(): Promise<void> {
    const started = await onLaunch(scenario.id)
    if (started) setConfirmed(false)
  }

  return (
    <article className="run-card">
      <header className="run-header">
        <div>
          <span className="card-label">Declared scenario</span>
          <h2 className="run-title">{scenario.name}</h2>
        </div>
      </header>
      <dl className="run-facts">
        <div>
          <dt>Command</dt>
          <dd>
            <code>{RunModel.formatCommand(scenario)}</code>
          </dd>
        </div>
        <div>
          <dt>Working directory</dt>
          <dd>
            <code>{scenario.cwd}</code>
          </dd>
        </div>
        <div>
          <dt>Ready when</dt>
          <dd>
            {RunModel.readinessLabel(scenario)} (timeout {scenario.readiness.timeout_ms} ms)
          </dd>
        </div>
        <div>
          <dt>Input adapters</dt>
          <dd>
            {scenario.adapters
              .map((adapter) =>
                adapter === "queue"
                  ? `${RunModel.adapterLabel(adapter)} (not supported)`
                  : RunModel.adapterLabel(adapter),
              )
              .join(" · ")}
          </dd>
        </div>
        <div>
          <dt>Network</dt>
          <dd>{RunModel.networkLabel(scenario)}</dd>
        </div>
        <div>
          <dt>Environment</dt>
          <dd>
            {scenario.env_allowlist.length === 0
              ? "No variables exposed"
              : scenario.env_allowlist.join(", ")}
          </dd>
        </div>
        <div>
          <dt>Sandbox limits</dt>
          <dd>
            {scenario.sandbox.limits.cpu} CPU · {scenario.sandbox.limits.memory_mb} MB memory ·{" "}
            {scenario.sandbox.limits.timeout_ms} ms timeout · {scenario.sandbox.filesystem}{" "}
            filesystem
          </dd>
        </div>
      </dl>
      {hasSnapshot ? null : (
        <p className="run-warning" role="status">
          Analyze this repository before launching capture so the session binds to an analysis
          snapshot.
        </p>
      )}
      {launch.enabled ? (
        <div className="run-confirm">
          <label className="run-check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>I confirm this will run the declared command in an isolated sandbox.</span>
          </label>
          <div className="run-confirm-actions">
            <ActionButton
              variant="primary"
              disabled={!confirmed || launching}
              onClick={() => void start()}
            >
              {launching ? "Launching" : "Launch capture session"}
            </ActionButton>
          </div>
        </div>
      ) : (
        <p className="run-note">{launch.reason}</p>
      )}
      <details className="run-technical">
        <summary>Technical details</summary>
        <dl className="run-facts">
          <div>
            <dt>Scenario ID</dt>
            <dd>
              <code>{scenario.id}</code>
            </dd>
          </div>
          <div>
            <dt>Stop policy</dt>
            <dd>
              <code>
                {scenario.stop.signal} after {scenario.stop.timeout_ms} ms
              </code>
            </dd>
          </div>
        </dl>
      </details>
    </article>
  )
}
