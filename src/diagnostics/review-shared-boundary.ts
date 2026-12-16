import {
  FindingScopeFactory,
  type IrBoundaries,
  type IrBoundaryCrossing,
  type IrConfidence,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"

const CONFIDENCE_RANK: Record<IrConfidence, number> = {
  observed: 0,
  inferred: 1,
  ambiguous: 2,
  unknown: 3,
}

export interface SharedBoundarySignalInput {
  elements?: IrElement[]
  boundaries?: IrBoundaries
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
}

interface SharedBoundaryGroup {
  endpointId: string
  componentIds: Set<string>
  owners: Map<string, string>
  crossings: IrBoundaryCrossing[]
  unknowns: string[]
}

export class SharedBoundarySignal {
  run(input: SharedBoundarySignalInput): IrFinding[] {
    if (input.boundaries === undefined) return []
    const components = new Map(
      (input.components ?? [])
        .filter((component) => component.type === "component")
        .map((component) => [component.id, component] as const),
    )
    const ownership = this.ownership(input.mappings, components)
    const elements = new Map(
      (input.elements ?? []).map((element) => [element.id, element] as const),
    )
    const endpoints = new Map(
      input.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint] as const),
    )
    const groups = new Map<string, SharedBoundaryGroup>()
    for (const crossing of input.boundaries.crossings) {
      const endpoint = endpoints.get(crossing.endpointId)
      if (endpoint === undefined) continue
      const ownerId =
        ownership.get(crossing.owner.symbolId ?? "") ??
        ownership.get(crossing.owner.implementationId)
      if (ownerId === undefined) continue
      const group = groups.get(endpoint.id) ?? {
        endpointId: endpoint.id,
        componentIds: new Set<string>(),
        owners: new Map<string, string>(),
        crossings: [],
        unknowns: [],
      }
      group.componentIds.add(ownerId)
      group.owners.set(crossing.id, ownerId)
      group.crossings.push(crossing)
      const endpointUnknowns = [
        ...endpoint.unknowns,
        ...(endpoint.target.reason === null
          ? []
          : [`target ${endpoint.target.status}: ${endpoint.target.reason}`]),
      ]
      group.unknowns.push(...crossing.unknowns, ...endpointUnknowns)
      groups.set(endpoint.id, group)
    }
    return [...groups.values()]
      .filter((group) => group.componentIds.size >= 2)
      .map((group) => this.finding(group, endpoints, elements, components))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private finding(
    group: SharedBoundaryGroup,
    endpoints: Map<string, IrBoundaries["endpoints"][number]>,
    elements: Map<string, IrElement>,
    components: Map<string, GeneratedConceptualElement>,
  ): IrFinding {
    const endpoint = endpoints.get(group.endpointId)
    const crossings = [...group.crossings].sort((left, right) => left.id.localeCompare(right.id))
    const affected = [...new Set(crossings.map((crossing) => crossing.id))].sort()
    const labels = [...group.componentIds]
      .map((id) => components.get(id)?.label ?? id)
      .sort((left, right) => left.localeCompare(right))
    const evidence: IrFindingEvidence[] = crossings.map((crossing) => {
      const ownerId = crossing.owner.symbolId ?? crossing.owner.implementationId
      const element = elements.get(ownerId) ?? elements.get(crossing.owner.implementationId)
      const componentId = group.owners.get(crossing.id) ?? null
      const label =
        componentId === null
          ? "an unmapped component"
          : (components.get(componentId)?.label ?? componentId)
      return {
        ref: crossing.id,
        anchor: element === undefined ? null : { file: element.filePath, line: crossing.line },
        note: `${crossing.resolution} ${endpoint?.channel ?? "unknown"} ${crossing.role} crossing owned by ${label}`,
      }
    })
    const unknowns = [
      ...new Set(group.unknowns),
      "Shared boundary access is derived from component mappings and may be intentional through a shared interface or capability.",
    ].sort()
    const channel = endpoint?.channel ?? "unknown"
    const endpointLabel = endpoint?.label ?? group.endpointId
    return {
      id: IrIdentity.finding(
        "REV-009",
        "boundary_violation",
        FindingScopeFactory.empty(),
        affected,
      ),
      rule_id: "REV-009",
      category: "boundary_violation",
      family: "deterministic",
      title: "Shared boundary ownership",
      severity: "warning",
      scope: FindingScopeFactory.empty(),
      affected_ids: affected,
      evidence,
      explanation: `${labels.join(", ")} each own boundary crossings to the same ${channel} endpoint: ${endpointLabel}.`,
      recommendation:
        "Confirm one owner for the boundary or expose a shared interface or capability instead of direct access from multiple components.",
      confidence: this.combineConfidence(crossings.map((crossing) => crossing.confidence)),
      unknowns,
      comparative: null,
    }
  }

  private ownership(
    mappings: GeneratedMapping[] | undefined,
    components: Map<string, GeneratedConceptualElement>,
  ): Map<string, string> {
    const ownership = new Map<string, string>()
    for (const mapping of mappings ?? []) {
      if (!components.has(mapping.conceptual_id)) continue
      ownership.set(mapping.implementation_id, mapping.conceptual_id)
    }
    return ownership
  }

  private combineConfidence(values: IrConfidence[]): IrConfidence {
    if (values.length === 0) return "unknown"
    return values.reduce((highest, current) =>
      CONFIDENCE_RANK[current] > CONFIDENCE_RANK[highest] ? current : highest,
    )
  }
}
