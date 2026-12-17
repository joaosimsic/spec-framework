import { useEffect, useMemo, useState } from "react"
import { describeFailure, getAnalysisJob, getSession, setCsrfToken, startAnalysis } from "./api"
import { AppRail } from "./components/AppRail"
import { MapNavigator } from "./components/MapNavigator"
import { PipelineNavigator } from "./pipeline/PipelineNavigator"
import { ReviewNavigator } from "./components/ReviewNavigator"
import { EmptyState, FailureState, LoadingState } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { WorkbenchErrorBoundary } from "./components/WorkbenchErrorBoundary"
import { PipelineModel } from "./lib/pipeline-model"
import { ReviewQueueModel } from "./lib/review-queue"
import type { ReviewSelection } from "./lib/review-types"
import { MapSurface } from "./MapSurface"
import { MapBoundaryModel } from "./map/scene/map-boundary-model"
import { PipelineSurface } from "./pipeline/PipelineSurface"
import { ReviewSurface } from "./ReviewSurface"
import { RunNavigator } from "./RunNavigator"
import { RunSurface } from "./RunSurface"
import { RunModel, type RunSelection } from "./lib/run-model"
import { WorkbenchNavigation } from "./state/navigation"
import type { MapView, WorkbenchSurface } from "./state/navigation"
import { useRunData } from "./state/run-data"
import { useRuntimeReviewFindings } from "./state/review-data"
import { useRuntimeCaptureOverlay } from "./state/capture-overlay-data"
import { useWorkbenchData } from "./state/workbench-data"
import { useChecklistData } from "./state/checklist-data"
import { ChecklistNavigator } from "./checklist/ChecklistNavigator"
import { ChecklistSurface } from "./checklist/ChecklistSurface"
import type { WorkbenchSession } from "../types"

