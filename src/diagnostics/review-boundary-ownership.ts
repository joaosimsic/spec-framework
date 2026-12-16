import {
  FindingScopeFactory,
  type IrBoundaryChannel,
  type IrBoundaries,
  type IrBoundaryRole,
  type IrConfidence,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"
import type { BoundaryOwnershipRule } from "./config"

const CONFIDENCE_RANK: Record<IrConfidence, number> = {
  observed: 0,
  inferred: 1,
  ambiguous: 2,
  unknown: 3,
}

export interface BoundaryOwnershipSignalInput {
  elements?: IrElement[]
  boundaries?: IrBoundaries
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
  rules?: BoundaryOwnershipRule[]
}

interface OwnershipGroup {
  componentId: string
  channel: string
  role: IrBoundaryRole
  crossings: IrBoundaries["crossings"]
  unknowns: string[]
}

export class BoundaryOwnershipSignal {
  run(input: BoundaryOwnershipSignalInput): IrFinding[] {
    const rules = input.rules ?? []
    if (rules.length === 0 || input.boundaries === undefined) return []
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
    const groups = new Map<string, OwnershipGroup>()
    for (const crossing of input.boundaries.crossings) {
      const componentId =
        ownership.get(crossing.owner.symbolId ?? "") ??
        ownership.get(crossing.owner.implementationId)
      if (componentId === undefined) continue
      const endpoint = endpoints.get(crossing.endpointId)
      const channel = endpoint?.channel ?? "unknown"
      if (
        !rules.some((rule) => this.matches(rule, componentId, components, channel, crossing.role))
      ) {
        continue
      }
      const key = `${componentId}\u0000${channel}\u0000${crossing.role}`
      const existing = groups.get(key) ?? {
        componentId,
        channel,
        role: crossing.role,
        crossings: [],
        unknowns: [],
      }
      existing.crossings.push(crossing)
      existing.unknowns.push(
        ...crossing.unknowns,
        ...(endpoint === undefined
          ? []
          : [
              ...endpoint.unknowns,
              ...(endpoint.target.reason === null
                ? []
                : [`target ${endpoint.target.status}: ${endpoint.target.reason}`]),
            ]),
      )
      groups.set(key, existing)
    }
    return [...groups.values()]
      .map((group) => this.finding(group, elements, components))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private matches(
    rule: BoundaryOwnershipRule,
    componentId: string,
    components: Map<string, GeneratedConceptualElement>,
    channel: IrBoundaryChannel | string,
    role: IrBoundaryRole,
  ): boolean {
    if (rule.channel !== channel || rule.role !== role) return false
    const label = components.get(componentId)?.label
    return rule.component === componentId || (label !== undefined && rule.component === label)
  }

  private finding(
    group: OwnershipGroup,
    elements: Map<string, IrElement>,
    components: Map<string, GeneratedConceptualElement>,
  ): IrFinding {
    const crossings = [...group.crossings].sort((left, right) => left.id.localeCompare(right.id))
    const affected = [...new Set(crossings.map((crossing) => crossing.id))].sort()
    const scope = FindingScopeFactory.empty({ component_id: group.componentId })
    const label = components.get(group.componentId)?.label ?? group.componentId
    const evidence: IrFindingEvidence[] = crossings.map((crossing) => {
      const ownerId = crossing.owner.symbolId ?? crossing.owner.implementationId
      const element = elements.get(ownerId) ?? elements.get(crossing.owner.implementationId)
      return {
        ref: crossing.id,
        anchor: element === undefined ? null : { file: element.filePath, line: crossing.line },
        note: `${crossing.resolution} ${group.channel} ${group.role} crossing forbidden for ${label}`,
      }
    })
    const unknowns = [...new Set(group.unknowns)].sort()
    unknowns.push("Configured boundary ownership is review policy, not proof of runtime behavior.")
    return {
      id: IrIdentity.finding("REV-006", "boundary_violation", scope, affected),
      rule_id: "REV-006",
      category: "boundary_violation",
      family: "deterministic",
      title: "Boundary ownership violation",
      severity: "warning",
      scope,
      affected_ids: affected,
      evidence,
      explanation: `${label} has ${crossings.length} ${group.channel} ${group.role} boundary crossing${crossings.length === 1 ? "" : "s"} forbidden by configured ownership policy.`,
      recommendation:
        "Move the boundary access to its owning component or update the configured ownership policy if the access is intentional.",
      confidence: this.combineConfidence(crossings.map((crossing) => crossing.confidence)),
      unknowns: [...new Set(unknowns)].sort(),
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
