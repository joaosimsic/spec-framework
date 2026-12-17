import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import type { GeneratedMapping } from "../spec"
import { BehaviorOwnershipProblemFinder } from "./review-behavior-ownership-problem"
import { OwnershipSignalEvidence } from "./review-ownership-evidence"
import type { BehaviorOwnershipProblem, OwnershipSignalInput } from "./review-ownership-types"

export class BehaviorOwnershipSignal {
  run(input: OwnershipSignalInput): IrFinding[] {
    const evidence = new OwnershipSignalEvidence(input)
    if (!evidence.hasOwnershipDomain()) return []
    const finder = new BehaviorOwnershipProblemFinder(evidence)
    return (input.behaviors ?? [])
      .filter((behavior) => behavior.tests.length === 0)
      .flatMap((behavior) => {
        const problem = finder.find(behavior)
        if (problem === null) return []
        return [this.finding(behavior, problem, evidence)]
      })
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private finding(
    behavior: IrBehaviorContract,
    problem: BehaviorOwnershipProblem,
    evidence: OwnershipSignalEvidence,
  ): IrFinding {
    switch (problem.kind) {
      case "unowned":
        return this.unownedFinding(behavior, problem.ownerId, evidence)
      case "conflict":
        return this.conflictingFinding(behavior, problem.details, problem.mappings, evidence)
      default: {
        const exhaustive: never = problem
        return exhaustive
      }
    }
  }

  private unownedFinding(
    behavior: IrBehaviorContract,
    ownerId: string | null,
    evidence: OwnershipSignalEvidence,
  ): IrFinding {
    const label = evidence.label(behavior.symbolId)
    const owner =
      ownerId === null
        ? "no behavior owner is recorded"
        : `owner ${evidence.label(ownerId)} is unmapped as well`
    return evidence.finding({
      ruleId: "REV-021",
      title: "Unclear behavior ownership",
      scope: FindingScopeFactory.empty({ symbol_id: behavior.symbolId }),
      affected: [behavior.id],
      evidence: [
        {
          ref: behavior.id,
          anchor: evidence.behaviorAnchor(behavior),
          note: "no derived component mapping for behavior symbol or owner",
        },
      ],
      explanation: `${label} is a production behavior with no derived component owner; ${owner}.`,
      recommendation:
        "Assign the behavior to an owned capability component, move it under an owned module, or mark it as intentionally outside the derived architecture.",
      confidence: "inferred",
      unknowns: [
        "Missing derived component ownership may reflect support files, incomplete analysis coverage, or intentionally unowned code rather than a confirmed ownership defect.",
        "Component ownership is derived from generated mappings and does not prove intended human ownership.",
      ],
    })
  }

  private conflictingFinding(
    behavior: IrBehaviorContract,
    details: string[],
    mappings: GeneratedMapping[],
    evidence: OwnershipSignalEvidence,
  ): IrFinding {
    const label = evidence.label(behavior.symbolId)
    const detailText = details.join("; ")
    const items: IrFindingEvidence[] = [
      {
        ref: behavior.id,
        anchor: evidence.behaviorAnchor(behavior),
        note: `conflicting derived component ownership: ${detailText}`,
      },
      ...mappings.map((mapping) => ({
        ref: mapping.id,
        anchor: null,
        note: `${mapping.implementation_id} mapped to ${evidence.componentLabel(mapping.conceptual_id)}`,
      })),
    ]
    return evidence.finding({
      ruleId: "REV-021",
      title: "Unclear behavior ownership",
      scope: FindingScopeFactory.empty({ symbol_id: behavior.symbolId }),
      affected: [behavior.id],
      evidence: items,
      explanation: `${label} has conflicting derived component ownership: ${detailText}.`,
      recommendation:
        "Keep one derived component owner for the behavior, or make shared ownership explicit through a shared component or interface.",
      confidence: "ambiguous",
      unknowns: [
        "Conflicting component mappings may reflect shared interfaces, derived ownership ties, or incomplete mapping rather than an intentional ownership conflict.",
        "Component ownership is derived from generated mappings and does not prove intended human ownership.",
      ],
    })
  }
}
