import type { PlacedCluster } from "./scene/types"

export function ClusterShell({ cluster, selected }: { cluster: PlacedCluster; selected: boolean }) {
  return (
    <g className={selected ? "map-cluster map-cluster-selected" : "map-cluster"}>
      <circle className="map-cluster-region" cx={cluster.x} cy={cluster.y} r={cluster.radius} />
    </g>
  )
}
