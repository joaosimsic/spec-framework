import { useEffect, useMemo, useState } from "react"
import { describeFailure, getAnalysisJob, getSession, setCsrfToken, startAnalysis } from "./api"
import { AppRail } from "./components/AppRail"
import { MapNavigator } from "./components/MapNavigator"
import { ReviewNavigator } from "./components/ReviewNavigator"
import { EmptyState, FailureState, LoadingState } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { WorkbenchErrorBoundary } from "./components/WorkbenchErrorBoundary"
import { ReviewQueueModel } from "./lib/review"
import type { ReviewSelection } from "./lib/review"
import { MapSurface } from "./MapSurface"
import { ReviewSurface } from "./ReviewSurface"
import { WorkbenchNavigation } from "./state/navigation"
import type { MapView, WorkbenchSurface } from "./state/navigation"
import { useWorkbenchData } from "./state/workbench-data"
import type { WorkbenchSession } from "../types"

export function App() {
  const [session, setSession] = useState<WorkbenchSession | null>(null)
  const [surface, setSurface] = useState<WorkbenchSurface>("map")
  const [mapView, setMapView] = useState<MapView>(() => WorkbenchNavigation.initialMap())
  const [reviewSelection, setReviewSelection] = useState<ReviewSelection | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [analyzing, setAnalyzing] = useState(false)
  const workspace = useWorkbenchData(session?.snapshot_id ?? null)
  const queue = useMemo(
    () =>
      workspace.data === null
        ? { proposals: [], gaps: [], findings: [] }
        : ReviewQueueModel.build(
            workspace.data.proposals,
            workspace.data.gap.findings,
            workspace.data.findings,
          ),
    [workspace.data],
  )
  const resolvedReview = ReviewQueueModel.resolveSelection(queue, reviewSelection)

  useEffect(() => {
    void loadSession()
  }, [])

  async function loadSession(): Promise<void> {
    const [loaded, sessionError] = await getSession()
    if (sessionError !== null || loaded === null) {
      setError(describeFailure(sessionError))
      return
    }
    setCsrfToken(loaded.csrf_token)
    setSession(loaded)
    setError(null)
  }

  async function analyze(): Promise<void> {
    const projectId = session?.project_id ?? null
    if (projectId === null) {
      setError("No project is registered for this workspace.")
      return
    }
    setAnalyzing(true)
    setStatus("Starting analysis.")
    const [started, startError] = await startAnalysis(projectId)
    if (startError !== null || started === null) {
      setAnalyzing(false)
      setError(startError?.message ?? "Analysis did not start.")
      return
    }
    let job = started
    while (job.state === "queued" || job.state === "running") {
      setStatus(`${job.message} ${Math.round(job.progress * 100)}%`)
      await new Promise<void>((resolve) => setTimeout(resolve, 600))
      const [next, jobError] = await getAnalysisJob(job.id)
      if (jobError !== null || next === null) {
        setAnalyzing(false)
        setError(jobError?.message ?? "Analysis status is unavailable.")
        return
      }
      job = next
    }
    setAnalyzing(false)
    if (job.state !== "succeeded") {
      setError(job.error ?? `Analysis ${job.state}.`)
      return
    }
    const [loaded, sessionError] = await getSession()
    if (sessionError !== null || loaded === null) {
      setError(sessionError?.message ?? "Session could not be refreshed.")
      return
    }
    setCsrfToken(loaded.csrf_token)
    setSession(loaded)
    setStatus("Analysis complete.")
    await workspace.reload()
  }

  function openNode(id: string): void {
    setMapView((current) => WorkbenchNavigation.openNode(current, id))
  }

  function openFile(path: string): void {
    setMapView((current) => WorkbenchNavigation.openSource(current, null, path, null))
  }

  function openMapElement(id: string): void {
    setSurface("map")
    setMapView({ kind: "map", selectedId: id })
  }

  if (session === null) {
    return (
      <div className="boot-screen" role="status">
        {error === null ? (
          <LoadingState label="Loading workspace." />
        ) : (
          <FailureState
            failure={{ code: "WORKBENCH-SESSION", message: error }}
            onRetry={() => void loadSession()}
          />
        )}
      </div>
    )
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <div className="app-shell">
        <AppRail surface={surface} onChange={setSurface} />
        {workspace.data === null ? (
          <NavigatorPlaceholder />
        ) : surface === "map" ? (
          <MapNavigator
            projectName={workspace.data.project.name}
            nodes={workspace.data.graph.nodes}
            files={workspace.data.implementation.files}
            selectedId={mapView.selectedId}
            onSelect={(id) => setMapView((current) => WorkbenchNavigation.selectNode(current, id))}
            onOpenNode={openNode}
            onOpenFile={openFile}
          />
        ) : (
          <ReviewNavigator
            queue={queue}
            selection={resolvedReview}
            nodes={workspace.data.graph.nodes}
            design={workspace.data.design}
            onSelect={setReviewSelection}
          />
        )}
        <div className="workspace">
          <div aria-live="polite" aria-atomic="true" className="sr-only">
            {status}
          </div>
          {error === null ? null : (
            <div role="alert" className="error-panel">
              <p>{error}</p>
              <button type="button" onClick={() => setError(null)}>
                Dismiss
              </button>
            </div>
          )}
          <WorkbenchErrorBoundary key={`${surface}-${mapView.kind}-${resolvedReview?.id ?? ""}`}>
            {workspace.data === null ? (
              <FallbackSurface
                session={session}
                failure={workspace.failure}
                loading={workspace.loading}
                analyzing={analyzing}
                onAnalyze={() => void analyze()}
                onRetry={() => void workspace.reload()}
              />
            ) : surface === "map" ? (
              <MapSurface
                data={workspace.data}
                session={session}
                view={mapView}
                onViewChange={setMapView}
                onAnalyze={() => void analyze()}
                analyzing={analyzing}
                onStatus={setStatus}
                onError={setError}
              />
            ) : (
              <ReviewSurface
                data={workspace.data}
                session={session}
                queue={queue}
                selection={resolvedReview}
                onSelection={setReviewSelection}
                onOpenMap={openMapElement}
                onAnalyze={() => void analyze()}
                analyzing={analyzing}
                onStatus={setStatus}
                onError={setError}
                onReload={workspace.reload}
              />
            )}
          </WorkbenchErrorBoundary>
        </div>
      </div>
    </>
  )
}

