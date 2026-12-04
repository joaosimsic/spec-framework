import { MapNodeShape } from "./MapNodeShape"
import type { MapSceneNode } from "./scene/types"

export function SceneNode({
  node,
  warning,
  contentScale,
  onOpen,
}: {
  node: MapSceneNode
  warning: boolean
  contentScale: number
  onOpen(id: string): void
}) {
  return (
    <g
      transform={`translate(${node.x} ${node.y})`}
      className={[
        "map-node",
        `map-node-${node.kind}`,
        node.selected ? "map-node-selected" : "",
        node.dimmed ? "map-node-dimmed" : "",
        warning ? "map-node-warning" : "",
        MapNodeShape.dashed(node.kind) ? "map-node-dashed" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onDoubleClick={(event) => {
        event.stopPropagation()
        onOpen(node.id)
      }}
    >
      {node.selected ? (
        <circle className="map-node-halo" r={node.radius + 14 * contentScale} />
      ) : null}
      <NodeShape kind={node.kind} radius={node.radius} />
      <circle className="map-node-core" r={(node.kind === "system" ? 4 : 2.6) * contentScale} />
      <title>
        {node.label} - {node.kindLabel}
      </title>
    </g>
  )
}

function NodeShape({ kind, radius }: { kind: string; radius: number }) {
  if (MapNodeShape.diamond(kind)) {
    return (
      <rect
        className="map-node-shape"
        x={-radius}
        y={-radius}
        width={radius * 2}
        height={radius * 2}
        rx={2}
        transform="rotate(45)"
        vectorEffect="non-scaling-stroke"
      />
    )
  }

  return <circle className="map-node-shape" r={radius} vectorEffect="non-scaling-stroke" />
}
