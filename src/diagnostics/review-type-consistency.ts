import type { IrBehaviorContract, IrFinding } from "../analysis"
import {
  ConsistencySignalEvidence,
  type ConsistencySignalInput,
} from "./review-consistency-evidence"
import { ConsistencyPeerGroups } from "./review-consistency-peers"
import { TypeStructureSignature } from "./review-type-signature"

export type TypeConsistencySignalInput = ConsistencySignalInput

interface TypeConsistencyGroup {
  ownerId: string
  signature: string
  members: IrBehaviorContract[]
}

export class TypeConsistencySignal {
  run(input: TypeConsistencySignalInput): IrFinding[] {
    const evidence = new ConsistencySignalEvidence(input)
    const groups = new Map<string, TypeConsistencyGroup>()
    for (const behavior of input.behaviors ?? []) {
      if (!this.isCandidate(behavior)) continue
      this.collect(groups, behavior)
    }
    return [...groups.values()]
      .filter((group) => group.members.length >= 2)
      .flatMap((group) => this.findingsFor(group, evidence))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private isCandidate(behavior: IrBehaviorContract): boolean {
    if (behavior.tests.length > 0) return false
    if (behavior.ownerId === null || behavior.ownerId.trim() === "") return false
    if (behavior.nodes.some((node) => node.kind === "unknown")) return false
    return ConsistencyPeerGroups.isNontrivial(behavior)
  }

  private collect(groups: Map<string, TypeConsistencyGroup>, behavior: IrBehaviorContract): void {
    const ownerId = behavior.ownerId
    if (ownerId === null) return
    const signature = TypeStructureSignature.of(behavior)
    const key = `${ownerId}\u0000${signature}`
    const existing = groups.get(key) ?? { ownerId, signature, members: [] }
    existing.members.push(behavior)
    groups.set(key, existing)
  }

  private findingsFor(
    group: TypeConsistencyGroup,
    evidence: ConsistencySignalEvidence,
  ): IrFinding[] {
    const members = [...group.members].sort((left, right) =>
      `${left.symbolId}\u0000${left.id}`.localeCompare(`${right.symbolId}\u0000${right.id}`),
    )
    const profiles = new Set(members.map((behavior) => this.parameterProfile(behavior)))
    if (profiles.size < 2) return []
    return [this.finding(group.ownerId, members, evidence)]
  }

  private parameterProfile(behavior: IrBehaviorContract): string {
    return JSON.stringify(
      behavior.parameters.map((parameter) => ({
        type: parameter.type.trim().replaceAll(/\s+/g, " "),
        optional: parameter.optional,
        rest: parameter.rest,
      })),
    )
  }

  private parameterContract(behavior: IrBehaviorContract): string {
    const parameters = behavior.parameters.map((parameter) => {
      const rest = parameter.rest ? "..." : ""
      const optional = parameter.optional ? "?" : ""
      return `${rest}${parameter.name}${optional}: ${parameter.type}`
    })
    return `(${parameters.join(", ")})`
  }

  private finding(
    ownerId: string,
    members: IrBehaviorContract[],
    evidence: ConsistencySignalEvidence,
  ): IrFinding {
    const ownerLabel = evidence.ownerLabel(ownerId)
    const summaries = members
      .map(
        (behavior) => `${evidence.label(behavior.symbolId)}: ${this.parameterContract(behavior)}`,
      )
      .sort()
    const items = members.map((behavior) => ({
      ref: behavior.id,
      anchor: evidence.anchor(behavior),
      note: `parameter contract ${this.parameterContract(behavior)}`,
    }))
    return evidence.finding({
      ruleId: "REV-018",
      title: "Inconsistent type handling",
      scope: evidence.scope(members.map((behavior) => behavior.symbolId)),
      affected: members.map((behavior) => behavior.id),
      evidence: items,
      explanation: `${ownerLabel} has structurally equivalent callables with different parameter type contracts: ${summaries.join("; ")}.`,
      recommendation:
        "Align parameter types across structurally equivalent callables or rename and separate the operations if the difference is intentional.",
      unknowns: [
        "Comparable callables are inferred from shared owner and identical normalized behavior structure ignoring parameter contracts; differing types may be intentional.",
        "Parameter names are normalized by position and return types are not compared.",
      ],
    })
  }
}