function NavigatorPlaceholder() {
  return (
    <aside className="navigator" aria-label="Repository navigator">
      <div className="navigator-header">
        <h2 className="navigator-project">Workspace</h2>
      </div>
      <p className="navigator-note">Architecture appears after analysis.</p>
    </aside>
  )
}

function FallbackSurface({
  session,
  failure,
  loading,
  analyzing,
  onAnalyze,
  onRetry,
}: {
  session: WorkbenchSession
  failure: ReturnType<typeof useWorkbenchData>["failure"]
  loading: boolean
  analyzing: boolean
  onAnalyze(): void
  onRetry(): void
}) {
  return (
    <div className="surface">
      <TopBar
        title="Workbench"
        actions={<AnalyzeButton running={analyzing} onClick={onAnalyze} />}
      />
      <main id="main" className="surface-main">
        {loading ? (
          <LoadingState label="Loading the architecture map." />
        ) : failure !== null ? (
          <FailureState failure={failure} onRetry={onRetry} />
        ) : session.snapshot_id === null ? (
          <EmptyState title="No analysis yet" action={{ label: "Analyze", onClick: onAnalyze }}>
            Run Analyze to derive the architecture map.
          </EmptyState>
        ) : (
          <EmptyState title="Workspace unavailable">
            The generated snapshot could not be loaded.
          </EmptyState>
        )}
      </main>
    </div>
  )
}
