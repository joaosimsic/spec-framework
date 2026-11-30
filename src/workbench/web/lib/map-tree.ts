import type { WorkbenchSystemNode } from "../../types"

const KIND_ORDER = [
  "system",
  "subsystem",
  "component",
  "interface",
  "data_store",
  "external_system",
  "file",
  "symbol",
]

export interface MapTreeRow {
  node: WorkbenchSystemNode
  depth: number
}

export class MapTreeModel {
  static defaultExpanded(nodes: WorkbenchSystemNode[]): Set<string> {
    return new Set(
      nodes
        .filter((node) => node.kind === "system" || node.kind === "subsystem")
        .map((node) => node.id),
    )
  }

  static ancestors(nodes: WorkbenchSystemNode[], elementId: string): string[] {
    const byId = new Map(nodes.map((node) => [node.id, node] as const))
    const values: string[] = []
    let current = byId.get(elementId)?.parent_id ?? null
    const seen = new Set<string>()
    while (current !== null && !seen.has(current)) {
      seen.add(current)
      values.push(current)
      current = byId.get(current)?.parent_id ?? null
    }

    return values
  }

  static architectureRows(
    nodes: WorkbenchSystemNode[],
    expanded: Set<string>,
    query: string,
  ): MapTreeRow[] {
    const normalized = query.trim().toLowerCase()
    if (normalized !== "") {
      return nodes
        .filter((node) => node.label.toLowerCase().includes(normalized))
        .sort(MapTreeModel.compare)
        .map((node) => ({ node, depth: 0 }))
    }
    const children = new Map<string | null, WorkbenchSystemNode[]>()
    for (const node of nodes) {
      const items = children.get(node.parent_id) ?? []
      items.push(node)
      children.set(node.parent_id, items)
    }
    for (const items of children.values()) items.sort(MapTreeModel.compare)
    const rows: MapTreeRow[] = []
    const stack = [...(children.get(null) ?? [])]
      .sort(MapTreeModel.compare)
      .reverse()
      .map((node) => ({ node, depth: 0 }))
    while (stack.length > 0) {
      const row = stack.pop()
      if (row === undefined) continue
      rows.push(row)
      if (!expanded.has(row.node.id)) continue
      for (const child of [...(children.get(row.node.id) ?? [])]
        .sort(MapTreeModel.compare)
        .reverse()) {
        stack.push({ node: child, depth: row.depth + 1 })
      }
    }

    return rows
  }

  static repositoryRows(files: WorkbenchSystemNode[], query: string): WorkbenchSystemNode[] {
    const normalized = query.trim().toLowerCase()

    return files
      .filter(
        (file) =>
          normalized === "" || (file.file_path ?? file.label).toLowerCase().includes(normalized),
      )
      .sort((left, right) =>
        (left.file_path ?? left.label).localeCompare(right.file_path ?? right.label),
      )
  }

  static compare(left: WorkbenchSystemNode, right: WorkbenchSystemNode): number {
    const kind = KIND_ORDER.indexOf(left.kind) - KIND_ORDER.indexOf(right.kind)

    return kind !== 0 ? kind : left.label.localeCompare(right.label)
  }
}
