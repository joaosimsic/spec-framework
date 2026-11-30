import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../types"

const KIND_RANK: Record<string, number> = {
  system: 0,
  subsystem: 1,
  component: 2,
  interface: 3,
  data_store: 4,
  external_system: 5,
}
const MAX_NEIGHBORS = 8

export class MapFocus {
  static visibleNodes(
    nodes: WorkbenchSystemNode[],
    edges: WorkbenchSystemEdge[],
    selectedId: string | null,
  ): WorkbenchSystemNode[] {
    if (selectedId === null) return nodes
    const byId = new Map(nodes.map((node) => [node.id, node] as const))
    const ids = new Set([selectedId])
    const selected = byId.get(selectedId)
    if (selected?.parent_id !== null && selected?.parent_id !== undefined) {
      ids.add(selected.parent_id)
    }
    for (const node of nodes) {
      if (node.parent_id === selectedId) ids.add(node.id)
      if (node.kind === "system") ids.add(node.id)
    }
    const neighbors = [
      ...new Set(
        edges
          .filter((edge) => edge.sourceId === selectedId || edge.targetId === selectedId)
          .map((edge) => (edge.sourceId === selectedId ? edge.targetId : edge.sourceId)),
      ),
    ]
      .filter((id) => !ids.has(id))
      .map((id) => byId.get(id))
      .filter((node): node is WorkbenchSystemNode => node !== undefined)
      .sort((left, right) => {
        const rank = (KIND_RANK[left.kind] ?? 9) - (KIND_RANK[right.kind] ?? 9)
        return rank !== 0 ? rank : left.label.localeCompare(right.label)
      })
      .slice(0, MAX_NEIGHBORS)
    for (const node of neighbors) ids.add(node.id)

    return nodes.filter((node) => ids.has(node.id))
  }
}
