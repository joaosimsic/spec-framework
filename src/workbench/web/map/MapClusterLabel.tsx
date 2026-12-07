import type { PlacedClusterLabel } from "./scene/map-cluster-labels"
import { MAP_TEXT_SIZE } from "./scene/map-typography"

export function ClusterLabel({ label, scale }: { label: PlacedClusterLabel; scale: number }) {
  const cluster = label.cluster
  const count = `${cluster.visibleCount}${cluster.visibleCount === cluster.nodeIds.length ? "" : `/${cluster.nodeIds.length}`} nodes · ${cluster.relationCount} rel`

  return (
    <g className="map-cluster-label" transform={`translate(${label.x} ${label.y})`}>
      <rect width={label.width} height={label.height} rx={12 * scale} />
      <circle
        cx={14 * scale}
        cy={label.height / 2}
        r={2.6 * scale}
        className={`map-cluster-dot map-cluster-dot-${cluster.colorKind}`}
      />
      <text
        x={22 * scale}
        y={label.height / 2 + 4 * scale}
        className="map-cluster-name"
        style={{ fontSize: `${MAP_TEXT_SIZE.clusterName * scale}px` }}
      >
        {cluster.label}
      </text>
      <text
        x={label.width - 12 * scale}
        y={label.height / 2 + 4 * scale}
        textAnchor="end"
        className="map-cluster-count"
        style={{ fontSize: `${MAP_TEXT_SIZE.clusterCount * scale}px` }}
      >
        {count}
      </text>
    </g>
  )
}