export function App() {
  const [session, setSession] = useState<WorkbenchSession | null>(null)
  const [surface, setSurface] = useState<WorkbenchSurface>("map")
  const [mapView, setMapView] = useState<MapView>(() => WorkbenchNavigation.initialMap())
  const [reviewSelection, setReviewSelection] = useState<ReviewSelection | null>(null)
  const [pipelineSelection, setPipelineSelection] = useState<string | null>(null)
  const [runSelection, setRunSelection] = useState<RunSelection | null>(null)
  const [overlaySessionId, setOverlaySessionId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState("")
  const [analyzing, setAnalyzing] = useState(false)
  const workspace = useWorkbenchData(session?.snapshot_id ?? null)
  const checklistData = useChecklistData(surface === "checklist")
  const runData = useRunData(session?.project_id ?? null, surface === "run")
  const reviewData = useRuntimeReviewFindings(session?.project_id ?? null, surface === "review")
  const captureOverlay = useRuntimeCaptureOverlay(
    session?.project_id ?? null,
    session?.snapshot_id ?? null,
    surface === "map" || surface === "pipeline",
    overlaySessionId,
  )
  const resolvedRun = RunModel.resolve(runData.scenarios, runData.sessions, runSelection)
  const activeRunSelection: RunSelection | null =
    resolvedRun.session !== null
      ? { kind: "session", id: resolvedRun.session.id }
      : resolvedRun.scenario !== null
        ? { kind: "scenario", id: resolvedRun.scenario.id }
        : null
  const queue = useMemo(
    () =>
      workspace.data === null
        ? { proposals: [], gaps: [], findings: [] }
        : ReviewQueueModel.build(workspace.data.proposals, workspace.data.gap.findings, [
            ...workspace.data.findings,
            ...reviewData.findings,
          ]),
    [workspace.data, reviewData.findings],
  )
  const resolvedReview = ReviewQueueModel.resolveSelection(queue, reviewSelection)
  const pipelineItems = useMemo(
    () =>
      workspace.data === null
        ? []
        : PipelineModel.build(
            workspace.data.flows,
            workspace.data.entryPoints,
            workspace.data.implementation,
            workspace.data.graph.nodes,
          ),
    [workspace.data],
  )
  const resolvedPipelineId = PipelineModel.resolve(pipelineItems, pipelineSelection)?.id ?? null
  const boundary = useMemo(
    () =>
      workspace.data === null
        ? null
        : MapBoundaryModel.build({
            nodes: workspace.data.graph.nodes,
            edges: workspace.data.graph.edges,
            flows: workspace.data.flows,
            entryPoints: workspace.data.entryPoints,
          }),
    [workspace.data],
  )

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

  function openPipelineSource(path: string, line: number): void {
    setSurface("map")
    setMapView({ kind: "source", selectedId: null, path, line })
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
        {surface === "checklist" ? (
          <ChecklistNavigator
            runs={checklistData.runs}
            selectedRunId={checklistData.selectedRunId}
            busy={checklistData.busy}
            loading={checklistData.loading}
            onSelect={checklistData.select}
            onStart={() => void checklistData.start()}
          />
        ) : workspace.data === null ? (
          <NavigatorPlaceholder />
        ) : surface === "map" ? (
          <MapNavigator
            projectName={workspace.data.project.name}
            nodes={workspace.data.graph.nodes}
            files={workspace.data.implementation.files}
            boundary={
              boundary ??
              MapBoundaryModel.build({ nodes: [], edges: [], flows: [], entryPoints: [] })
            }
            selectedId={mapView.selectedId}
            onSelect={(id) => setMapView((current) => WorkbenchNavigation.selectNode(current, id))}
            onOpenNode={openNode}
            onOpenFile={openFile}
          />
        ) : surface === "pipeline" ? (
          <PipelineNavigator
            projectName={workspace.data.project.name}
            items={pipelineItems}
            selectedId={resolvedPipelineId}
            onSelect={setPipelineSelection}
          />
        ) : surface === "review" ? (
          <ReviewNavigator
            queue={queue}
            selection={resolvedReview}
            nodes={workspace.data.graph.nodes}
            design={workspace.data.design}
            onSelect={setReviewSelection}
          />
        ) : (
          <RunNavigator
            projectName={workspace.data.project.name}
            scenarios={runData.scenarios}
            sessions={runData.sessions}
            selection={activeRunSelection}
            onSelect={setRunSelection}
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
          <WorkbenchErrorBoundary
            key={`${surface}-${mapView.kind}-${resolvedReview?.id ?? ""}-${resolvedPipelineId ?? ""}-${activeRunSelection?.kind ?? ""}-${activeRunSelection?.id ?? ""}-${checklistData.selectedRunId ?? ""}`}
          >
            {surface === "checklist" ? (
              <ChecklistSurface data={checklistData} />
            ) : workspace.data === null ? (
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
                boundary={
                  boundary ??
                  MapBoundaryModel.build({ nodes: [], edges: [], flows: [], entryPoints: [] })
                }
                session={session}
                view={mapView}
                onViewChange={setMapView}
                onAnalyze={() => void analyze()}
                analyzing={analyzing}
                onStatus={setStatus}
                onError={setError}
                captureOverlay={captureOverlay.overlay}
                captureOverlayLoading={captureOverlay.loading}
                captureOverlayFailure={captureOverlay.failure}
                captureOverlaySessionId={overlaySessionId}
                onCaptureOverlaySession={setOverlaySessionId}
              />
            ) : surface === "pipeline" ? (
              <PipelineSurface
                data={workspace.data}
                session={session}
                selectedId={resolvedPipelineId}
                onAnalyze={() => void analyze()}
                analyzing={analyzing}
                onOpenSource={openPipelineSource}
                captureOverlay={captureOverlay.overlay}
                captureOverlayLoading={captureOverlay.loading}
                captureOverlayFailure={captureOverlay.failure}
                captureOverlaySessionId={overlaySessionId}
                onCaptureOverlaySession={setOverlaySessionId}
              />
            ) : surface === "review" ? (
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
                onReload={async () => {
                  await Promise.all([workspace.reload(), reviewData.reload()])
                }}
                runtimeLoading={reviewData.loading}
                runtimeFailure={reviewData.failure}
              />
            ) : (
              <RunSurface
                data={runData}
                session={session}
                selection={activeRunSelection}
                onSelection={setRunSelection}
                onAnalyze={() => void analyze()}
                analyzing={analyzing}
                onStatus={setStatus}
                onError={setError}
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
      <TopBar title="Map" actions={<AnalyzeButton running={analyzing} onClick={onAnalyze} />} />
      <main id="main" className="surface-main">
        {loading ? (
          <LoadingState label="Loading the architecture map." />
        ) : failure !== null ? (
          <FailureState failure={failure} onRetry={onRetry} />
        ) : session.snapshot_id === null ? (
          <EmptyState title="No architecture yet" action={{ label: "Analyze", onClick: onAnalyze }}>
            Run Analyze to derive capabilities, relations, and data boundaries from this repository.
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
