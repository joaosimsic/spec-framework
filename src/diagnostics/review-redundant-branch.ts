import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrBehaviorNode,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"

export interface RedundantBranchSignalInput {
  elements?: IrElement[]
  behaviors?: IrBehaviorContract[]
}

interface RedundantBranchMatch {
  conditionNode: IrBehaviorNode
  branchNodes: IrBehaviorNode[]
  outcome: string
  outcomeKind: string
}

export class RedundantBranchSignal {
  run(input: RedundantBranchSignalInput): IrFinding[] {
    const elements = new Map(
      (input.elements ?? []).map((element) => [element.id, element] as const),
    )
    return (input.behaviors ?? [])
      .filter((behavior) => behavior.tests.length === 0)
      .filter((behavior) => !behavior.nodes.some((node) => node.kind === "unknown"))
      .flatMap((behavior) => this.findingsFor(behavior, elements))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private findingsFor(behavior: IrBehaviorContract, elements: Map<string, IrElement>): IrFinding[] {
    const nodes = new Map(behavior.nodes.map((node) => [node.id, node] as const))
    const matches = behavior.nodes
      .filter((node) => node.kind === "if")
      .flatMap((node) => {
        const match = this.matchFor(behavior, node, nodes)
        return match === null ? [] : [match]
      })
    if (matches.length === 0) return []
    return [this.finding(behavior, matches, elements)]
  }

  private matchFor(
    behavior: IrBehaviorContract,
    conditionNode: IrBehaviorNode,
    nodes: Map<string, IrBehaviorNode>,
  ): RedundantBranchMatch | null {
    const edges = behavior.edges.filter((edge) => edge.sourceId === conditionNode.id)
    if (edges.length < 2) return null
    const branchNodes = [...new Set(edges.map((edge) => edge.targetId))]
      .map((targetId) => nodes.get(targetId))
      .filter((node): node is IrBehaviorNode => node !== undefined)
    if (branchNodes.length !== edges.length) return null
    if (branchNodes.some((node) => node.kind !== "return" && node.kind !== "throw")) return null
    const first = branchNodes[0]
    if (first === undefined || first.text === null) return null
    const outcome = first.text.text.trim()
    if (outcome === "") return null
    const outcomeKey = `${first.kind}\u0000${outcome}`
    const identical = branchNodes.every((node) => {
      if (node.text === null) return false
      return `${node.kind}\u0000${node.text.text.trim()}` === outcomeKey
    })
    if (!identical) return null
    return {
      conditionNode,
      branchNodes,
      outcome,
      outcomeKind: first.kind,
    }
  }

  private finding(
    behavior: IrBehaviorContract,
    matches: RedundantBranchMatch[],
    elements: Map<string, IrElement>,
  ): IrFinding {
    const element = elements.get(behavior.symbolId)
    const label = element?.name ?? element?.qualifiedName ?? behavior.symbolId
    const scope = FindingScopeFactory.empty({ symbol_id: behavior.symbolId })
    const evidence: IrFindingEvidence[] = matches.flatMap((match) => {
      const conditionText = match.conditionNode.text?.text.trim() ?? ""
      const conditionEvidence: IrFindingEvidence = {
        ref: behavior.id,
        anchor: {
          file: element?.filePath ?? behavior.evidence[0]?.filePath ?? "unknown",
          line: match.conditionNode.anchor.startLine,
        },
        note: `conditional: ${conditionText}`,
      }
      const branchEvidence = match.branchNodes.map((node) => ({
        ref: behavior.id,
        anchor: {
          file: element?.filePath ?? behavior.evidence[0]?.filePath ?? "unknown",
          line: node.anchor.startLine,
        },
        note: `identical ${node.kind} outcome: ${match.outcome}`,
      }))
      return [conditionEvidence, ...branchEvidence]
    })
    const outcomes = [...new Set(matches.map((match) => match.outcome))].sort().join(", ")
    const outcomeKinds = [...new Set(matches.map((match) => match.outcomeKind))].sort().join(", ")
    return {
      id: IrIdentity.finding("REV-015", "logic_inefficiency", scope, [behavior.id]),
      rule_id: "REV-015",
      category: "logic_inefficiency",
      family: "deterministic",
      title: "Redundant branch",
      severity: "warning",
      scope,
      affected_ids: [behavior.id],
      evidence,
      explanation: `${label} has ${matches.length} conditional branch${matches.length === 1 ? "" : "es"} whose immediate branches produce the same ${outcomeKinds} outcome: ${outcomes}.`,
      recommendation:
        "Simplify the conditional or differentiate the branch outcomes if the condition is meant to select behavior.",
      confidence: "inferred",
      unknowns: [
        "Static equality of immediate branch outcomes does not prove the condition or outcome expressions are free of side effects.",
      ],
      comparative: null,
    }
  }
}
