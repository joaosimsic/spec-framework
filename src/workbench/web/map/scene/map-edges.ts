import type { WorkbenchSystemEdge } from "../../../types"
import type { MapSceneEdge, MapSceneMode, MapSceneNode, PlacedCluster } from "./types"
import { MapPorts } from "./map-ports"
import { MapVisibility } from "./map-visibility"

const SIGNAL_TYPES = new Set(["calls", "reads", "writes", "uses_external", "implements", "exposes"])
const LOW_SIGNAL_TYPES = new Set(["imports", "references", "inherits"])

export class MapEdges {
  static build(
    edges: WorkbenchSystemEdge[],
    clusterByNodeId: Map<string, string>,
    clusters: PlacedCluster[],
    sceneNodes: MapSceneNode[],
    visibleIds: Set<string>,
    mode: MapSceneMode,
    selectedClusterId: string | null,
    selectedNodeId: string | null,
    zoom: number,
  ): { edges: MapSceneEdge[]; ports: ReturnType<typeof MapPorts.build> } {
    const clusterById = new Map(clusters.map((cluster) => [cluster.id, cluster] as const))
    const nodeById = new Map(sceneNodes.map((node) => [node.id, node] as const))
    const contentScale = MapVisibility.contentScale(zoom)
    const edgePadding = 6 * contentScale
    const relationEdges = edges.filter(
      (edge) => visibleIds.has(edge.sourceId) && visibleIds.has(edge.targetId),
    )
    const signalEdges = relationEdges.filter((edge) => MapEdges.relation(edge, zoom))
    const aggregate = MapEdges.aggregate(
      signalEdges,
      clusterByNodeId,
      clusterById,
      selectedClusterId,
      edgePadding,
    )
    if (mode === "overview") {
      if (!MapVisibility.showsInternalEdges(zoom)) return { edges: aggregate, ports: [] }
      const internal = MapEdges.internalOverview(signalEdges, nodeById, edgePadding)

      return { edges: [...internal, ...aggregate], ports: [] }
    }
    const internal = MapEdges.internal(
      signalEdges,
      clusterByNodeId,
      nodeById,
      selectedClusterId,
      selectedNodeId,
      edgePadding,
    )
    const external = aggregate.filter(
      (edge) =>
        edge.sourceClusterId === selectedClusterId || edge.targetClusterId === selectedClusterId,
    )

    return {
      edges: [...internal, ...external],
      ports: MapPorts.build(external, clusterById, selectedClusterId, contentScale),
    }
  }

  private static relation(edge: WorkbenchSystemEdge, zoom: number): boolean {
    if (SIGNAL_TYPES.has(edge.type)) return true
    if (!LOW_SIGNAL_TYPES.has(edge.type)) return false

    return MapVisibility.showsLowSignalEdges(zoom)
  }

  private static aggregate(
    edges: WorkbenchSystemEdge[],
    clusterByNodeId: Map<string, string>,
    clusterById: Map<string, PlacedCluster>,
    selectedClusterId: string | null,
    edgePadding: number,
  ): MapSceneEdge[] {
    const groups = new Map<string, { count: number; type: string }>()
    for (const edge of edges) {
      const source = clusterByNodeId.get(edge.sourceId)
      const target = clusterByNodeId.get(edge.targetId)
      if (source === undefined || target === undefined) continue
      if (source === target) continue
      if (!clusterById.has(source) || !clusterById.has(target)) continue
      const key = `${source}\u0000${target}`
      const group = groups.get(key) ?? { count: 0, type: edge.type }
      group.count++
      if (edge.type === "calls") group.type = edge.type
      groups.set(key, group)
    }

    return [...groups.entries()].flatMap(([key, group]) => {
      const [sourceClusterId, targetClusterId] = key.split("\u0000")
      if (sourceClusterId === undefined || targetClusterId === undefined) return []
      const source = clusterById.get(sourceClusterId)
      const target = clusterById.get(targetClusterId)
      if (source === undefined || target === undefined) return []
      const emphasized =
        selectedClusterId === sourceClusterId || selectedClusterId === targetClusterId

      return [
        MapEdges.edge(
          `aggregate:${key}`,
          group.type,
          "aggregate",
          group.count,
          source,
          target,
          sourceClusterId,
          targetClusterId,
          emphasized,
          [],
          edgePadding,
        ),
      ]
    })
  }

