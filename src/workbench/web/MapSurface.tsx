import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react"
import { fail, ok } from "../../core/result"
import { getProjectSource } from "./api"
import { ActionButton } from "./components/ActionButton"
import { StaleBanner } from "./components/States"
import { EmptyState, FailureState } from "./components/States"
import { AnalyzeButton, TopBar } from "./components/TopBar"
import { useApiResource } from "./components/useApiResource"
import { HumanLabel } from "./lib/human-label"
import { MapGraphFilter } from "./lib/map-filter"
import { NodeImplementation } from "./lib/node-implementation"
import { MapCanvas, type MapCanvasHandle } from "./map/MapCanvas"
import { MapFilters } from "./map/MapFilters"
import { NodeDossier } from "./node/NodeDossier"
import { SourceReader } from "./source/SourceReader"
import type { MapView } from "./state/navigation"
import { WorkbenchNavigation as Navigation } from "./state/navigation"
import type { WorkbenchData } from "./state/workbench-data"
import type { WorkbenchSession, WorkbenchSourceFile } from "../types"

const INTERACTION_TYPES = new Set([
  "calls",
  "imports",
  "references",
  "inherits",
  "implements",
  "depends_on",
])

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
  const [visibleKinds, setVisibleKinds] = useState(() => MapGraphFilter.initial())
  const canvasRef = useRef<MapCanvasHandle>(null)
  const nodes = data.graph.nodes
  const edges = data.graph.edges
  const filtered = useMemo(
    () => MapGraphFilter.filter(nodes, edges, visibleKinds),
    [nodes, edges, visibleKinds],
  )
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
  const selectedSource =
    selectedId === null ? null : NodeImplementation.sourceTarget(selectedId, data.implementation)
  useEffect(() => {
    if (selectedNode === null) return
    setVisibleKinds((current) => {
      if (current.has(selectedNode.kind)) return current
      return new Set([...current, selectedNode.kind])
    })
  }, [selectedNode])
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

  const title = view.kind === "source" ? (view.path.split("/").pop() ?? view.path) : "Workbench"
  const subtitle =
    view.kind === "source" ? `${view.path} · ${source.data?.line_count ?? "…"} lines` : undefined
  const openNode = (id: string): void => onViewChange(Navigation.openNode(view, id))
  const openSource = (id: string | null, path: string, line: number | null): void =>
    onViewChange(Navigation.openSource(view, id, path, line))
  const copyPath = (path: string): void => {
    void navigator.clipboard.writeText(path).then(
      () => onStatus("Path copied."),
      () => onError("The path could not be copied."),
    )
  }

  return (
    <div className="surface">
      <TopBar
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <AnalyzeButton running={analyzing} onClick={onAnalyze} />
            {view.kind === "map" ? (
              <>
                <MapFilters
                  visibleKinds={visibleKinds}
                  onToggle={(kind) =>
                    setVisibleKinds((current) => {
                      const next = new Set(current)
                      if (next.has(kind)) next.delete(kind)
                      else next.add(kind)
                      return next
                    })
                  }
                />
                <div className="zoom-controls">
                  <button
                    type="button"
                    onClick={() => canvasRef.current?.zoomOut()}
                    aria-label="Zoom out"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => canvasRef.current?.zoomIn()}
                    aria-label="Zoom in"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="zoom-fit"
                    onClick={() => canvasRef.current?.fit()}
                  >
                    FIT
                  </button>
                </div>
              </>
            ) : null}
            {view.kind === "node" ? (
              <>
                <ActionButton onClick={() => onViewChange(Navigation.back(view))}>
                  Back to map
                </ActionButton>
                <ReadSourceButton
                  disabled={selectedSource === null}
                  onClick={() => {
                    if (selectedId === null || selectedSource === null) return
                    openSource(selectedId, selectedSource.path, selectedSource.line)
                  }}
                />
              </>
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
      <MainMapBody
        data={data}
        view={view}
        filtered={filtered}
        selectedId={selectedId}
        selectedNode={selectedNode}
        warningIds={warningIds}
        source={source}
        canvasRef={canvasRef}
        nodeById={nodeById}
        onViewChange={onViewChange}
        onOpenNode={openNode}
        onOpenSource={openSource}
        onCopyPath={copyPath}
      />
    </div>
  )
}

