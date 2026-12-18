import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../types"
import { HumanLabel } from "../lib/human-label"

export interface DossierRelation {
  id: string
  direction: "in" | "out"
  type: string
  label: string
  otherId: string
  otherLabel: string
}

export interface DossierRelationGroup {
  key: string
  label: string
  direction: "in" | "out" | "both"
  rows: DossierRelation[]
  count: number
  lowSignal: boolean
}

const LOW_SIGNAL = new Set(["imports", "references", "inherits"])
const GROUP_ORDER = ["calls", "reads", "writes", "uses_external", "exposes", "implements"]

export class NodeDossierModel {
  static inputs(node: WorkbenchSystemNode): string[] {
    const values = node.data_access
      .filter((access) => access.kind === "read")
      .map((access) => (access.target.trim() === "" ? access.channel : access.target))
      .map(HumanLabel.of)
      .filter((value) => value !== "" && value !== "unresolved")

    return [...new Set(values)].slice(0, 8)
  }

  static relationGroups(
    nodeId: string,
    edges: WorkbenchSystemEdge[],
    nodeById: Map<string, WorkbenchSystemNode>,
  ): DossierRelationGroup[] {
    const rows = edges
      .filter((edge) => edge.type !== "contains")
      .filter((edge) => edge.sourceId === nodeId || edge.targetId === nodeId)
      .map((edge) => NodeDossierModel.relation(nodeId, edge, nodeById))
    const groups = new Map<string, DossierRelationGroup>()
    for (const row of rows) {
      const key = `${row.type}:${row.direction}`
      const group = groups.get(key) ?? {
        key,
        label: HumanLabel.of(row.type.replaceAll("_", " ")),
        direction: row.direction,
        rows: [],
        count: 0,
        lowSignal: LOW_SIGNAL.has(row.type),
      }
      group.rows.push(row)
      group.count++
      groups.set(key, group)
    }
    for (const group of groups.values()) {
      group.rows.sort((left, right) => left.otherLabel.localeCompare(right.otherLabel))
    }

    return [...groups.values()].sort((left, right) => {
      const low = Number(left.lowSignal) - Number(right.lowSignal)
      if (low !== 0) return low
      const order = groupRank(left) - groupRank(right)

      return order !== 0 ? order : right.count - left.count || left.label.localeCompare(right.label)
    })
  }

  static totals(groups: DossierRelationGroup[]): { incoming: number; outgoing: number } {
    return groups.reduce(
      (total, group) => ({
        incoming: total.incoming + (group.direction === "out" ? 0 : group.rows.length),
        outgoing: total.outgoing + (group.direction === "in" ? 0 : group.rows.length),
      }),
      { incoming: 0, outgoing: 0 },
    )
  }

  private static relation(
    nodeId: string,
    edge: WorkbenchSystemEdge,
    nodeById: Map<string, WorkbenchSystemNode>,
  ): DossierRelation {
    const outgoing = edge.sourceId === nodeId
    const otherId = outgoing ? edge.targetId : edge.sourceId
    const otherNode = nodeById.get(otherId)

    return {
      id: edge.id,
      direction: outgoing ? "out" : "in",
      type: edge.type,
      label: HumanLabel.of(edge.label),
      otherId,
      otherLabel: HumanLabel.of(otherNode?.label ?? HumanLabel.fromId(otherId, "Unknown element")),
    }
  }
}

function groupRank(group: DossierRelationGroup): number {
  const index = GROUP_ORDER.indexOf(group.key.split(":")[0] ?? "")

  return index === -1 ? GROUP_ORDER.length : index
}
