import { useCallback, useEffect, useRef, useState } from "react"
import type { WorkbenchSession } from "../types"
import type { WorkbenchCaptureInput, WorkbenchCaptureSessionDetail } from "../types"
import {
  describeFailure,
  getCaptureSession,
  issueCaptureLaunchToken,
  launchCaptureSession,
  promoteCaptureSession,
  sendCaptureInput,
  stopCaptureSession,
  type ApiFailure,
} from "./api"
import { ActionButton } from "./components/ActionButton"
import { EmptyState, FailureState, LoadingState, StaleBanner } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { RunModel, type RunSelection } from "./lib/run-model"
import { RunScenarioPanel } from "./run/RunScenarioPanel"
import { RunSessionPanel } from "./run/RunSessionPanel"
import type { RunDataState } from "./state/run-data"

export function RunSurface({
  data,
  session,
  selection,
  onSelection,
  onAnalyze,
  analyzing,
  onStatus,
  onError,
}: {
  data: RunDataState
  session: WorkbenchSession
  selection: RunSelection | null
  onSelection(selection: RunSelection): void
  onAnalyze(): void
  analyzing: boolean
  onStatus(message: string): void
  onError(message: string): void
}) {
  const projectId = session.project_id
  const resolved = RunModel.resolve(data.scenarios, data.sessions, selection)
  const selectedSessionId = resolved.session?.id ?? null
  const selectedRef = useRef<string | null>(selectedSessionId)
  selectedRef.current = selectedSessionId
  const [detail, setDetail] = useState<WorkbenchCaptureSessionDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailFailure, setDetailFailure] = useState<ApiFailure | null>(null)
  const [launching, setLaunching] = useState(false)
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [promoting, setPromoting] = useState(false)

  const fetchDetail = useCallback(async (sessionId: string, silent = false): Promise<void> => {
    if (!silent) setDetailLoading(true)
    const [loaded, failure] = await getCaptureSession(sessionId)
    if (selectedRef.current !== sessionId) return
    setDetail(loaded)
    setDetailFailure(failure)
    if (!silent) setDetailLoading(false)
  }, [])

  useEffect(() => {
    setDetail(null)
    setDetailFailure(null)
    if (selectedSessionId === null) {
      setDetailLoading(false)
      return
    }
    void fetchDetail(selectedSessionId)
  }, [selectedSessionId, fetchDetail])

  const hasActiveSession =
    data.sessions.some((item) => item.status === "active") ||
    (detail !== null && detail.id === selectedSessionId && detail.session?.status === "active")

  useEffect(() => {
    if (!hasActiveSession) return
    const timer = window.setInterval(() => {
      void data.reloadSessions()
      if (
        selectedSessionId !== null &&
        detail !== null &&
        detail.id === selectedSessionId &&
        detail.session?.status === "active"
      ) {
        void fetchDetail(selectedSessionId, true)
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [hasActiveSession, selectedSessionId, detail, data.reloadSessions, fetchDetail])

  async function refreshAll(): Promise<void> {
    await Promise.all([
      data.reloadScenarios(),
      data.reloadSessions(),
      selectedSessionId === null ? Promise.resolve() : fetchDetail(selectedSessionId, true),
    ])
  }

  async function launch(scenarioId: string): Promise<boolean> {
    if (projectId === null) {
      onError("No project is registered for this workspace.")
      return false
    }
    setLaunching(true)
    const [grant, grantError] = await issueCaptureLaunchToken(projectId, scenarioId)
    if (grantError !== null || grant === null) {
      setLaunching(false)
      onError(describeFailure(grantError))
      return false
    }
    const [receipt, launchError] = await launchCaptureSession(projectId, scenarioId, grant.token)
    setLaunching(false)
    if (launchError !== null || receipt === null) {
      onError(describeFailure(launchError))
      await data.reloadSessions()
      return false
    }
    onStatus("Capture session started.")
    onSelection({ kind: "session", id: receipt.id })
    await data.reloadSessions()
    return true
  }

  async function send(sessionId: string, input: WorkbenchCaptureInput): Promise<boolean> {
    setSending(true)
    const [observation, failure] = await sendCaptureInput(sessionId, input)
    setSending(false)
    if (failure !== null || observation === null) {
      onError(describeFailure(failure))
      await Promise.all([data.reloadSessions(), fetchDetail(sessionId, true)])
      return false
    }
    onStatus(`Input recorded: ${observation.input.summary}.`)
    await Promise.all([data.reloadSessions(), fetchDetail(sessionId, true)])
    return true
  }

  async function stop(sessionId: string): Promise<boolean> {
    setStopping(true)
    const [, failure] = await stopCaptureSession(sessionId)
    setStopping(false)
    if (failure !== null) {
      onError(describeFailure(failure))
      await Promise.all([data.reloadSessions(), fetchDetail(sessionId, true)])
      return false
    }
    onStatus("Capture session stopped.")
    await Promise.all([data.reloadSessions(), fetchDetail(sessionId, true)])
    return true
  }

  async function promote(sessionId: string): Promise<boolean> {
    setPromoting(true)
    const [promoted, failure] = await promoteCaptureSession(sessionId)
    setPromoting(false)
    if (failure !== null || promoted === null) {
      onError(describeFailure(failure))
      await Promise.all([data.reloadSessions(), fetchDetail(sessionId, true)])
      return false
    }
    onStatus("Capture session promoted to a replayable scenario.")
    await Promise.all([data.reloadSessions(), fetchDetail(sessionId, true)])
    return true
  }

  const matchingDetail = detail !== null && detail.id === selectedSessionId ? detail : null
  const initialLoading =
    (data.scenariosLoading && data.scenarios.length === 0) ||
    (data.sessionsLoading &&
      data.sessions.length === 0 &&
      data.scenarios.length === 0 &&
      data.sessionsFailure === null)

  return (
    <div className="surface run-surface">
      <TopBar
        title="Run"
        actions={
          <>
            <ActionButton onClick={() => void refreshAll()}>Refresh</ActionButton>
            <AnalyzeButton running={analyzing} onClick={onAnalyze} />
          </>
        }
      />
      <StaleBanner stale={session.stale} />
      <main id="main" className="surface-main run-main">
        {data.scenariosFailure !== null && data.scenarios.length === 0 ? (
          <FailureState
            title="Runtime capture unavailable"
            failure={data.scenariosFailure}
            onRetry={() => void data.reloadScenarios()}
          />
        ) : initialLoading ? (
          <LoadingState label="Loading capture scenarios." />
        ) : (
          <>
            {data.sessionsFailure === null ? null : (
              <div className="run-warning" role="alert">
                <strong>Captured sessions could not be loaded.</strong>
                <p>{describeFailure(data.sessionsFailure)}</p>
                <div className="run-confirm-actions">
                  <ActionButton onClick={() => void data.reloadSessions()}>Retry</ActionButton>
                </div>
              </div>
            )}
            <div className="run-layout">
              <section className="run-column" aria-label="Scenario">
                {resolved.scenario === null ? (
                  resolved.session === null ? (
                    <EmptyState title="No runnable scenarios">
                      Declare a start scenario in spec-framework.json runtime scenarios to launch it
                      here.
                    </EmptyState>
                  ) : (
                    <article className="run-card">
                      <header className="run-header">
                        <div>
                          <span className="card-label">Scenario</span>
                          <h2 className="run-title">Undeclared scenario</h2>
                        </div>
                      </header>
                      <p className="run-note">
                        The scenario declaration for this capture is unavailable. Existing
                        observations stay readable, but new inputs and promotion are unavailable.
                      </p>
                    </article>
                  )
                ) : (
                  <RunScenarioPanel
                    key={resolved.scenario.id}
                    scenario={resolved.scenario}
                    sessions={data.sessions}
                    hasSnapshot={session.snapshot_id !== null}
                    launching={launching}
                    onLaunch={launch}
                  />
                )}
              </section>
              <section className="run-column" aria-label="Capture session">
                {resolved.session === null ? (
                  <article className="run-card run-session-empty">
                    <h2 className="card-label">Capture session</h2>
                    <p className="run-note">
                      Launch a scenario or select a captured session to inspect its observations.
                    </p>
                  </article>
                ) : (
                  <RunSessionPanel
                    key={resolved.session.id}
                    summary={resolved.session}
                    detail={matchingDetail}
                    loading={detailLoading && matchingDetail === null}
                    failure={detailFailure}
                    scenario={resolved.scenario}
                    sending={sending}
                    stopping={stopping}
                    promoting={promoting}
                    onSend={(input) => send(resolved.session?.id ?? "", input)}
                    onStop={() => stop(resolved.session?.id ?? "")}
                    onPromote={() => promote(resolved.session?.id ?? "")}
                    onRetry={() => {
                      if (selectedSessionId !== null) void fetchDetail(selectedSessionId)
                    }}
                  />
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
