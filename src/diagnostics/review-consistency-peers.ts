import type { IrBehaviorContract } from "../analysis"

const NON_TRIVIAL_NODE_KINDS = new Set([
  "call",
  "if",
  "switch",
  "loop",
  "try",
  "catch",
  "throw",
  "read",
  "write",
  "external",
])

export interface ConsistencyPeerGroup {
  ownerId: string
  signature: string
  members: IrBehaviorContract[]
}

export class ConsistencyPeerGroups {
  static peerGroups(behaviors: IrBehaviorContract[] | undefined): ConsistencyPeerGroup[] {
    const groups = new Map<string, ConsistencyPeerGroup>()
    for (const behavior of behaviors ?? []) {
      if (!this.isComparable(behavior)) continue
      this.collect(groups, behavior)
    }
    return [...groups.values()]
      .filter((group) => group.members.length >= 2)
      .map((group) => ({
        ...group,
        members: [...group.members].sort((left, right) =>
          `${left.symbolId}\u0000${left.id}`.localeCompare(`${right.symbolId}\u0000${right.id}`),
        ),
      }))
      .sort((left, right) =>
        `${left.ownerId}\u0000${left.signature}`.localeCompare(
          `${right.ownerId}\u0000${right.signature}`,
        ),
      )
  }

  static isComparable(behavior: IrBehaviorContract): boolean {
    if (behavior.tests.length > 0) return false
    if (behavior.ownerId === null || behavior.ownerId.trim() === "") return false
    if (behavior.nodes.some((node) => node.kind === "unknown")) return false
    return this.isNontrivial(behavior)
  }

  static isNontrivial(behavior: IrBehaviorContract): boolean {
    if (behavior.dataAccess.length > 0 || behavior.externalCalls.length > 0) return true
    return behavior.nodes.some((node) => NON_TRIVIAL_NODE_KINDS.has(node.kind))
  }

  static parameterSignature(behavior: IrBehaviorContract): string {
    return behavior.parameters
      .map(
        (parameter) =>
          `${parameter.name}\u0000${parameter.type}\u0000${parameter.optional}\u0000${parameter.rest}`,
      )
      .join("\u0001")
  }

  private static collect(
    groups: Map<string, ConsistencyPeerGroup>,
    behavior: IrBehaviorContract,
  ): void {
    const ownerId = behavior.ownerId
    if (ownerId === null) return
    const signature = this.parameterSignature(behavior)
    const key = `${ownerId}\u0000${signature}`
    const existing = groups.get(key) ?? { ownerId, signature, members: [] }
    existing.members.push(behavior)
    groups.set(key, existing)
  }
}
