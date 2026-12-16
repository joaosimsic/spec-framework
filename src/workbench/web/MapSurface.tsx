import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { fail, ok } from "../../core/result"
import { getProjectSource, type ApiFailure } from "./api"
import { ActionButton } from "./components/ActionButton"
import { CaptureOverlayBanner } from "./components/CaptureOverlayBanner"
import { CaptureOverlayControl } from "./components/CaptureOverlayControl"
import { EmptyState, StaleBanner } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { useApiResource } from "./components/useApiResource"
import { MapReviewEvidenceModel } from "./lib/map-review-evidence"
import { NodeImplementation } from "./lib/node-implementation"
import { CaptureOverlayModel } from "./lib/capture-overlay-model"
import { MapCanvas, type MapCanvasHandle } from "./map/MapCanvas"
import {
  BoundaryCrossingInspector,
  ExternalPointInspector,
  InterfaceInspector,
} from "./map/BoundaryInspector"
import type { MapBoundaryModel } from "./map/scene/map-boundary-model"
import { MapFilters } from "./map/MapFilters"
import { MAP_FILTER_CATEGORIES, MapGraphFilter } from "./map/scene/map-visibility"
import { MapStatus } from "./map/scene/map-status"
import type { MapFilterCategory } from "./map/scene/types"
import { NodeDossier } from "./node/NodeDossier"
import { SourceReader } from "./source/SourceReader"
import type { MapView } from "./state/navigation"
import { WorkbenchNavigation as Navigation } from "./state/navigation"
import type { WorkbenchData } from "./state/workbench-data"
import type { WorkbenchCaptureOverlay, WorkbenchSession, WorkbenchSourceFile } from "../types"

