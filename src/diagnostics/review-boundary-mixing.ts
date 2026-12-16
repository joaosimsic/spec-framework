import {
  FindingScopeFactory,
  type IrBoundaries,
  type IrBoundaryCrossing,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"
import { BoundarySignalEvidence } from "./review-boundary-evidence"

export interface MixedBoundarySignalInput {
  elements?: IrElement[]
  boundaries?: IrBoundaries
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
}

interface MixedBoundaryGroup {
  ownerId: string
  symbolId: string | null
  componentId: string | null
  sources: IrBoundaryCrossing[]
  sinks: IrBoundaryCrossing[]
  unknowns: string[]
}

export class MixedBoundarySignal {
  run(input: MixedBoundarySignalInput): IrFinding[] {
    if (input.boundaries === undefined) return []
    const evidence = new BoundarySignalEvidence(input)
    const groups = new Map<string, MixedBoundaryGroup>()
    for (const crossing of input.boundaries.crossings) {
      this.collect(groups, crossing, evidence)
    }
    return [...groups.values()]
      .filter((group) => group.sources.length > 0 && group.sinks.length > 0)
      .map((group) => this.finding(group, evidence))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private collect(
    groups: Map<string, MixedBoundaryGroup>,
    crossing: IrBoundaryCrossing,
    evidence: BoundarySignalEvidence,
  ): void {
    const ownerId = crossing.owner.symbolId ?? crossing.owner.implementationId
    const group = groups.get(ownerId) ?? {
      ownerId,
      symbolId: crossing.owner.symbolId,
      componentId: evidence.componentForCrossing(crossing) ?? null,
      sources: [],
      sinks: [],
      unknowns: [],
    }
    if (crossing.role === "source") group.sources.push(crossing)
    if (crossing.role === "sink") group.sinks.push(crossing)
    const endpoint = evidence.endpoints.get(crossing.endpointId)
    group.unknowns.push(...evidence.unknownsFor(crossing, endpoint))
    groups.set(ownerId, group)
  }

  private finding(group: MixedBoundaryGroup, evidence: BoundarySignalEvidence): IrFinding {
    const crossings = [...group.sources, ...group.sinks].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    const affected = [...new Set(crossings.map((crossing) => crossing.id))].sort()
    const scope =
      group.symbolId === null
        ? FindingScopeFactory.empty(
            group.componentId === null ? {} : { component_id: group.componentId },
          )
        : FindingScopeFactory.empty({ symbol_id: group.symbolId })
    const ownerLabel = evidence.labelFor(group.ownerId)
    const sourceChannels = this.channels(group.sources, evidence)
    const sinkChannels = this.channels(group.sinks, evidence)
    const items: IrFindingEvidence[] = crossings.map((crossing) => {
      const endpoint = evidence.endpoints.get(crossing.endpointId)
      return {
        ref: crossing.id,
        anchor: evidence.anchorFor(crossing),
        note: `${crossing.resolution} ${endpoint?.channel ?? "unknown"} ${crossing.role} crossing handled by ${ownerLabel}`,
      }
    })
    const unknowns = [
      ...new Set(group.unknowns),
      "Mixed source and sink boundary responsibilities are static structure and may be intentional for a focused adapter or relay.",
    ].sort()
    return {
      id: IrIdentity.finding("REV-010", "boundary_violation", scope, affected),
      rule_id: "REV-010",
      category: "boundary_violation",
      family: "deterministic",
      title: "Mixed boundary responsibility",
      severity: "warning",
      scope,
      affected_ids: affected,
      evidence: items,
      explanation: `${ownerLabel} mixes ${sourceChannels.join(", ")} source and ${sinkChannels.join(", ")} sink boundary crossings in one owner.`,
      recommendation:
        "Separate inbound source handling and outbound sink effects behind distinct capabilities or interfaces, or confirm the mixed responsibility is intentional.",
      confidence: evidence.combineConfidence(crossings.map((crossing) => crossing.confidence)),
      unknowns,
      comparative: null,
    }
  }

  private channels(crossings: IrBoundaryCrossing[], evidence: BoundarySignalEvidence): string[] {
    return [
      ...new Set(
        crossings.map(
          (crossing) => evidence.endpoints.get(crossing.endpointId)?.channel ?? "unknown",
        ),
      ),
    ].sort()
  }
}
