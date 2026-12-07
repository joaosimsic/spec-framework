import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"
import { MapClusters } from "./map-clusters"
import { MapEdges } from "./map-edges"
import {
  BOUNDARY_RADIUS,
  EXTERNAL_RADIUS,
  MAP_HEIGHT,
  MAP_WIDTH,
  MapSceneLayout,
} from "./map-layout"
import { MapNodeLayout } from "./map-node-layout"
import { MapGraphFilter, MapVisibility } from "./map-visibility"
import type {
  MapFilterCategory,
  MapScene,
  MapSceneBoundary,
  MapSceneFrame,
  MapSceneMode,
} from "./types"
import { MapBoundaryModel } from "./map-boundary-model"

export class MapSceneBuilder {
  static build(
    nodes: WorkbenchSystemNode[],
    edges: WorkbenchSystemEdge[],
    selectionId: string | null,
    categories: Set<MapFilterCategory>,
    zoom: number,
    boundary: MapBoundaryModel = MapBoundaryModel.build({
      nodes,
      edges,
      flows: [],
      entryPoints: [],
    }),
  ): MapScene {
    const index = MapClusters.build(nodes, edges)
    const selectedNode = nodes.find((node) => node.id === selectionId) ?? null
    const selectedBoundaryKind =
      boundary.point(selectionId ?? "") !== null
        ? "point"
        : boundary.port(selectionId ?? "") !== null
          ? "port"
          : null
    const selectedClusterId =
      selectedBoundaryKind === null
        ? MapSceneBuilder.selectedCluster(index, selectedNode, selectionId)
        : null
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
    const boundaryScene = MapSceneBuilder.boundary(
      boundary,
      clusters,
      selectedBoundaryKind === null ? null : selectionId,
      selectedBoundaryKind,
      categories,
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
      boundary: boundaryScene,
      system:
        mode === "overview" && index.system !== null ? MapSceneBuilder.system(index.system) : null,
      selectedNodeId: selectedNode?.id ?? null,
      selectedClusterId,
      selectedBoundaryId: selectedBoundaryKind === null ? null : selectionId,
      selectedBoundaryKind,
      hiddenClusterCount: ordered.length - clusters.length,
      bounds: { width: MAP_WIDTH, height: MAP_HEIGHT },
      frame: MapSceneBuilder.frame(),
    }
  }

  private static frame(): MapSceneFrame {
    return { x: 0, y: 0, width: MAP_WIDTH, height: MAP_HEIGHT }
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

  private static boundary(
    model: MapBoundaryModel,
    clusters: ReturnType<typeof MapSceneLayout.clusters>,
    selectedId: string | null,
    selectedKind: "point" | "port" | null,
    categories: Set<MapFilterCategory>,
  ): MapSceneBoundary {
    const center = { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2 }
    const pointAngles = new Map<string, number>()
    const externalPoints = model.points
    externalPoints.forEach((point, index) => {
      pointAngles.set(
        point.id,
        -Math.PI / 2 + (index * Math.PI * 2) / Math.max(1, externalPoints.length),
      )
    })
    const ports = model.ports
    const portAngles = new Map<string, number>()
    ports.forEach((port, index) => {
      const pointAngle = port.pointId === null ? undefined : pointAngles.get(port.pointId)
      const offset = pointAngle === undefined ? 0 : Math.PI / Math.max(1, externalPoints.length)
      portAngles.set(
        port.id,
        pointAngle === undefined
          ? -Math.PI / 2 + (index * Math.PI * 2) / Math.max(1, ports.length)
          : pointAngle + offset,
      )
    })
    const points = externalPoints
      .filter(() => categories.has("external"))
      .map((point) => {
        const angle = pointAngles.get(point.id) ?? 0

        return {
          id: point.id,
          label: point.label,
          kind: point.kind,
          x: center.x + Math.cos(angle) * EXTERNAL_RADIUS,
          y: center.y + Math.sin(angle) * EXTERNAL_RADIUS,
          radius: 26,
          relationCount: point.relationCount,
          selected: selectedKind === "point" && selectedId === point.id,
          unresolved: point.unresolved,
        }
      })
    const visiblePointIds = new Set(points.map((point) => point.id))
    const visiblePorts = ports.filter((port) => {
      if (port.pointId === null) return false
      if (!categories.has("interfaces") || !categories.has("external")) return false

      return visiblePointIds.has(port.pointId)
    })
    const portPositions = visiblePorts.map((port) => {
      const angle = portAngles.get(port.id) ?? 0

      return {
        id: port.id,
        label: port.label,
        x: center.x + Math.cos(angle) * BOUNDARY_RADIUS,
        y: center.y + Math.sin(angle) * BOUNDARY_RADIUS,
        pointId: port.pointId,
        interfaceNodeId: port.interfaceNodeId,
        inCount: port.inCount,
        outCount: port.outCount,
        selected: selectedKind === "port" && selectedId === port.id,
        unresolved: port.unresolved,
      }
    })
    const portById = new Map(portPositions.map((port) => [port.id, port] as const))
    const pointById = new Map(points.map((point) => [point.id, point] as const))
    const clusterById = new Map(clusters.map((cluster) => [cluster.id, cluster] as const))
    const crossings = model.crossings.flatMap((crossing) => {
      const port = portById.get(crossing.portId)
      const point = pointById.get(crossing.pointId)
      const cluster = clusterById.get(crossing.clusterId)
      if (port === undefined || point === undefined || cluster === undefined) return []
      const sourceAngle = Math.atan2(port.y - cluster.y, port.x - cluster.x)
      const sourceX = cluster.x + Math.cos(sourceAngle) * (cluster.radius + 6)
      const sourceY = cluster.y + Math.sin(sourceAngle) * (cluster.radius + 6)
      const targetAngle = Math.atan2(point.y - port.y, point.x - port.x)

      return [
        {
          id: crossing.id,
          portId: crossing.portId,
          pointId: crossing.pointId,
          clusterId: crossing.clusterId,
          sourceX,
          sourceY,
          portX: port.x,
          portY: port.y,
          targetX: point.x - Math.cos(targetAngle) * point.radius,
          targetY: point.y - Math.sin(targetAngle) * point.radius,
          inCount: crossing.inCount,
          outCount: crossing.outCount,
          selected:
            (selectedKind === "port" && selectedId === crossing.portId) ||
            (selectedKind === "point" && selectedId === crossing.pointId),
        },
      ]
    })

    return {
      ringRadius: BOUNDARY_RADIUS,
      points,
      ports: portPositions,
      crossings,
    }
  }

  private static system(system: WorkbenchSystemNode): { x: number; y: number; label: string } {
    return { x: MAP_WIDTH / 2, y: MAP_HEIGHT / 2, label: system.label }
  }
}
