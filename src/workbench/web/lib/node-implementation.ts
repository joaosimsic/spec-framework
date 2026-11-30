import type { WorkbenchSystemImplementation, WorkbenchSystemNode } from "../../types"

export interface SourceTarget {
  path: string
  line: number | null
}

export class NodeImplementation {
  static filesFor(
    elementId: string,
    implementation: WorkbenchSystemImplementation,
  ): WorkbenchSystemNode[] {
    const byId = new Map(
      [...implementation.files, ...implementation.symbols].map((node) => [node.id, node] as const),
    )
    const fileIds = new Set<string>()
    const entryFileIds = new Set<string>()
    for (const mapping of implementation.mappings) {
      if (mapping.conceptual_id !== elementId) continue
      const node = byId.get(mapping.implementation_id)
      if (node === undefined) continue
      const fileId = node.kind === "file" ? node.id : node.parent_id
      if (fileId === null) continue
      fileIds.add(fileId)
      if (mapping.provenance === "analysis:entry-surface") entryFileIds.add(fileId)
    }

    return implementation.files
      .filter((file) => fileIds.has(file.id))
      .sort((left, right) => {
        const leftEntry = entryFileIds.has(left.id) ? 0 : 1
        const rightEntry = entryFileIds.has(right.id) ? 0 : 1
        return (
          leftEntry - rightEntry ||
          (left.file_path ?? left.label).localeCompare(right.file_path ?? right.label)
        )
      })
  }

  static sourceTarget(
    elementId: string,
    implementation: WorkbenchSystemImplementation,
  ): SourceTarget | null {
    const byId = new Map(
      [...implementation.files, ...implementation.symbols].map((node) => [node.id, node] as const),
    )
    const candidates = implementation.mappings
      .filter((mapping) => mapping.conceptual_id === elementId)
      .sort((left, right) => {
        const leftEntry = left.provenance === "analysis:entry-surface" ? 0 : 1
        const rightEntry = right.provenance === "analysis:entry-surface" ? 0 : 1
        return leftEntry - rightEntry
      })
      .map((mapping) => byId.get(mapping.implementation_id))
      .filter((node): node is WorkbenchSystemNode => node !== undefined)
    const file = candidates
      .map((node) => (node.kind === "file" ? node : byId.get(node.parent_id ?? "")))
      .find((node): node is WorkbenchSystemNode => node?.kind === "file" && node.file_path !== null)
    if (file === undefined || file.file_path === null) return null
    const symbol = candidates.find(
      (node) =>
        node.kind !== "file" && node.file_path === file.file_path && node.start_line !== null,
    )

    return { path: file.file_path, line: symbol?.start_line ?? null }
  }
}
