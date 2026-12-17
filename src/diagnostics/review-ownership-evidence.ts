import type {
  IrBehaviorContract,
  IrElement,
  IrEntryPoint,
  IrFinding,
  IrFindingEvidence,
  IrFindingEvidenceAnchor,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"
import type { OwnershipFindingInput, OwnershipSignalInput } from "./review-ownership-types"

export class OwnershipSignalEvidence {
  readonly elements: Map<string, IrElement>
  readonly entryPoints: Map<string, IrEntryPoint>
  readonly components: Map<string, GeneratedConceptualElement>
  private readonly componentMappings: Map<string, GeneratedMapping[]>
  private readonly mappingsProvided: boolean

  constructor(input: OwnershipSignalInput) {
    this.elements = new Map((input.elements ?? []).map((element) => [element.id, element] as const))
    this.entryPoints = new Map(
      (input.entryPoints ?? []).map((entryPoint) => [entryPoint.id, entryPoint] as const),
    )
    this.components = new Map(
      (input.components ?? [])
        .filter((component) => component.type === "component")
        .map((component) => [component.id, component] as const),
    )
    this.mappingsProvided = input.mappings !== undefined
    this.componentMappings = this.mappingIndex(input.mappings)
  }

  hasOwnershipDomain(): boolean {
    return this.components.size > 0 && this.mappingsProvided
  }

  componentIds(implementationId: string | null): string[] {
    if (implementationId === null) return []
    const mappings = this.componentMappings.get(implementationId) ?? []
    return [...new Set(mappings.map((mapping) => mapping.conceptual_id))].sort()
  }

  mappingsFor(implementationId: string | null): GeneratedMapping[] {
    if (implementationId === null) return []
    return [...(this.componentMappings.get(implementationId) ?? [])]
  }

  isOwned(behavior: IrBehaviorContract): boolean {
    if (this.componentIds(behavior.symbolId).length > 0) return true
    return this.componentIds(behavior.ownerId).length > 0
  }

  isUnowned(behavior: IrBehaviorContract): boolean {
    return !this.isOwned(behavior)
  }

  label(identifier: string): string {
    const component = this.components.get(identifier)
    if (component !== undefined) return component.label
    const element = this.elements.get(identifier)
    return element?.name ?? element?.qualifiedName ?? identifier
  }

  componentLabel(componentId: string): string {
    return this.components.get(componentId)?.label ?? componentId
  }

  entryLabel(entryPointId: string): string {
    return this.entryPoints.get(entryPointId)?.label ?? entryPointId
  }

  behaviorAnchor(behavior: IrBehaviorContract): IrFindingEvidenceAnchor | null {
    const element = this.elements.get(behavior.symbolId)
    const fallback = behavior.evidence[0]
    const file = element?.filePath ?? fallback?.filePath
    if (file === undefined) return null
    return { file, line: Math.max(1, fallback?.startLine ?? element?.startLine ?? 1) }
  }

  implementationAnchor(identifier: string): IrFindingEvidenceAnchor | null {
    const element = this.elements.get(identifier)
    if (element !== undefined) {
      return { file: element.filePath, line: Math.max(1, element.startLine) }
    }
    if (!identifier.startsWith("FILE-")) return null
    return { file: identifier.slice("FILE-".length), line: 1 }
  }

  entryAnchor(entryPointId: string): IrFindingEvidenceAnchor | null {
    const entryPoint = this.entryPoints.get(entryPointId)
    if (entryPoint === undefined) return null
    return this.implementationAnchor(entryPoint.nodeId)
  }

  finding(input: OwnershipFindingInput): IrFinding {
    const affectedIds = [...new Set(input.affected)].sort()
    return {
      id: IrIdentity.finding(input.ruleId, "unclear_ownership", input.scope, affectedIds),
      rule_id: input.ruleId,
      category: "unclear_ownership",
      family: "deterministic",
      title: input.title,
      severity: "warning",
      scope: input.scope,
      affected_ids: affectedIds,
      evidence: this.sortedEvidence(input.evidence),
      explanation: input.explanation,
      recommendation: input.recommendation,
      confidence: input.confidence ?? "inferred",
      unknowns: [...new Set(input.unknowns)].sort(),
      comparative: null,
    }
  }

  private mappingIndex(mappings: GeneratedMapping[] | undefined): Map<string, GeneratedMapping[]> {
    const values = new Map<string, GeneratedMapping[]>()
    for (const mapping of mappings ?? []) {
      if (!this.components.has(mapping.conceptual_id)) continue
      const current = values.get(mapping.implementation_id) ?? []
      current.push(mapping)
      values.set(mapping.implementation_id, current)
    }
    return new Map(
      [...values.entries()].map(([implementationId, entries]) => [
        implementationId,
        [...entries].sort((left, right) =>
          `${left.id}\u0000${left.conceptual_id}`.localeCompare(
            `${right.id}\u0000${right.conceptual_id}`,
          ),
        ),
      ]),
    )
  }

  private sortedEvidence(values: IrFindingEvidence[]): IrFindingEvidence[] {
    const byKey = new Map<string, IrFindingEvidence>()
    for (const item of values) {
      byKey.set(
        `${item.ref ?? ""}\u0000${item.anchor?.file ?? ""}\u0000${item.anchor?.line ?? 0}\u0000${item.note}`,
        item,
      )
    }
    return [...byKey.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, item]) => item)
  }
}
