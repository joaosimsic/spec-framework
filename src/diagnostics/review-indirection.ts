import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import { ForwardingCallDetector, type ForwardingCall } from "./review-forwarding-call"

export interface IndirectionSignalInput {
  elements?: IrElement[]
  behaviors?: IrBehaviorContract[]
}

export class IndirectionSignal {
  run(input: IndirectionSignalInput): IrFinding[] {
    const elements = new Map(
      (input.elements ?? []).map((element) => [element.id, element] as const),
    )
    return (input.behaviors ?? [])
      .filter((behavior) => this.isCandidate(behavior))
      .flatMap((behavior) => this.findingsFor(behavior, elements))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private findingsFor(behavior: IrBehaviorContract, elements: Map<string, IrElement>): IrFinding[] {
    const forwarding = ForwardingCallDetector.detect(behavior)
    if (forwarding === null) return []
    const element = elements.get(behavior.symbolId)
    if (element === undefined) return []
    const target = this.resolvedTarget(element, behavior, forwarding.callee, elements)
    if (target === null) return []
    return [this.finding(behavior, element, target, forwarding)]
  }

  private isCandidate(behavior: IrBehaviorContract): boolean {
    if (behavior.tests.length > 0) return false
    if (behavior.dataAccess.length > 0) return false
    if (behavior.externalCalls.length > 0) return false
    if (behavior.throws.length > 0 || behavior.sideEffects.length > 0) return false
    return !behavior.nodes.some((node) => node.kind === "unknown")
  }

  private resolvedTarget(
    element: IrElement,
    behavior: IrBehaviorContract,
    callee: string,
    elements: Map<string, IrElement>,
  ): IrElement | null {
    const call = element.calls.find(
      (candidate) =>
        candidate.name === callee &&
        candidate.state === "resolved" &&
        candidate.target !== null &&
        candidate.target !== behavior.symbolId &&
        elements.has(candidate.target),
    )
    if (call === undefined || call.target === null) return null
    return elements.get(call.target) ?? null
  }

  private finding(
    behavior: IrBehaviorContract,
    element: IrElement,
    target: IrElement,
    forwarding: ForwardingCall,
  ): IrFinding {
    const scope = FindingScopeFactory.empty({ symbol_id: behavior.symbolId })
    const label = element.name
    const targetLabel = target.name
    const evidence: IrFindingEvidence[] = [
      {
        ref: behavior.id,
        anchor: { file: element.filePath, line: forwarding.node.anchor.startLine },
        note: `direct pass-through call to ${targetLabel}`,
      },
    ]
    const zeroParameters = behavior.parameters.length === 0
    const explanation = zeroParameters
      ? `${label} only forwards to ${targetLabel} with no additional processing.`
      : `${label} only forwards its parameters unchanged to ${targetLabel}.`
    return {
      id: IrIdentity.finding("REV-013", "logic_inefficiency", scope, [behavior.id]),
      rule_id: "REV-013",
      category: "logic_inefficiency",
      family: "deterministic",
      title: "Unnecessary indirection",
      severity: "warning",
      scope,
      affected_ids: [behavior.id],
      evidence,
      explanation,
      recommendation:
        "Call the target directly or merge the wrapper with its caller unless the wrapper exists for an interface or framework boundary.",
      confidence: "inferred",
      unknowns: [
        "Static pass-through structure does not prove the wrapper is unnecessary; interface conformance, dependency inversion, framework hooks, or instrumentation may require it.",
      ],
      comparative: null,
    }
  }
}
