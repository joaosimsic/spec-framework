import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../types"

export const MAP_KINDS = [
  "system",
  "subsystem",
  "component",
  "interface",
  "data_store",
  "external_system",
] as const

export class MapGraphFilter {
  static initial(): Set<string> {
    return new Set(["system", "subsystem", "component"])
  }

  static filter(
    nodes: WorkbenchSystemNode[],
    edges: WorkbenchSystemEdge[],
    visibleKinds: Set<string>,
  ): { nodes: WorkbenchSystemNode[]; edges: WorkbenchSystemEdge[] } {
    const filteredNodes = nodes.filter((node) => visibleKinds.has(node.kind))
    const ids = new Set(filteredNodes.map((node) => node.id))
    const filteredEdges = edges.filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId))

    return { nodes: filteredNodes, edges: filteredEdges }
  }
}