  private static internalOverview(
    edges: WorkbenchSystemEdge[],
    nodeById: Map<string, MapSceneNode>,
    edgePadding: number,
  ): MapSceneEdge[] {
    return edges.flatMap((edge) => {
      const source = nodeById.get(edge.sourceId)
      const target = nodeById.get(edge.targetId)
      if (source === undefined || target === undefined) return []
      if (source.clusterId !== target.clusterId) return []
      const result = MapEdges.edge(
        edge.id,
        edge.type,
        "relation",
        1,
        { x: source.x, y: source.y, radius: source.radius },
        { x: target.x, y: target.y, radius: target.radius },
        source.clusterId,
        target.clusterId,
        false,
        [source.id, target.id],
        edgePadding,
      )
      result.label = edge.label

      return [result]
    })
  }

  private static internal(
    edges: WorkbenchSystemEdge[],
    clusterByNodeId: Map<string, string>,
    nodeById: Map<string, MapSceneNode>,
    selectedClusterId: string | null,
    selectedNodeId: string | null,
    edgePadding: number,
  ): MapSceneEdge[] {
    return edges.flatMap((edge) => {
      const source = nodeById.get(edge.sourceId)
      const target = nodeById.get(edge.targetId)
      if (source === undefined || target === undefined) return []
      if (clusterByNodeId.get(source.id) !== selectedClusterId) return []
      if (clusterByNodeId.get(target.id) !== selectedClusterId) return []
      const emphasized =
        selectedNodeId === source.id ||
        selectedNodeId === target.id ||
        (selectedNodeId === null && selectedClusterId !== null)
      const result = MapEdges.edge(
        edge.id,
        edge.type,
        "relation",
        1,
        { x: source.x, y: source.y, radius: source.radius },
        { x: target.x, y: target.y, radius: target.radius },
        source.clusterId,
        target.clusterId,
        emphasized,
        [source.id, target.id],
        edgePadding,
      )
      result.label = edge.label

      return [result]
    })
  }

  private static edge(
    id: string,
    type: string,
    kind: MapSceneEdge["kind"],
    count: number,
    source: { x: number; y: number; radius: number },
    target: { x: number; y: number; radius: number },
    sourceClusterId: string,
    targetClusterId: string,
    emphasized: boolean,
    nodeIds: string[],
    edgePadding: number,
  ): MapSceneEdge {
    const sourcePoint = MapEdges.boundary(source, target, edgePadding)
    const targetPoint = MapEdges.boundary(target, source, edgePadding)

    return {
      id,
      type,
      label: count > 1 ? `${count}` : type,
      kind,
      sourceId: nodeIds[0] ?? `cluster:${sourceClusterId}`,
      targetId: nodeIds[1] ?? `cluster:${targetClusterId}`,
      sourceClusterId,
      targetClusterId,
      sourceX: sourcePoint.x,
      sourceY: sourcePoint.y,
      targetX: targetPoint.x,
      targetY: targetPoint.y,
      count,
      emphasized,
      lowSignal: LOW_SIGNAL_TYPES.has(type),
    }
  }

  private static boundary(
    from: { x: number; y: number; radius: number },
    toward: { x: number; y: number },
    edgePadding: number,
  ): { x: number; y: number } {
    const angle = Math.atan2(toward.y - from.y, toward.x - from.x)

    return {
      x: from.x + Math.cos(angle) * (from.radius + edgePadding),
      y: from.y + Math.sin(angle) * (from.radius + edgePadding),
    }
  }
}
