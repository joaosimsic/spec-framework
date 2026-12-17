import type {
  IrBehaviorContract,
  IrElement,
  IrEntryPoint,
  IrFinding,
  IrFindingEvidence,
  IrFindingScope,
} from "../analysis"
import type { GeneratedConceptualElement, GeneratedCoverage, GeneratedMapping } from "../spec"

export interface OwnershipSignalInput {
  elements?: IrElement[]
  entryPoints?: IrEntryPoint[]
  behaviors?: IrBehaviorContract[]
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
  coverage?: GeneratedCoverage
}

export interface OwnershipFindingInput {
  ruleId: string
  title: string
  scope: IrFindingScope
  affected: string[]
  evidence: IrFindingEvidence[]
  explanation: string
  recommendation: string
  confidence?: IrFinding["confidence"]
  unknowns: string[]
}

export type BehaviorOwnershipProblem =
  | { kind: "unowned"; ownerId: string | null }
  | { kind: "conflict"; details: string[]; mappings: GeneratedMapping[] }
