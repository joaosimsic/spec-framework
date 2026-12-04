import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"
import type { MapCluster, MapClusterIndex } from "./types"

const KIND_ORDER: Record<string, number> = {
  data: 0,
  external: 1,
  subsystem: 2,
  other: 3,
}

export class MapClusters {
  static build(nodes: WorkbenchSystemNode[], edges: WorkbenchSystemEdge[]): MapClusterIndex {
    const byId = new Map(nodes.map((node) => [node.id, node] as const))
    const system = nodes.find((node) => node.kind === "system") ?? null
    const subsystems = nodes
      .filter((node) => node.kind === "subsystem")
      .sort((left, right) => left.label.localeCompare(right.label))
    const children = MapClusters.children(nodes)
    const clusterByNodeId = new Map<string, string>()
    const clusters = [
      ...subsystems.map((node) =>
        MapClusters.cluster(node.id, node.label, "subsystem", node.id, children, byId),
      ),
      MapClusters.groupCluster(
        "cluster:data",
        "Data",
        "data",
        nodes,
        clusterByNodeId,
        "data_store",
      ),
      MapClusters.groupCluster(
        "cluster:external",
        "External systems",
        "external",
        nodes,
        clusterByNodeId,
        "external_system",
      ),
    ].filter((cluster): cluster is MapCluster => cluster !== null)
    for (const cluster of clusters) {
      for (const nodeId of cluster.nodeIds) clusterByNodeId.set(nodeId, cluster.id)
    }
    MapClusters.assignStrays(nodes, clusters, clusterByNodeId)
    MapClusters.countRelations(clusters, clusterByNodeId, edges)

    return { clusters: MapClusters.sort(clusters), clusterByNodeId, system }
  }

  static kindOf(node: WorkbenchSystemNode): string {
    return node.kind === "data_store"
      ? "data"
      : node.kind === "external_system"
        ? "external"
        : node.kind
  }

  private static cluster(
    id: string,
    label: string,
    kind: MapCluster["kind"],
    subsystemId: string,
    children: Map<string, WorkbenchSystemNode[]>,
    byId: Map<string, WorkbenchSystemNode>,
  ): MapCluster {
    const nodeIds: string[] = []
    const stack = [...(children.get(subsystemId) ?? [])]
    while (stack.length > 0) {
      const node = stack.pop()
      if (node === undefined) continue
      if (node.kind === "data_store" || node.kind === "external_system") continue
      if (node.kind !== "subsystem") nodeIds.push(node.id)
      stack.push(...(children.get(node.id) ?? []))
    }
    const colorKind = MapClusters.dominantKind(nodeIds, byId)

    return { id, label, kind, colorKind, nodeIds: nodeIds.sort(), relationCount: 0 }
  }

  private static groupCluster(
    id: string,
    label: string,
    kind: MapCluster["kind"],
    nodes: WorkbenchSystemNode[],
    clusterByNodeId: Map<string, string>,
    nodeKind: string,
  ): MapCluster | null {
    const nodeIds = nodes
      .filter((node) => node.kind === nodeKind)
      .map((node) => node.id)
      .sort()
    if (nodeIds.length === 0) return null
    for (const nodeId of nodeIds) clusterByNodeId.set(nodeId, id)

    return { id, label, kind, colorKind: kind, nodeIds, relationCount: 0 }
  }

  private static assignStrays(
    nodes: WorkbenchSystemNode[],
    clusters: MapCluster[],
    clusterByNodeId: Map<string, string>,
  ): void {
    const strayIds = nodes
      .filter((node) => node.kind !== "system" && !clusterByNodeId.has(node.id))
      .filter((node) => node.kind !== "subsystem")
      .map((node) => node.id)
      .sort()
    if (strayIds.length === 0) return
    const existing = clusters.find((cluster) => cluster.id === "cluster:other")
    if (existing !== undefined) {
      existing.nodeIds.push(...strayIds)

      return
    }
    clusters.push({
      id: "cluster:other",
      label: "Other",
      kind: "other",
      colorKind: "component",
      nodeIds: strayIds,
      relationCount: 0,
    })
    for (const nodeId of strayIds) clusterByNodeId.set(nodeId, "cluster:other")
  }

  private static countRelations(
    clusters: MapCluster[],
    clusterByNodeId: Map<string, string>,
    edges: WorkbenchSystemEdge[],
  ): void {
    const byId = new Map(clusters.map((cluster) => [cluster.id, cluster] as const))
    for (const edge of edges) {
      if (edge.type === "contains") continue
      const source = clusterByNodeId.get(edge.sourceId)
      const target = clusterByNodeId.get(edge.targetId)
      for (const clusterId of new Set([source, target])) {
        if (clusterId === undefined) continue
        const cluster = byId.get(clusterId)
        if (cluster !== undefined) cluster.relationCount++
      }
    }
  }

  private static dominantKind(nodeIds: string[], byId: Map<string, WorkbenchSystemNode>): string {
    const counts = new Map<string, number>()
    for (const nodeId of nodeIds) {
      const kind = byId.get(nodeId)?.kind ?? "component"
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
    }

    return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] ?? "component"
  }

  private static sort(clusters: MapCluster[]): MapCluster[] {
    return [...clusters].sort((left, right) => {
      const kind = KIND_ORDER[left.kind] - KIND_ORDER[right.kind]
      if (kind !== 0) return kind

      return right.nodeIds.length - left.nodeIds.length || left.label.localeCompare(right.label)
    })
  }

  private static children(nodes: WorkbenchSystemNode[]): Map<string, WorkbenchSystemNode[]> {
    const children = new Map<string, WorkbenchSystemNode[]>()
    for (const node of nodes) {
      if (node.parent_id === null) continue
      const items = children.get(node.parent_id) ?? []
      items.push(node)
      children.set(node.parent_id, items)
    }

    return children
  }
}
