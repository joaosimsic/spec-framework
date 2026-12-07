import type { MapSceneEdge, MapScenePort, PlacedCluster } from "./types"

export class MapPorts {
  static build(
    edges: MapSceneEdge[],
    clusterById: Map<string, PlacedCluster>,
    selectedClusterId: string | null,
    contentScale = 1,
  ): MapScenePort[] {
    if (selectedClusterId === null) return []
    const selected = clusterById.get(selectedClusterId)
    if (selected === undefined) return []
    const seen = new Set<string>()

    return edges.flatMap((edge) => {
      const otherId =
        edge.sourceClusterId === selectedClusterId ? edge.targetClusterId : edge.sourceClusterId
      const other = clusterById.get(otherId)
      if (other === undefined) return []
      const direction = edge.sourceClusterId === selectedClusterId ? "out" : "in"
      const key = `${otherId}:${direction}`
      if (seen.has(key)) return []
      seen.add(key)
      const angle = Math.atan2(other.y - selected.y, other.x - selected.x)

      return [
        {
          id: `port:${selectedClusterId}:${otherId}:${direction}`,
          label: MapPorts.label(other, direction),
          x: selected.x + Math.cos(angle) * (selected.radius + 24 * contentScale),
          y: selected.y + Math.sin(angle) * (selected.radius + 24 * contentScale),
          direction,
        },
      ]
    })
  }

  private static label(cluster: PlacedCluster, direction: "in" | "out"): string {
    const suffix = direction === "in" ? "IN" : "OUT"
    if (cluster.kind === "data") return "DATA OUT"
    if (cluster.kind === "external") return "EXTERNAL OUT"
    if (cluster.label === "HTTP interfaces") return `HTTP ${suffix}`
    if (cluster.label === "Application entry points") return `APP ${suffix}`
    if (cluster.label === "Command line") return `CLI ${suffix}`
    if (cluster.label === "Published interfaces") return `PUBLISHED ${suffix}`

    return `${cluster.label.toUpperCase()} ${suffix}`
  }
}