function MainMapBody({
  data,
  view,
  filtered,
  selectedId,
  selectedNode,
  warningIds,
  source,
  canvasRef,
  nodeById,
  onViewChange,
  onOpenNode,
  onOpenSource,
  onCopyPath,
}: {
  data: WorkbenchData
  view: MapView
  filtered: ReturnType<typeof MapGraphFilter.filter>
  selectedId: string | null
  selectedNode: WorkbenchData["graph"]["nodes"][number] | null
  warningIds: Set<string>
  source: ReturnType<typeof useApiResource<WorkbenchSourceFile | null>>
  canvasRef: RefObject<MapCanvasHandle | null>
  nodeById: Map<string, WorkbenchData["graph"]["nodes"][number]>
  onViewChange(view: MapView): void
  onOpenNode(id: string): void
  onOpenSource(id: string | null, path: string, line: number | null): void
  onCopyPath(path: string): void
}) {
  const system = data.graph.nodes.find((node) => node.kind === "system") ?? null
  const interactionCount = data.graph.edges.filter((edge) =>
    INTERACTION_TYPES.has(edge.type),
  ).length
  if (source.failure !== null && view.kind === "source") {
    return (
      <main id="main" className="surface-main">
        <FailureState failure={source.failure} onRetry={() => void source.reload()} />
      </main>
    )
  }
  if (view.kind === "node") {
    if (selectedNode === null) {
      return (
        <main id="main" className="surface-main">
          <EmptyState title="Element unavailable">
            Select another element in the navigator.
          </EmptyState>
        </main>
      )
    }
    const edges = data.graph.edges.filter(
      (edge) => edge.sourceId === selectedNode.id || edge.targetId === selectedNode.id,
    )
    return (
      <main id="main" className="surface-main node-split">
        <div className="focused-map">
          <MapCanvas
            nodes={filtered.nodes}
            edges={filtered.edges}
            selectedId={selectedId}
            warningIds={warningIds}
            focused
            variant="node"
            onSelect={(id) => onViewChange(Navigation.selectNode(view, id))}
            onOpen={onOpenNode}
          />
        </div>
        <NodeDossier
          nodeId={selectedNode.id}
          edges={edges}
          nodeById={nodeById}
          files={NodeImplementation.filesFor(selectedNode.id, data.implementation)}
          onOpenSource={(path) => onOpenSource(selectedNode.id, path, null)}
        />
      </main>
    )
  }
  if (view.kind === "source") {
    return (
      <main id="main" className="surface-main source-layout">
        <div className="pinned-map">
          <MapCanvas
            nodes={filtered.nodes}
            edges={filtered.edges}
            selectedId={selectedId}
            warningIds={warningIds}
            focused
            variant="source"
            filePath={view.path}
            onSelect={(id) => onViewChange(Navigation.selectNode(view, id))}
            onOpen={onOpenNode}
          />
        </div>
        <SourceReader
          source={source.data}
          failure={source.failure}
          loading={source.loading}
          line={view.line}
          onRetry={() => void source.reload()}
          onCopy={onCopyPath}
        />
      </main>
    )
  }

  return (
    <main id="main" className="surface-main map-main">
      {system === null ? null : (
        <div className="map-overview">
          <strong>{HumanLabel.of(system.label)}</strong>
          <p>{system.summary}</p>
          <p>
            {interactionCount} capability interaction{interactionCount === 1 ? "" : "s"} shown. Data
            stores and external systems are available from Filter.
          </p>
        </div>
      )}
      <MapCanvas
        ref={canvasRef}
        nodes={filtered.nodes}
        edges={filtered.edges}
        selectedId={selectedId}
        warningIds={warningIds}
        onSelect={(id) => onViewChange(Navigation.selectNode(view, id))}
        onOpen={onOpenNode}
      />
      {data.graph.nodes.length === 0 ? (
        <EmptyState title="No architecture yet">Run Analyze to derive the map.</EmptyState>
      ) : null}
    </main>
  )
}

function ReadSourceButton({ disabled, onClick }: { disabled: boolean; onClick(): void }) {
  return (
    <ActionButton variant="primary" disabled={disabled} onClick={onClick}>
      Read source
    </ActionButton>
  )
}
