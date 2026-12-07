import { MAP_TEXT_SIZE } from "./scene/map-typography"
import type { MapSceneEdge } from "./scene/types"

export function SceneEdge({
  edge,
  labels,
  scale,
}: {
  edge: MapSceneEdge
  labels: boolean
  scale: number
}) {
  const middleX = (edge.sourceX + edge.targetX) / 2
  const middleY = (edge.sourceY + edge.targetY) / 2

  return (
    <g
      className={[
        "map-edge",
        `map-edge-${edge.type}`,
        `map-edge-${edge.kind}`,
        edge.emphasized ? "map-edge-emphasized" : "",
        edge.lowSignal ? "map-edge-low" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <line
        x1={edge.sourceX}
        y1={edge.sourceY}
        x2={edge.targetX}
        y2={edge.targetY}
        vectorEffect="non-scaling-stroke"
        markerEnd="url(#map-edge-arrow)"
      />
      {edge.kind === "aggregate" ? (
        <g className="map-edge-count" transform={`translate(${middleX} ${middleY})`}>
          <rect
            x={-17 * scale}
            y={-12 * scale}
            width={34 * scale}
            height={24 * scale}
            rx={12 * scale}
          />
          <text
            textAnchor="middle"
            y={4 * scale}
            style={{ fontSize: `${MAP_TEXT_SIZE.edge * scale}px` }}
          >
            {edge.count}
          </text>
        </g>
      ) : null}
      {edge.kind === "relation" && labels && edge.emphasized ? (
        <g className="map-edge-label" transform={`translate(${middleX} ${middleY})`}>
          <rect
            x={-edge.label.length * 4.8 * scale - 8 * scale}
            y={-12 * scale}
            width={(edge.label.length * 9.6 + 16) * scale}
            height={24 * scale}
            rx={12 * scale}
          />
          <text
            textAnchor="middle"
            y={4 * scale}
            style={{ fontSize: `${MAP_TEXT_SIZE.edge * scale}px` }}
          >
            {edge.label}
          </text>
        </g>
      ) : null}
    </g>
  )
}
