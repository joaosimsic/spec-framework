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
            x={-14 * scale}
            y={-10 * scale}
            width={28 * scale}
            height={20 * scale}
            rx={10 * scale}
          />
          <text textAnchor="middle" y={4 * scale} style={{ fontSize: `${9 * scale}px` }}>
            {edge.count}
          </text>
        </g>
      ) : null}
      {edge.kind === "relation" && labels && edge.emphasized ? (
        <g className="map-edge-label" transform={`translate(${middleX} ${middleY})`}>
          <rect
            x={-edge.label.length * 3.6 * scale - 7 * scale}
            y={-10 * scale}
            width={(edge.label.length * 7.2 + 14) * scale}
            height={20 * scale}
            rx={10 * scale}
          />
          <text textAnchor="middle" y={4 * scale} style={{ fontSize: `${9 * scale}px` }}>
            {edge.label}
          </text>
        </g>
      ) : null}
    </g>
  )
}
