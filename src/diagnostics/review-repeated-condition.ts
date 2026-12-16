import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrBehaviorNode,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"

const CONTROL_NODE_KINDS = new Set(["if", "loop", "switch"])

export interface RepeatedConditionSignalInput {
  elements?: IrElement[]
  behaviors?: IrBehaviorContract[]
}

interface ConditionGroup {
  kind: string
  condition: string
  nodes: IrBehaviorNode[]
}

export class RepeatedConditionSignal {
  run(input: RepeatedConditionSignalInput): IrFinding[] {
    const elements = new Map(
      (input.elements ?? []).map((element) => [element.id, element] as const),
    )
    return (input.behaviors ?? [])
      .filter((behavior) => behavior.tests.length === 0)
      .flatMap((behavior) => this.findingsFor(behavior, elements))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private findingsFor(behavior: IrBehaviorContract, elements: Map<string, IrElement>): IrFinding[] {
    const groups = new Map<string, ConditionGroup>()
    for (const node of behavior.nodes) {
      this.collect(groups, node)
    }
    const repeated = [...groups.values()]
      .filter((group) => group.nodes.length >= 2)
      .sort((left, right) => this.groupKey(left).localeCompare(this.groupKey(right)))
    if (repeated.length === 0) return []
    return [this.finding(behavior, repeated, elements)]
  }

  private collect(groups: Map<string, ConditionGroup>, node: IrBehaviorNode): void {
    if (!CONTROL_NODE_KINDS.has(node.kind)) return
    if (node.text === null) return
    const condition = node.text.text.trim()
    if (condition === "") return
    const key = `${node.kind}\u0000${condition}`
    const group = groups.get(key) ?? { kind: node.kind, condition, nodes: [] }
    group.nodes.push(node)
    groups.set(key, group)
  }

  private finding(
    behavior: IrBehaviorContract,
    groups: ConditionGroup[],
    elements: Map<string, IrElement>,
  ): IrFinding {
    const element = elements.get(behavior.symbolId)
    const label = element?.name ?? element?.qualifiedName ?? behavior.symbolId
    const scope = FindingScopeFactory.empty({ symbol_id: behavior.symbolId })
    const nodes = groups.flatMap((group) => group.nodes)
    const evidence: IrFindingEvidence[] = groups.flatMap((group) =>
      group.nodes.map((node) => ({
        ref: behavior.id,
        anchor: {
          file: element?.filePath ?? behavior.evidence[0]?.filePath ?? "unknown",
          line: node.anchor.startLine,
        },
        note: `repeated ${group.kind} condition: ${group.condition}`,
      })),
    )
    const conditions = groups.map((group) => `${group.kind} ${group.condition}`).join(", ")
    return {
      id: IrIdentity.finding("REV-014", "logic_inefficiency", scope, [behavior.id]),
      rule_id: "REV-014",
      category: "logic_inefficiency",
      family: "deterministic",
      title: "Repeated condition",
      severity: "warning",
      scope,
      affected_ids: [behavior.id],
      evidence,
      explanation: `${label} repeats ${groups.length} control condition pattern${groups.length === 1 ? "" : "s"} across ${nodes.length} static control nodes: ${conditions}.`,
      recommendation:
        "Reuse the earlier condition result or extract the shared decision unless re-evaluating after state changes is required.",
      confidence: "inferred",
      unknowns: [
        "Repeated static conditions do not prove redundant runtime evaluation; state mutation, retries, or separate branches may justify rechecking.",
      ],
      comparative: null,
    }
  }

  private groupKey(group: ConditionGroup): string {
    return `${group.kind}\u0000${group.condition}`
  }
}
