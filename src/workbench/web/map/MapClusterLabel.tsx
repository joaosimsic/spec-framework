import type { PlacedClusterLabel } from "./scene/map-cluster-labels"

export function ClusterLabel({ label, scale }: { label: PlacedClusterLabel; scale: number }) {
  const cluster = label.cluster
  const count = `${cluster.visibleCount}${cluster.visibleCount === cluster.nodeIds.length ? "" : `/${cluster.nodeIds.length}`} nodes · ${cluster.relationCount} rel`

  return (
    <g className="map-cluster-label" transform={`translate(${label.x} ${label.y})`}>
      <rect width={label.width} height={label.height} rx={12 * scale} />
      <circle
        cx={12 * scale}
        cy={label.height / 2}
        r={2.6 * scale}
        className={`map-cluster-dot map-cluster-dot-${cluster.colorKind}`}
      />
      <text
        x={20 * scale}
        y={label.height / 2 + 4 * scale}
        className="map-cluster-name"
        style={{ fontSize: `${10.5 * scale}px` }}
      >
        {cluster.label}
      </text>
      <text
        x={label.width - 10 * scale}
        y={label.height / 2 + 4 * scale}
        textAnchor="end"
        className="map-cluster-count"
        style={{ fontSize: `${8 * scale}px` }}
      >
        {count}
      </text>
    </g>
  )
}
