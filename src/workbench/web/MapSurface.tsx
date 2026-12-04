import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { fail, ok } from "../../core/result"
import { getProjectSource } from "./api"
import { ActionButton } from "./components/ActionButton"
import { EmptyState, StaleBanner } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { useApiResource } from "./components/useApiResource"
import { NodeImplementation } from "./lib/node-implementation"
import { MapCanvas, type MapCanvasHandle } from "./map/MapCanvas"
import { MapFilters } from "./map/MapFilters"
import { MAP_FILTER_CATEGORIES, MapGraphFilter } from "./map/scene/map-visibility"
import { MapStatus } from "./map/scene/map-status"
import type { MapFilterCategory } from "./map/scene/types"
import { NodeDossier } from "./node/NodeDossier"
import { SourceReader } from "./source/SourceReader"
import type { MapView } from "./state/navigation"
import { WorkbenchNavigation as Navigation } from "./state/navigation"
import type { WorkbenchData } from "./state/workbench-data"
import type { WorkbenchSession, WorkbenchSourceFile } from "../types"

export function MapSurface({
  data,
  session,
  view,
  onViewChange,
  onAnalyze,
  analyzing,
  onStatus,
  onError,
}: {
  data: WorkbenchData
  session: WorkbenchSession
  view: MapView
  onViewChange(view: MapView): void
  onAnalyze(): void
  analyzing: boolean
  onStatus(message: string): void
  onError(message: string): void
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
  const selectedId = view.selectedId
  const selectedNode = selectedId === null ? null : (nodeById.get(selectedId) ?? null)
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
  const copyPath = (path: string): void => {
    void navigator.clipboard.writeText(path).then(
      () => onStatus("Path copied."),
      () => onError("The path could not be copied."),
    )
  }
  const title = view.kind === "source" ? (view.path.split("/").pop() ?? view.path) : "Map"
  const hierarchyOnly = MAP_FILTER_CATEGORIES.every((category) => !visibleCategories.has(category))
  const mapSubtitle =
    MapStatus.selection(selectedNode, edges) ??
    (hierarchyOnly
      ? "Hierarchy only · select to reveal"
      : zoom === 1
        ? MapStatus.summary(nodes)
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
              categories={visibleCategories}
              variant="node"
              onOpen={(id) => onViewChange(Navigation.openNode(view, id))}
              onZoomChange={setZoom}
            />
          </div>
          <NodeDossier
            node={selectedNode}
            edges={edges}
            nodeById={nodeById}
            files={NodeImplementation.filesFor(selectedNode.id, data.implementation)}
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
          {nodes.length === 0 ? (
            <EmptyState
              title="No architecture yet"
              action={{ label: "Analyze", onClick: onAnalyze }}
            >
              Run Analyze to derive capabilities, relations, and boundaries from this repository.
            </EmptyState>
          ) : (
            <MapCanvas
              ref={canvasRef}
              nodes={nodes}
              edges={edges}
              selectedId={selectedId}
              warningIds={warningIds}
              categories={visibleCategories}
              variant="map"
              onOpen={(id) => onViewChange(Navigation.openNode(view, id))}
              onZoomChange={setZoom}
            />
          )}
        </main>
      )}
    </div>
  )
}

function categoryFor(kind: string): MapFilterCategory | null {
  if (kind === "component") return "capabilities"
  if (kind === "interface") return "interfaces"
  if (kind === "data_store") return "data"
  if (kind === "external_system") return "external"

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
