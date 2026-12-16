import { useEffect, useMemo, useImperativeHandle, type Ref } from "react"
import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../types"
import { useGraphViewport } from "../views/graph/useGraphViewport"
import { MapOverlays } from "./MapOverlays"
import { MapSceneCanvas } from "./MapSceneCanvas"
import { MAP_HEIGHT, MAP_WIDTH } from "./scene/map-layout"
import { MapSceneBuilder } from "./scene/map-scene"
import { MAP_TEXT_SIZE } from "./scene/map-typography"
import type { MapFilterCategory } from "./scene/types"
import type { MapBoundaryModel } from "./scene/map-boundary-model"

export interface MapCanvasHandle {
  zoomIn(): void
  zoomOut(): void
  fit(): void
  resetZoom(): void
}

export function MapCanvas({
  nodes,
  edges,
  selectedId,
  warningIds,
  observedIds,
  categories,
  boundary,
  variant,
  onSelect,
  onOpen,
  onZoomChange,
  ref,
}: {
  nodes: WorkbenchSystemNode[]
  edges: WorkbenchSystemEdge[]
  selectedId: string | null
  warningIds: Set<string>
  observedIds: Set<string>
  categories: Set<MapFilterCategory>
  boundary: MapBoundaryModel
  variant: "map" | "node"
  onSelect(id: string): void
  onOpen(id: string): void
  onZoomChange(zoom: number): void
  ref?: Ref<MapCanvasHandle>
}) {
  const graph = useGraphViewport(MAP_WIDTH, MAP_HEIGHT, 1)
  const zoom = graph.viewport.zoom
  const scene = useMemo(
    () => MapSceneBuilder.build(nodes, edges, selectedId, categories, zoom, boundary),
    [nodes, edges, selectedId, categories, zoom, boundary],
  )
  useImperativeHandle(ref, () => ({
    zoomIn: graph.zoomIn,
    zoomOut: graph.zoomOut,
    fit: graph.reset,
    resetZoom: graph.reset,
  }))
  useEffect(() => {
    onZoomChange(zoom)
  }, [zoom, onZoomChange])

  return (
    <div className={variant === "node" ? "map-canvas map-canvas-node" : "map-canvas"}>
      <MapSceneCanvas
        scene={scene}
        warningIds={warningIds}
        observedIds={observedIds}
        graph={graph}
        labelSize={variant === "node" ? MAP_TEXT_SIZE.focusedNode : MAP_TEXT_SIZE.node}
        onSelect={onSelect}
        onOpen={onOpen}
      />
      <MapOverlays
        breadcrumb={breadcrumbFor(scene, selectedId)}
        zoom={zoom}
        hiddenClusterCount={scene.hiddenClusterCount}
      />
    </div>
  )
}

function breadcrumbFor(
  scene: ReturnType<typeof MapSceneBuilder.build>,
  selectedId: string | null,
): string[] {
  if (selectedId === null || scene.selectedClusterId === null) return ["System", "Overview"]
  const cluster = scene.clusters.find((item) => item.id === scene.selectedClusterId)
  if (cluster === undefined) return ["System", "Overview"]
  if (scene.selectedNodeId === null) return ["System", cluster.label]

  return [
    "System",
    cluster.label,
    scene.sceneNodes.find((node) => node.id === selectedId)?.label ?? selectedId,
  ]
}
