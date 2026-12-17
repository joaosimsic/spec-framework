import type { IrBehaviorContract } from "../analysis"
import type { GeneratedMapping } from "../spec"
import type { OwnershipSignalEvidence } from "./review-ownership-evidence"
import type { BehaviorOwnershipProblem } from "./review-ownership-types"

export class BehaviorOwnershipProblemFinder {
  constructor(private readonly evidence: OwnershipSignalEvidence) {}

  find(behavior: IrBehaviorContract): BehaviorOwnershipProblem | null {
    const symbolComponents = this.evidence.componentIds(behavior.symbolId)
    const ownerComponents = this.evidence.componentIds(behavior.ownerId)
    if (symbolComponents.length === 0 && ownerComponents.length === 0) {
      return { kind: "unowned", ownerId: behavior.ownerId }
    }
    const details = this.conflictDetails(behavior, symbolComponents, ownerComponents)
    if (details.length === 0) return null
    const mappings = this.uniqueMappings([
      ...this.evidence.mappingsFor(behavior.symbolId),
      ...this.evidence.mappingsFor(behavior.ownerId),
    ])
    return { kind: "conflict", details, mappings }
  }

  private conflictDetails(
    behavior: IrBehaviorContract,
    symbolComponents: string[],
    ownerComponents: string[],
  ): string[] {
    const details: string[] = []
    if (symbolComponents.length >= 2) {
      details.push(`symbol maps to multiple components: ${this.componentLabels(symbolComponents)}`)
    }
    if (ownerComponents.length >= 2) {
      details.push(
        `owner ${this.ownerLabel(behavior)} maps to multiple components: ${this.componentLabels(ownerComponents)}`,
      )
    }
    if (
      symbolComponents.length === 1 &&
      ownerComponents.length === 1 &&
      symbolComponents[0] !== ownerComponents[0]
    ) {
      details.push(
        `symbol maps to ${this.evidence.componentLabel(symbolComponents[0] ?? "")} while owner maps to ${this.evidence.componentLabel(ownerComponents[0] ?? "")}`,
      )
    }
    return details
  }

  private componentLabels(componentIds: string[]): string {
    return componentIds
      .map((componentId) => this.evidence.componentLabel(componentId))
      .sort((left, right) => left.localeCompare(right))
      .join(", ")
  }

  private ownerLabel(behavior: IrBehaviorContract): string {
    return behavior.ownerId === null ? "owner" : this.evidence.label(behavior.ownerId)
  }

  private uniqueMappings(mappings: GeneratedMapping[]): GeneratedMapping[] {
    const byId = new Map<string, GeneratedMapping>()
    for (const mapping of mappings) byId.set(mapping.id, mapping)
    return [...byId.values()].sort((left, right) => left.id.localeCompare(right.id))
  }
}
