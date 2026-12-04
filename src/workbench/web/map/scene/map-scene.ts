import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"
import { MapClusters } from "./map-clusters"
import { MapEdges } from "./map-edges"
import { MAP_HEIGHT, MAP_WIDTH, MapSceneLayout } from "./map-layout"
import { MapNodeLayout } from "./map-node-layout"
import { MapGraphFilter, MapVisibility } from "./map-visibility"
import type { MapFilterCategory, MapScene, MapSceneFrame, MapSceneMode } from "./types"

export class MapSceneBuilder {
  static build(
    nodes: WorkbenchSystemNode[],
    edges: WorkbenchSystemEdge[],
    selectionId: string | null,
    categories: Set<MapFilterCategory>,
    zoom: number,
  ): MapScene {
    const index = MapClusters.build(nodes, edges)
    const selectedNode = nodes.find((node) => node.id === selectionId) ?? null
    const selectedClusterId = MapSceneBuilder.selectedCluster(index, selectedNode, selectionId)
    const mode = MapSceneBuilder.mode(selectedNode, selectedClusterId)
    const nodeById = new Map(nodes.map((node) => [node.id, node] as const))
    const ordered = [...index.clusters].sort(
      (left, right) =>
        right.nodeIds.length - left.nodeIds.length || left.label.localeCompare(right.label),
    )
    const shown = MapSceneBuilder.shownClusters(ordered, selectedClusterId, zoom)
    const memberIds = new Map(
      shown.map((cluster) => [
        cluster.id,
        cluster.nodeIds.filter((id) => {
          const node = nodeById.get(id)

          return node !== undefined && MapGraphFilter.visible(node, categories)
        }),
      ]),
    )
    const visibleCounts = new Map([...memberIds].map(([id, ids]) => [id, ids.length]))
    const clusters = MapSceneLayout.clusters(shown, mode, selectedClusterId, visibleCounts, zoom)
    const contentScale = MapVisibility.contentScale(zoom)
    const sceneNodes = MapNodeLayout.place(
      clusters,
      nodeById,
      memberIds,
      mode,
      selectedNode?.id ?? null,
      zoom,
      contentScale,
    ).map((node) => ({
      ...node,
      selected: node.id === selectedNode?.id,
      dimmed: mode === "focus" && node.clusterId !== selectedClusterId,
    }))
    const built = MapEdges.build(
      edges,
      index.clusterByNodeId,
      clusters,
      sceneNodes,
      new Set(sceneNodes.map((node) => node.id)),
      mode,
      selectedClusterId,
      selectedNode?.id ?? null,
      zoom,
    )

    return {
      mode,
      labelMode:
        selectedClusterId !== null && zoom < MapVisibility.relationZoom
          ? "nodes"
          : MapVisibility.labelMode(zoom),
      contentScale,
      nodes,
      edges,
      clusters,
      sceneNodes,
      sceneEdges: built.edges,
      ports: built.ports,
      system:
        mode === "overview" && index.system !== null ? MapSceneBuilder.system(index.system) : null,
      selectedNodeId: selectedNode?.id ?? null,
      selectedClusterId,
      hiddenClusterCount: ordered.length - clusters.length,
      bounds: { width: MAP_WIDTH, height: MAP_HEIGHT },
      frame: MapSceneBuilder.frame(ordered),
    }
  }

  private static frame(clusters: ReturnType<typeof MapClusters.build>["clusters"]): MapSceneFrame {
    if (clusters.length === 0) {
      return { x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT }
    }
    const placed = MapSceneLayout.clusters(clusters, "overview", null, new Map(), 1)
    const padding = 90
    const minX = Math.min(...placed.map((cluster) => cluster.x - cluster.radius))
    const minY = Math.min(...placed.map((cluster) => cluster.y - cluster.radius))
    const maxX = Math.max(...placed.map((cluster) => cluster.x + cluster.radius))
    const maxY = Math.max(...placed.map((cluster) => cluster.y + cluster.radius))

    return {
      x: minX - padding,
      y: minY - padding,
      width: maxX - minX + padding * 2,
      height: maxY - minY + padding * 2,
    }
  }

  private static selectedCluster(
    index: ReturnType<typeof MapClusters.build>,
    selectedNode: WorkbenchSystemNode | null,
    selectionId: string | null,
  ): string | null {
    if (selectionId !== null && index.clusters.some((cluster) => cluster.id === selectionId)) {
      return selectionId
    }
    if (selectedNode === null) return null

    return index.clusterByNodeId.get(selectedNode.id) ?? null
  }

  private static mode(
    selectedNode: WorkbenchSystemNode | null,
    selectedClusterId: string | null,
  ): MapSceneMode {
    if (
      selectedNode !== null &&
      selectedNode.kind !== "system" &&
      selectedNode.kind !== "subsystem"
    ) {
      return "focus"
    }
    if (selectedClusterId !== null) return "cluster"

    return "overview"
  }

  private static shownClusters(
    clusters: ReturnType<typeof MapClusters.build>["clusters"],
    selectedClusterId: string | null,
    zoom: number,
  ): ReturnType<typeof MapClusters.build>["clusters"] {
    const limit = MapVisibility.clusterLimit(zoom)
    const shown = clusters.slice(0, limit)
    if (selectedClusterId === null) return shown
    if (shown.some((cluster) => cluster.id === selectedClusterId)) return shown
    const selected = clusters.find((cluster) => cluster.id === selectedClusterId)
    if (selected === undefined) return shown

    return [selected, ...shown.slice(0, Math.max(0, limit - 1))]
  }

  private static system(system: WorkbenchSystemNode): { x: number; y: number; label: string } {
    return { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, label: system.label }
  }
}