export function MapSurface({
  data,
  boundary,
  session,
  view,
  onViewChange,
  onAnalyze,
  analyzing,
  onStatus,
  onError,
  captureOverlay,
  captureOverlayLoading,
  captureOverlayFailure,
  captureOverlaySessionId,
  onCaptureOverlaySession,
}: {
  data: WorkbenchData
  boundary: MapBoundaryModel
  session: WorkbenchSession
  view: MapView
  onViewChange(view: MapView): void
  onAnalyze(): void
  analyzing: boolean
  onStatus(message: string): void
  onError(message: string): void
  captureOverlay: WorkbenchCaptureOverlay | null
  captureOverlayLoading: boolean
  captureOverlayFailure: ApiFailure | null
  captureOverlaySessionId: string | null
  onCaptureOverlaySession(sessionId: string | null): void
}) {
  const [visibleCategories, setVisibleCategories] = useState(() => MapGraphFilter.initial())
  const [zoom, setZoom] = useState(1)
  const canvasRef = useRef<MapCanvasHandle>(null)
  const nodes = data.graph.nodes
  const edges = data.graph.edges
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node] as const)), [nodes])
  const warningIds = useMemo(
    () =>
      new Set(
        data.gap.findings.flatMap((finding) =>
          finding.derived_element_id === null ? [] : [finding.derived_element_id],
        ),
      ),
    [data.gap.findings],
  )
  const observedIds = useMemo(() => CaptureOverlayModel.nodeIds(captureOverlay), [captureOverlay])
  const selectedId = view.selectedId
  const selectedNode = selectedId === null ? null : (nodeById.get(selectedId) ?? null)
  const selectedCaptureEntryPoints = useMemo(
    () =>
      selectedNode === null
        ? []
        : CaptureOverlayModel.nodeEntryPoints(captureOverlay, selectedNode.id),
    [captureOverlay, selectedNode],
  )
  const selectedReviewEvidence = useMemo(
    () =>
      selectedNode === null
        ? { crossings: [], lineagePaths: [] }
        : MapReviewEvidenceModel.build({
            nodeId: selectedNode.id,
            boundaries: data.boundaries,
            lineage: data.lineage,
            behaviors: data.behaviors,
            implementation: data.implementation,
          }),
    [selectedNode, data.boundaries, data.lineage, data.behaviors, data.implementation],
  )
  useEffect(() => {
    if (selectedNode === null) return
    const category = categoryFor(selectedNode.kind)
    if (category === null) return
    setVisibleCategories((current) =>
      current.has(category) ? current : new Set([...current, category]),
    )
  }, [selectedNode])
  const selectedSource =
    selectedId === null ? null : NodeImplementation.sourceTarget(selectedId, data.implementation)
  const selectedPoint = selectedId === null ? null : boundary.point(selectedId)
  const selectedPort = selectedId === null ? null : boundary.port(selectedId)
  const selectedInterface =
    selectedPort?.interfaceNodeId === undefined || selectedPort?.interfaceNodeId === null
      ? null
      : boundary.interface(selectedPort.id)
  const selectedBoundaryLabel = selectedPoint?.label ?? selectedPort?.label ?? null
  const closeInspector = (): void => onViewChange({ kind: "map", selectedId: null })
  const sourcePath = view.kind === "source" ? view.path : null
  const loadSource = useCallback(async () => {
    if (sourcePath === null) return ok<WorkbenchSourceFile | null>(null)
    const [source, sourceError] = await getProjectSource(data.project.id, sourcePath)
    if (sourceError !== null || source === null) {
      return fail(sourceError ?? { code: "SOURCE-NOT-FOUND", message: "Source unavailable." })
    }

    return ok<WorkbenchSourceFile | null>(source)
  }, [data.project.id, sourcePath])
  const source = useApiResource<WorkbenchSourceFile | null>(loadSource)
  const openSource = (id: string | null, path: string, line: number | null): void =>
    onViewChange(Navigation.openSource(view, id, path, line))
  const selectMap = (id: string): void => {
    onViewChange(Navigation.selectNode(view, id))
  }
  const openMap = (id: string): void => {
    const point = boundary.point(id)
    const port = boundary.port(id)
    const target = point?.primaryNodeId ?? port?.interfaceNodeId ?? null
    if (target === null) return
    onViewChange(Navigation.openNode(view, target))
  }
  const copyPath = (path: string): void => {
    void navigator.clipboard.writeText(path).then(
      () => onStatus("Path copied."),
      () => onError("The path could not be copied."),
    )
  }
  const title = view.kind === "source" ? (view.path.split("/").pop() ?? view.path) : "Map"
  const hierarchyOnly = MAP_FILTER_CATEGORIES.every((category) => !visibleCategories.has(category))
  const mapSubtitle =
    (selectedBoundaryLabel === null ? null : `${selectedBoundaryLabel} selected`) ??
    MapStatus.selection(selectedNode, edges) ??
    (hierarchyOnly
      ? "Hierarchy only · select to reveal"
      : zoom === 1
        ? MapStatus.summary(nodes, boundary.points.length)
        : MapStatus.zoom(zoom))
  const subtitle =
    view.kind === "source" ? `${view.path} · ${source.data?.line_count ?? "…"} lines` : mapSubtitle

  return (
    <div className="surface">
      <TopBar
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <AnalyzeButton running={analyzing} onClick={onAnalyze} />
            {view.kind === "map" || view.kind === "node" ? (
              <CaptureOverlayControl
                overlay={captureOverlay}
                loading={captureOverlayLoading}
                failure={captureOverlayFailure}
                selectedSessionId={captureOverlaySessionId}
                onSelect={onCaptureOverlaySession}
              />
            ) : null}
            {view.kind === "map" || view.kind === "node" ? (
              <MapFilters
                visibleCategories={visibleCategories}
                onToggle={(category) =>
                  setVisibleCategories((current) => toggleCategory(current, category))
                }
              />
            ) : null}
            {view.kind === "node" ? (
              <ActionButton
                variant="primary"
                disabled={selectedSource === null}
                onClick={() => {
                  if (selectedId === null || selectedSource === null) return
                  openSource(selectedId, selectedSource.path, selectedSource.line)
                }}
              >
                Read source
              </ActionButton>
            ) : null}
            {view.kind === "map" ? (
              <button
                type="button"
                className="button button-secondary map-fit"
                onClick={() => canvasRef.current?.fit()}
              >
                FIT
              </button>
            ) : null}
            {view.kind === "source" ? (
              <>
                <ActionButton onClick={() => onViewChange(Navigation.back(view))}>
                  {view.selectedId === null ? "Back to map" : "Back to node"}
                </ActionButton>
                <ActionButton onClick={() => copyPath(view.path)}>Copy path</ActionButton>
              </>
            ) : null}
          </>
        }
      />
      <StaleBanner stale={session.stale} />
      {view.kind === "source" ? null : (
        <CaptureOverlayBanner
          overlay={captureOverlay}
          failure={captureOverlayFailure}
          selectedSessionId={captureOverlaySessionId}
          onSelect={onCaptureOverlaySession}
        />
      )}
      {view.kind === "source" ? (
        <main id="main" className="surface-main source-main">
          <SourceReader
            source={source.data}
            failure={source.failure}
            loading={source.loading}
            line={view.line}
            onRetry={() => void source.reload()}
            onCopy={copyPath}
          />
        </main>
      ) : view.kind === "node" && selectedNode !== null ? (
        <main id="main" className="surface-main node-split">
          <div className="focused-map">
            <MapCanvas
              nodes={nodes}
              edges={edges}
              selectedId={selectedId}
              warningIds={warningIds}
              observedIds={observedIds}
              categories={visibleCategories}
              boundary={boundary}
              variant="node"
              onSelect={selectMap}
              onOpen={openMap}
              onZoomChange={setZoom}
            />
          </div>
          <NodeDossier
            node={selectedNode}
            edges={edges}
            nodeById={nodeById}
            files={NodeImplementation.filesFor(selectedNode.id, data.implementation)}
            behaviors={data.behaviors.filter(
              (behavior) =>
                behavior.owner === selectedNode.id || behavior.symbol_id === selectedNode.id,
            )}
            types={data.types.filter((definition) =>
              selectedNode.public_surface.some((name) => definition.title.endsWith(` ${name}`)),
            )}
            captureEntryPoints={selectedCaptureEntryPoints}
            reviewEvidence={selectedReviewEvidence}
            onOpenSource={(path) => {
              const target = NodeImplementation.sourceTarget(selectedNode.id, data.implementation)
              openSource(selectedNode.id, path, target?.path === path ? target.line : null)
            }}
          />
        </main>
      ) : view.kind === "node" ? (
        <main id="main" className="surface-main">
          <EmptyState title="Element unavailable">
            Select another element in the navigator.
          </EmptyState>
        </main>
      ) : (
        <main id="main" className="surface-main map-main">
          {selectedPoint === null ? null : (
            <ExternalPointInspector
              model={boundary}
              pointId={selectedPoint.id}
              projectId={data.project.id}
              onClose={closeInspector}
              onOpenSource={(file, line) =>
                onViewChange(Navigation.openSource(view, selectedPoint.primaryNodeId, file, line))
              }
              onOpenDossier={() => {
                if (selectedPoint.primaryNodeId !== null) {
                  onViewChange(Navigation.openNode(view, selectedPoint.primaryNodeId))
                }
              }}
            />
          )}
          {selectedPort === null ? null : selectedPort.pointId === null ? (
            <InterfaceInspector
              model={boundary}
              portId={selectedPort.id}
              onClose={closeInspector}
              onOpenDossier={() => {
                if (selectedInterface !== null) {
                  onViewChange(Navigation.openNode(view, selectedInterface.nodeId))
                }
              }}
            />
          ) : (
            <BoundaryCrossingInspector
              model={boundary}
              portId={selectedPort.id}
              projectId={data.project.id}
              onClose={closeInspector}
              onOpenSource={(file, line) =>
                onViewChange(Navigation.openSource(view, selectedPort.interfaceNodeId, file, line))
              }
            />
          )}
          {nodes.length === 0 ? (
            <EmptyState
              title="No architecture yet"
              action={{ label: "Analyze", onClick: onAnalyze }}
            >
              Run Analyze to derive internal capabilities, boundary interfaces, and external points
              from this repository.
            </EmptyState>
          ) : (
            <MapCanvas
              ref={canvasRef}
              nodes={nodes}
              edges={edges}
              selectedId={selectedId}
              warningIds={warningIds}
              observedIds={observedIds}
              categories={visibleCategories}
              boundary={boundary}
              variant="map"
              onSelect={selectMap}
              onOpen={openMap}
              onZoomChange={setZoom}
            />
          )}
        </main>
      )}
    </div>
  )
}

function categoryFor(kind: string): MapFilterCategory | null {
  if (kind === "component") return "internal"
  if (kind === "interface") return "interfaces"
  if (kind === "data_store" || kind === "external_system") return "external"

  return null
}

function toggleCategory(
  current: Set<MapFilterCategory>,
  category: MapFilterCategory,
): Set<MapFilterCategory> {
  const next = new Set(current)
  if (next.has(category)) next.delete(category)
  else next.add(category)

  return next
}
