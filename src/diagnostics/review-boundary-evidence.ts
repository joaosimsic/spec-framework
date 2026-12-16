import type {
  IrBehaviorContract,
  IrBoundaries,
  IrBoundaryCrossing,
  IrBoundaryEndpoint,
  IrConfidence,
  IrElement,
  IrFindingEvidence,
  IrLineageNode,
} from "../analysis"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"

const CONFIDENCE_RANK: Record<IrConfidence, number> = {
  observed: 0,
  inferred: 1,
  ambiguous: 2,
  unknown: 3,
}

export interface BoundarySignalEvidenceInput {
  elements?: IrElement[]
  boundaries?: IrBoundaries
  lineage?: { nodes: IrLineageNode[] }
  behaviors?: IrBehaviorContract[]
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
}

export class BoundarySignalEvidence {
  readonly elements: Map<string, IrElement>
  readonly endpoints: Map<string, IrBoundaryEndpoint>
  readonly crossings: Map<string, IrBoundaryCrossing>
  readonly nodes: Map<string, IrLineageNode>
  readonly behaviors: Map<string, IrBehaviorContract>
  readonly components: Map<string, GeneratedConceptualElement>
  readonly ownership: Map<string, string>

  constructor(input: BoundarySignalEvidenceInput) {
    this.elements = new Map((input.elements ?? []).map((element) => [element.id, element] as const))
    this.endpoints = new Map(
      (input.boundaries?.endpoints ?? []).map((endpoint) => [endpoint.id, endpoint] as const),
    )
    this.crossings = new Map(
      (input.boundaries?.crossings ?? []).map((crossing) => [crossing.id, crossing] as const),
    )
    this.nodes = new Map((input.lineage?.nodes ?? []).map((node) => [node.id, node] as const))
    this.behaviors = new Map(
      (input.behaviors ?? []).map((behavior) => [behavior.id, behavior] as const),
    )
    this.components = new Map(
      (input.components ?? [])
        .filter((component) => component.type === "component")
        .map((component) => [component.id, component] as const),
    )
    this.ownership = this.ownershipMap(input.mappings, this.components)
  }

  componentForCrossing(crossing: IrBoundaryCrossing): string | undefined {
    return (
      this.ownership.get(crossing.owner.symbolId ?? "") ??
      this.ownership.get(crossing.owner.implementationId)
    )
  }

  ownerUnit(crossing: IrBoundaryCrossing): string {
    return (
      this.componentForCrossing(crossing) ??
      crossing.owner.symbolId ??
      crossing.owner.implementationId
    )
  }

  callableUnit(node: IrLineageNode): string | null {
    const symbolId = this.callableSymbol(node)
    if (symbolId === null) return null
    return this.ownership.get(symbolId) ?? symbolId
  }

  callableComponent(node: IrLineageNode): string | null {
    const symbolId = this.callableSymbol(node)
    if (symbolId === null) return null
    return this.ownership.get(symbolId) ?? null
  }

  anchorFor(crossing: IrBoundaryCrossing): IrFindingEvidence["anchor"] {
    const ownerId = crossing.owner.symbolId ?? crossing.owner.implementationId
    const element = this.elements.get(ownerId) ?? this.elements.get(crossing.owner.implementationId)
    if (element === undefined) return null
    return { file: element.filePath, line: crossing.line }
  }

  unknownsFor(crossing: IrBoundaryCrossing, endpoint: IrBoundaryEndpoint | undefined): string[] {
    if (endpoint === undefined) return [...crossing.unknowns]
    const target =
      endpoint.target.reason === null
        ? []
        : [`target ${endpoint.target.status}: ${endpoint.target.reason}`]
    return [...crossing.unknowns, ...endpoint.unknowns, ...target]
  }

  labelFor(identifier: string): string {
    const component = this.components.get(identifier)
    if (component !== undefined) return component.label
    const element = this.elements.get(identifier)
    return element?.name ?? element?.qualifiedName ?? identifier
  }

  combineConfidence(values: IrConfidence[]): IrConfidence {
    if (values.length === 0) return "unknown"
    return values.reduce((highest, current) =>
      CONFIDENCE_RANK[current] > CONFIDENCE_RANK[highest] ? current : highest,
    )
  }

  private callableSymbol(node: IrLineageNode): string | null {
    if (node.kind !== "callable" || node.ref === null) return null
    const behavior = this.behaviors.get(node.ref)
    return behavior?.symbolId ?? null
  }

  private ownershipMap(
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
}
