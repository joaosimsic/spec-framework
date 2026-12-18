import { useState } from "react"
import type {
  WorkbenchCaptureInput,
  WorkbenchCaptureScenario,
  WorkbenchCaptureSessionDetail,
  WorkbenchCaptureSessionSummary,
} from "../../types"
import type { ApiFailure } from "../api"
import { ActionButton } from "../components/ActionButton"
import { LoadingState } from "../components/States"
import { RunModel } from "../lib/run-model"
import { RunComposer } from "./RunComposer"

export function RunSessionPanel({
  summary,
  detail,
  loading,
  failure,
  scenario,
  sending,
  stopping,
  promoting,
  onSend,
  onStop,
  onPromote,
  onRetry,
}: {
  summary: WorkbenchCaptureSessionSummary
  detail: WorkbenchCaptureSessionDetail | null
  loading: boolean
  failure: ApiFailure | null
  scenario: WorkbenchCaptureScenario | null
  sending: boolean
  stopping: boolean
  promoting: boolean
  onSend(input: WorkbenchCaptureInput): Promise<boolean>
  onStop(): Promise<boolean>
  onPromote(): Promise<boolean>
  onRetry(): void
}) {
  const [stopConfirmed, setStopConfirmed] = useState(false)
  const [promoteConfirmed, setPromoteConfirmed] = useState(false)
  const status = detail?.session?.status ?? summary.status
  const integrity = detail?.integrity ?? summary.integrity
  const staleness = detail?.staleness ?? summary.staleness
  const reasons = detail?.reasons ?? summary.reasons
  const observations = detail !== null && detail.integrity === "valid" ? detail.observations : []
  const staticLinks = detail !== null && detail.integrity === "valid" ? detail.links : []
  const divergenceFindings = detail !== null && detail.integrity === "valid" ? detail.findings : []
  const stopState = RunModel.stopState(status)
  const promoteState = RunModel.promoteState(status, integrity)
  const integrityTone = RunModel.integrityTone(integrity)
  const stalenessTone = RunModel.stalenessTone(staleness)
  const binding = detail?.session?.binding ?? null

  async function stop(): Promise<void> {
    const stopped = await onStop()
    if (stopped) setStopConfirmed(false)
  }

  async function promote(): Promise<void> {
    const promoted = await onPromote()
    if (promoted) setPromoteConfirmed(false)
  }

  return (
    <div className="run-session">
      <article className="run-card">
        <header className="run-header">
          <div>
            <span className="card-label">Captured session</span>
            <h2 className="run-title">{scenario?.name ?? "Undeclared scenario"}</h2>
          </div>
          <div className="run-badges">
            <span className="run-chip">{RunModel.statusLabel(status)}</span>
            <span className={`run-chip run-chip-${integrityTone}`}>
              {RunModel.integrityLabel(integrity)}
            </span>
            <span className={`run-chip run-chip-${stalenessTone}`}>
              {RunModel.stalenessLabel(staleness)}
            </span>
          </div>
        </header>
        {loading ? <LoadingState label="Loading capture session." /> : null}
        {failure !== null && detail === null ? (
          <div className="run-warning" role="alert">
            <strong>This capture session could not be loaded.</strong>
            <p>{failure.message}</p>
            <div className="run-confirm-actions">
              <ActionButton onClick={onRetry}>Retry</ActionButton>
            </div>
          </div>
        ) : null}
        {integrity !== "valid" ? (
          <div className={integrityTone === "danger" ? "run-danger" : "run-warning"} role="alert">
            <strong>{RunModel.integrityLabel(integrity)}.</strong>
            <p>
              {integrity === "tampered"
                ? "Artifact hashes or the observation chain failed verification. Stored observations are hidden."
                : "One or more capture artifacts are missing. Stored observations are hidden."}
            </p>
            {reasons.length === 0 ? null : (
              <ul className="run-reason-list">
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        ) : staleness !== "current" ? (
          <div className="run-warning" role="status">
            <strong>{RunModel.stalenessLabel(staleness)}.</strong>
            <p>
              {staleness === "stale"
                ? "This capture was bound to an earlier analysis snapshot."
                : "The current analysis snapshot is unavailable, so capture freshness cannot be verified."}
            </p>
            {reasons.length === 0 ? null : (
              <ul className="run-reason-list">
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        <section className="run-actions" aria-label="Session actions">
          <div className="run-action-row">
            <div>
              <h3>Stop session</h3>
              <p>
                {stopState.enabled
                  ? "Stop the sandboxed process and finalize this capture."
                  : stopState.reason}
              </p>
            </div>
            {stopState.enabled ? (
              <div className="run-confirm run-confirm-inline">
                <label className="run-check">
                  <input
                    type="checkbox"
                    checked={stopConfirmed}
                    onChange={(event) => setStopConfirmed(event.target.checked)}
                  />
                  <span>I confirm stopping this session.</span>
                </label>
                <ActionButton disabled={!stopConfirmed || stopping} onClick={() => void stop()}>
                  {stopping ? "Stopping" : "Stop session"}
                </ActionButton>
              </div>
            ) : null}
          </div>
          <div className="run-action-row">
            <div>
              <h3>Promote to replay scenario</h3>
              <p>
                {promoteState.enabled
                  ? "Copy this redacted capture under scenarios/ as a replayable fixture."
                  : promoteState.reason}
              </p>
            </div>
            {promoteState.enabled ? (
              <div className="run-confirm run-confirm-inline">
                <label className="run-check">
                  <input
                    type="checkbox"
                    checked={promoteConfirmed}
                    onChange={(event) => setPromoteConfirmed(event.target.checked)}
                  />
                  <span>I confirm committing this replay scenario.</span>
                </label>
                <ActionButton
                  variant="primary"
                  disabled={!promoteConfirmed || promoting}
                  onClick={() => void promote()}
                >
                  {promoting ? "Promoting" : "Promote session"}
                </ActionButton>
              </div>
            ) : null}
          </div>
        </section>
        {binding === null ? null : (
          <details className="run-technical">
            <summary>Technical details</summary>
            <dl className="run-facts">
              <div>
                <dt>Session ID</dt>
                <dd>
                  <code>{summary.id}</code>
                </dd>
              </div>
              <div>
                <dt>Scenario ID</dt>
                <dd>
                  <code>{summary.scenario_id}</code>
                </dd>
              </div>
              <div>
                <dt>Snapshot</dt>
                <dd>
                  <code>{binding.snapshot_id}</code>
                </dd>
              </div>
              <div>
                <dt>Commit</dt>
                <dd>
                  <code>{binding.commit}</code>
                </dd>
              </div>
              <div>
                <dt>Analyzer</dt>
                <dd>
                  <code>{binding.analyzer_version}</code>
                </dd>
              </div>
              <div>
                <dt>Scenario hash</dt>
                <dd>
                  <code>{binding.scenario_hash}</code>
                </dd>
              </div>
              <div>
                <dt>Session hash</dt>
                <dd>
                  <code>{binding.session_hash}</code>
                </dd>
              </div>
            </dl>
          </details>
        )}
      </article>

      {status === "active" ? (
        <RunComposer
          key={summary.id}
          scenario={scenario}
          status={status}
          integrity={integrity}
          busy={sending}
          onSend={onSend}
        />
      ) : detail?.session === undefined || detail.session === null ? null : (
        <p className="run-note run-closed-note">
          Inputs are closed because this session is {RunModel.statusLabel(status).toLowerCase()}.
        </p>
      )}

      {detail === null || detail.integrity !== "valid" || divergenceFindings.length === 0 ? null : (
        <section className="run-card" aria-label="Runtime divergence findings">
          <div className="run-observations-header">
            <h2 className="card-label">Runtime divergence findings</h2>
            <span className="run-observations-count">
              {divergenceFindings.length} finding
              {divergenceFindings.length === 1 ? "" : "s"}
            </span>
          </div>
          <ol className="run-observation-list">
            {divergenceFindings.map((finding) => (
              <li key={finding.id}>
                <article className="run-observation">
                  <header className="run-observation-header">
                    <span className={`reader-eyebrow reader-eyebrow-${finding.severity}`}>
                      {finding.severity}
                    </span>
                    <span className="run-step-summary">{finding.title}</span>
                    <span className="run-chip">
                      {RunModel.confidenceLabel(finding.confidence)} confidence
                    </span>
                  </header>
                  <p className="run-observation-result">{finding.explanation}</p>
                  <p className="run-note">{finding.recommendation}</p>
                  {finding.unknowns.length === 0 ? null : (
                    <div className="run-marker-block">
                      <h3 className="card-label">Unknowns</h3>
                      <ul className="run-marker-list">
                        {finding.unknowns.map((unknown) => (
                          <li key={unknown}>{RunModel.unknownLabel(unknown)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              </li>
            ))}
          </ol>
        </section>
      )}

      {detail === null || detail.integrity !== "valid" ? null : (
        <section className="run-card" aria-label="Captured observations">
          <div className="run-observations-header">
            <h2 className="card-label">Observed in captured run</h2>
            <span className="run-observations-count">
              {observations.length} observation{observations.length === 1 ? "" : "s"}
            </span>
          </div>
          {observations.length === 0 ? (
            <p className="run-note">
              No observations yet. Use the console to drive the scenario and record evidence.
            </p>
          ) : (
            <ol className="run-observation-list">
              {observations.map((observation) => {
                const resultTone =
                  observation.result.status === "ok"
                    ? "ok"
                    : observation.result.status === "error"
                      ? "danger"
                      : "warning"
                const observationLinks = staticLinks.filter(
                  (link) => link.observation_id === observation.id,
                )
                const labels = [
                  ...new Set(observationLinks.flatMap((link) => RunModel.linkLabels(link))),
                ]
                return (
                  <li key={observation.id}>
                    <article
                      className="run-observation"
                      aria-label={`Observation ${observation.sequence}: ${observation.input.summary}`}
                    >
                      <header className="run-observation-header">
                        <span className="run-sequence">#{observation.sequence}</span>
                        <span className="run-chip">
                          {RunModel.adapterLabel(observation.input.adapter)}
                        </span>
                        <code className="run-observation-input">{observation.input.summary}</code>
                        <span className={`run-chip run-chip-${resultTone}`}>
                          {RunModel.resultLabel(observation.result.status)}
                        </span>
                      </header>
                      <p className="run-observation-result">{observation.result.summary}</p>
                      {labels.length === 0 ? null : (
                        <div className="run-marker-block">
                          <h3 className="card-label">Linked static evidence</h3>
                          <p className="run-marker-inline">{labels.join(" · ")}</p>
                        </div>
                      )}
                      <ol className="run-steps">
                        {observation.steps.map((step, index) => (
                          <li key={`${observation.id}-${index}`} className="run-step">
                            <div className="run-step-head">
                              <span className="run-step-kind">
                                {RunModel.stepKindLabel(step.kind)}
                              </span>
                              <span className="run-step-summary">{step.summary}</span>
                              <span
                                className={`run-chip run-chip-${step.linked ? "ok" : "warning"}`}
                              >
                                {step.linked ? "Linked" : "Unlinked"}
                              </span>
                              {step.timing_ms > 0 ? (
                                <span className="run-step-timing">{step.timing_ms} ms</span>
                              ) : null}
                            </div>
                            {step.unknown_reason === null ? null : (
                              <p className="run-step-unknown">
                                {RunModel.unknownLabel(step.unknown_reason)}
                              </p>
                            )}
                          </li>
                        ))}
                      </ol>
                      {observation.unknowns.length === 0 ? null : (
                        <div className="run-marker-block">
                          <h3 className="card-label">Unknowns</h3>
                          <ul className="run-marker-list">
                            {observation.unknowns.map((unknown) => (
                              <li key={unknown}>{RunModel.unknownLabel(unknown)}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {observation.redactions.length === 0 ? null : (
                        <div className="run-marker-block">
                          <h3 className="card-label">Redacted before saving</h3>
                          <p className="run-marker-inline">{observation.redactions.join(" · ")}</p>
                        </div>
                      )}
                      <details className="run-technical">
                        <summary>Observation details</summary>
                        <dl className="run-facts">
                          <div>
                            <dt>Observation ID</dt>
                            <dd>
                              <code>{observation.id}</code>
                            </dd>
                          </div>
                          <div>
                            <dt>Input hash</dt>
                            <dd>
                              <code>{observation.input.hash}</code>
                            </dd>
                          </div>
                          <div>
                            <dt>Basis</dt>
                            <dd>Observed in captured run</dd>
                          </div>
                          {observationLinks.map((link) => (
                            <div key={`${observation.id}-${link.ref}`}>
                              <dt>Static link</dt>
                              <dd>
                                <code>{link.ref}</code>
                                {link.flow_ids.length === 0 ? null : (
                                  <> · flows {link.flow_ids.join(", ")}</>
                                )}
                                {link.lineage_path_ids.length === 0 ? null : (
                                  <> · lineage {link.lineage_path_ids.join(", ")}</>
                                )}
                                {link.boundary_crossing_ids.length === 0 ? null : (
                                  <> · boundaries {link.boundary_crossing_ids.join(", ")}</>
                                )}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    </article>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  )
}
