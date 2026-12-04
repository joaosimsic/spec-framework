import type { WorkbenchSystemNode } from "../../../types"
import { MapVisibility } from "./map-visibility"
import type { MapSceneMode, MapSceneNode, PlacedCluster } from "./types"

const NODE_RADII: Record<string, number> = {
  component: 8,
  interface: 7,
  data_store: 7,
  external_system: 6.5,
}

export class MapNodeLayout {
  static place(
    clusters: PlacedCluster[],
    nodeById: Map<string, WorkbenchSystemNode>,
    memberIds: Map<string, string[]>,
    mode: MapSceneMode,
    selectedNodeId: string | null,
    zoom = 1,
    contentScale = 1,
  ): MapSceneNode[] {
    const orbitScale = mode === "overview" ? MapVisibility.nodeOrbitScale(zoom) : 1

    return clusters.flatMap((cluster) =>
      MapNodeLayout.clusterNodes(
        cluster,
        nodeById,
        memberIds.get(cluster.id) ?? [],
        mode === "focus" ? selectedNodeId : null,
        orbitScale,
        contentScale,
      ),
    )
  }

  private static clusterNodes(
    cluster: PlacedCluster,
    nodeById: Map<string, WorkbenchSystemNode>,
    memberIds: string[],
    focusedNodeId: string | null,
    orbitScale: number,
    contentScale: number,
  ): MapSceneNode[] {
    const ordered = memberIds
      .map((id) => nodeById.get(id))
      .filter((node): node is WorkbenchSystemNode => node !== undefined)
      .sort((left, right) => {
        if (left.id === focusedNodeId) return -1
        if (right.id === focusedNodeId) return 1

        return left.label.localeCompare(right.label)
      })
    const focused = ordered.find((node) => node.id === focusedNodeId)
    const positions = MapNodeLayout.ringPositions(
      cluster,
      ordered.length,
      cluster.radius * 0.58 * orbitScale,
      focused === undefined,
    )

    return ordered.map((node, index) => {
      const isFocused = node.id === focusedNodeId
      const position = isFocused
        ? { x: cluster.x, y: cluster.y }
        : (positions[index] ?? { x: cluster.x, y: cluster.y })

      return {
        id: node.id,
        label: node.label,
        kind: node.kind,
        kindLabel: node.kind_label,
        clusterId: cluster.id,
        x: position.x,
        y: position.y,
        radius: (isFocused ? 30 : (NODE_RADII[node.kind] ?? 7)) * contentScale,
        selected: isFocused,
        dimmed: false,
        labelRank: MapNodeLayout.rank(node.kind),
      }
    })
  }

  private static ringPositions(
    cluster: PlacedCluster,
    count: number,
    radius: number,
    useRings: boolean,
  ): Array<{ x: number; y: number }> {
    if (!useRings || count <= 10) return MapNodeLayout.positions(cluster, count, radius)
    const innerCount = Math.min(8, Math.ceil(count / 2))
    const inner = MapNodeLayout.positions(cluster, innerCount, radius * 0.62)
    const outer = MapNodeLayout.positions(cluster, count - innerCount, radius, innerCount)

    return [...inner, ...outer]
  }

  private static positions(
    cluster: PlacedCluster,
    count: number,
    radius: number,
    offsetIndex = 0,
  ): Array<{ x: number; y: number }> {
    const step = count === 0 ? 0 : (Math.PI * 2) / (count + offsetIndex)

    return Array.from({ length: count }, (_, index) => {
      const angle = -Math.PI / 2 + step * (index + offsetIndex)

      return { x: cluster.x + Math.cos(angle) * radius, y: cluster.y + Math.sin(angle) * radius }
    })
  }

  private static rank(kind: string): number {
    if (kind === "component") return 0
    if (kind === "interface") return 1
    if (kind === "data_store") return 2

    return 3
  }
}
