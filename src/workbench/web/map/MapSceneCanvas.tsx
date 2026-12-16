import { useMemo } from "react"
import type { GraphViewportControl } from "../views/graph/useGraphViewport"
import { HumanLabel } from "../lib/human-label"
import { ClusterLabel } from "./MapClusterLabel"
import { ClusterShell } from "./MapClusterShape"
import { SceneEdge } from "./MapEdgeShape"
import { BoundaryLayer } from "./MapBoundaryShape"
import { MapLabelEngine } from "./MapLabelEngine"
import { SceneNode } from "./MapNodeShapeView"
import { MapClusterLabelLayout } from "./scene/map-cluster-labels"
import { MAP_TEXT_SIZE } from "./scene/map-typography"
import { MapSceneViewport } from "./scene/map-viewport"
import type { MapScene, MapSceneNode } from "./scene/types"

export function MapSceneCanvas({
  scene,
  warningIds,
  observedIds,
  graph,
  labelSize,
  onSelect,
  onOpen,
}: {
  scene: MapScene
  warningIds: Set<string>
  observedIds: Set<string>
  graph: GraphViewportControl
  labelSize: number
  onSelect(id: string): void
  onOpen(id: string): void
}) {
  const labelBounds = useMemo(() => MapSceneViewport.bounds(scene), [scene])
  const labels = useMemo(() => {
    const candidates = scene.sceneNodes
      .filter((node) => !node.dimmed)
      .filter((node) => visibleLabel(node, scene))
      .map((node) => ({
        id: node.id,
        text: HumanLabel.of(node.label),
        x: node.x,
        y: node.y,
        radius: node.radius,
        selected: node.selected,
        rank: node.labelRank,
      }))

    return MapLabelEngine.place(candidates, candidates, labelBounds, scene.contentScale, labelSize)
  }, [scene, labelBounds, labelSize])
  const clusterLabels = useMemo(
    () => MapClusterLabelLayout.place(scene.clusters, labelBounds, scene.contentScale),
    [scene, labelBounds],
  )
  const view = useMemo(() => MapSceneViewport.bounds(scene), [scene])

  return (
    <svg
      ref={graph.svgRef}
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      preserveAspectRatio="xMidYMid meet"
      role="group"
      aria-label={`${scene.sceneNodes.length} elements and ${scene.sceneEdges.length} connections`}
      onPointerDown={graph.onPointerDown}
      onPointerMove={graph.onPointerMove}
      onPointerUp={graph.onPointerUp}
      onPointerCancel={graph.onPointerCancel}
    >
      <defs>
        <marker
          id="map-edge-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" className="map-edge-arrow" />
        </marker>
      </defs>
      <g transform={graph.transform}>
        <BoundaryLayer
          boundary={scene.boundary}
          scale={scene.contentScale}
          onSelect={onSelect}
          onOpen={onOpen}
        />
        {scene.clusters.map((cluster) => (
          <ClusterShell
            key={cluster.id}
            cluster={cluster}
            selected={cluster.id === scene.selectedClusterId}
          />
        ))}
        {scene.system === null ? null : (
          <g className="map-system" transform={`translate(${scene.system.x} ${scene.system.y})`}>
            <circle className="map-system-halo" r={30 * scene.contentScale} />
            <circle className="map-system-core" r={4 * scene.contentScale} />
            <text
              className="map-system-label"
              y={50 * scene.contentScale}
              style={{ fontSize: `${MAP_TEXT_SIZE.system * scene.contentScale}px` }}
            >
              {scene.system.label}
            </text>
          </g>
        )}
        {scene.sceneEdges.map((edge) => (
          <SceneEdge
            key={edge.id}
            edge={edge}
            labels={scene.labelMode === "relations"}
            scale={scene.contentScale}
          />
        ))}
        {scene.ports.map((port) => (
          <g key={port.id} className="map-port" transform={`translate(${port.x} ${port.y})`}>
            <rect
              x={-55 * scene.contentScale}
              y={-12 * scene.contentScale}
              width={110 * scene.contentScale}
              height={24 * scene.contentScale}
              rx={12 * scene.contentScale}
            />
            <text
              textAnchor="middle"
              y={4 * scene.contentScale}
              style={{ fontSize: `${MAP_TEXT_SIZE.port * scene.contentScale}px` }}
            >
              {port.label}
            </text>
          </g>
        ))}
        {scene.sceneNodes.map((node) => (
          <SceneNode
            key={node.id}
            node={node}
            warning={warningIds.has(node.id)}
            captured={observedIds.has(node.id)}
            onOpen={onOpen}
          />
        ))}
        {labels.map((label) => (
          <text
            key={`label-${label.id}`}
            className={label.selected ? "map-node-label map-node-label-selected" : "map-node-label"}
            x={label.x}
            y={label.y + labelSize * 0.92 * scene.contentScale}
            style={{ fontSize: `${labelSize * scene.contentScale}px` }}
          >
            {label.text}
          </text>
        ))}
        {clusterLabels.map((label) => (
          <ClusterLabel
            key={`cluster-label-${label.id}`}
            label={label}
            scale={scene.contentScale}
          />
        ))}
      </g>
    </svg>
  )
}

function visibleLabel(node: MapSceneNode, scene: MapScene): boolean {
  if (node.selected) return true
  if (scene.labelMode === "relations") return true
  const cluster = scene.clusters.find((item) => item.id === node.clusterId)
  if (cluster === undefined) return false
  if (scene.selectedNodeId !== null && cluster.id === scene.selectedClusterId) {
    return scene.sceneEdges.some(
      (edge) =>
        edge.kind === "relation" &&
        (edge.sourceId === scene.selectedNodeId || edge.targetId === scene.selectedNodeId) &&
        (edge.sourceId === node.id || edge.targetId === node.id),
    )
  }
  const members = scene.sceneNodes
    .filter((item) => item.clusterId === cluster.id)
    .sort(
      (left, right) => left.labelRank - right.labelRank || left.label.localeCompare(right.label),
    )
  const limit = scene.labelMode === "nodes" ? members.length : 3

  return members.slice(0, limit).some((item) => item.id === node.id)
}
