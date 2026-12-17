import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
  type IrFindingEvidenceAnchor,
  type IrFindingScope,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"

export interface ConsistencySignalInput {
  elements?: IrElement[]
  behaviors?: IrBehaviorContract[]
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
}

export interface ConsistencyFindingInput {
  ruleId: string
  title: string
  scope: IrFindingScope
  affected: string[]
  evidence: IrFindingEvidence[]
  explanation: string
  recommendation: string
  unknowns: string[]
  confidence?: IrFinding["confidence"]
}

export class ConsistencySignalEvidence {
  readonly elements: Map<string, IrElement>
  readonly ownership: Map<string, string>
  private readonly components: Map<string, GeneratedConceptualElement>

  constructor(input: ConsistencySignalInput) {
    this.elements = new Map((input.elements ?? []).map((element) => [element.id, element] as const))
    this.components = new Map(
      (input.components ?? [])
        .filter((component) => component.type === "component")
        .map((component) => [component.id, component] as const),
    )
    this.ownership = this.ownershipMap(input.mappings)
  }

  label(symbolId: string): string {
    const element = this.elements.get(symbolId)
    return element?.name ?? element?.qualifiedName ?? symbolId
  }

  ownerLabel(ownerId: string): string {
    const element = this.elements.get(ownerId)
    return element?.name ?? element?.qualifiedName ?? ownerId
  }

  anchor(behavior: IrBehaviorContract, line?: number): IrFindingEvidenceAnchor | null {
    const element = this.elements.get(behavior.symbolId)
    const fallback = behavior.evidence[0]
    const file = element?.filePath ?? fallback?.filePath
    if (file === undefined) return null
    return { file, line: line ?? fallback?.startLine ?? element?.startLine ?? 1 }
  }

  scope(symbolIds: string[]): IrFindingScope {
    const componentIds = [
      ...new Set(
        symbolIds
          .map((symbolId) => this.ownership.get(symbolId))
          .filter((componentId): componentId is string => componentId !== undefined),
      ),
    ]
    if (componentIds.length !== 1) return FindingScopeFactory.empty()
    const componentId = componentIds[0]
    if (componentId === undefined) return FindingScopeFactory.empty()
    return FindingScopeFactory.empty({ component_id: componentId })
  }

  finding(input: ConsistencyFindingInput): IrFinding {
    const affectedIds = [...new Set(input.affected)].sort()
    return {
      id: IrIdentity.finding(input.ruleId, "consistency_drift", input.scope, affectedIds),
      rule_id: input.ruleId,
      category: "consistency_drift",
      family: "deterministic",
      title: input.title,
      severity: "warning",
      scope: input.scope,
      affected_ids: affectedIds,
      evidence: input.evidence,
      explanation: input.explanation,
      recommendation: input.recommendation,
      confidence: input.confidence ?? "inferred",
      unknowns: [...new Set(input.unknowns)].sort(),
      comparative: null,
    }
  }

  private ownershipMap(mappings: GeneratedMapping[] | undefined): Map<string, string> {
    const ownership = new Map<string, string>()
    for (const mapping of mappings ?? []) {
      if (this.components.size > 0) {
        if (!this.components.has(mapping.conceptual_id)) continue
      } else if (!mapping.conceptual_id.startsWith("CMP-")) {
        continue
      }
      ownership.set(mapping.implementation_id, mapping.conceptual_id)
    }
    return ownership
  }
}
