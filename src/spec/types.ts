import type { IrFlow } from "../analysis/ir"
import type { GeneratedBoundaries } from "./boundaries"
import type { GeneratedFinding } from "./findings"
import type { GeneratedLineage } from "./lineage"
import type {
  GeneratedBehaviorRecord,
  GeneratedContractRecord,
  GeneratedEvidence,
  GeneratedHypothesis,
  GeneratedUnknown,
  GeneratedVerificationRecord,
} from "./records"

export const GENERATED_SPEC_VERSION = 8

export type GeneratedLabelRole =
  | "SYSTEM"
  | "FAMILY"
  | "CLI"
  | "API"
  | "APP"
  | "HTTP"
  | "JOBS"
  | "ENTRY"
  | "CAPABILITY"
  | "DATA"
  | "EXTERNAL"
  | "UNCLASSIFIED"

export type GeneratedConfidence = "observed" | "inferred" | "ambiguous" | "unknown"

export const GENERATED_CONCEPTUAL_ELEMENT_TYPES = [
  "system",
  "subsystem",
  "component",
  "interface",
  "data_store",
  "external_system",
] as const

export type GeneratedConceptualElementType = (typeof GENERATED_CONCEPTUAL_ELEMENT_TYPES)[number]

export const GENERATED_RELATIONSHIP_TYPES = [
  "calls",
  "exposes",
  "implements",
  "imports",
  "inherits",
  "reads",
  "references",
  "uses_external",
  "writes",
] as const

export type GeneratedRelationshipType = (typeof GENERATED_RELATIONSHIP_TYPES)[number]

export interface GeneratedDataAccess {
  kind: "read" | "write"
  channel: string
  target: string
  evidence: string[]
  source?: string
  line?: number
}

export interface GeneratedConceptualElement {
  id: string
  type: GeneratedConceptualElementType
  label: string
  label_role: GeneratedLabelRole
  label_anchor: string
  label_evidence: string[]
  parent_id: string | null
  summary: string
  confidence: GeneratedConfidence
  status: GeneratedConfidence
  provenance: string
  evidence: string[]
  entry_points: string[]
  public_surface: string[]
  data_access: GeneratedDataAccess[]
  tests: string[]
  unknowns: string[]
}

export interface GeneratedRelationshipEvidence {
  kind: string
  reference: string
  file: string
  line: number
}

export interface GeneratedRelationship {
  id: string
  source_id: string
  target_id: string
  type: string
  resolution: string
  confidence: GeneratedConfidence
  provenance: string
  evidence: GeneratedRelationshipEvidence[]
}

export interface GeneratedSourceAnchor {
  file: string
  start_line: number
  start_column: number
  end_line: number
  end_column: number
}

export interface GeneratedBehaviorExpression {
  text: string
  anchor: GeneratedSourceAnchor
  fingerprint: string
  redacted: boolean
}

export interface GeneratedBehaviorParameter {
  name: string
  type: string
  optional: boolean
  rest: boolean
  default_value: string | null
}

export interface GeneratedBehaviorNode {
  id: string
  kind: string
  text: GeneratedBehaviorExpression | null
  anchor: GeneratedSourceAnchor
  callee_id?: string | null
}

export interface GeneratedBehaviorEdge {
  source_id: string
  target_id: string
  label: string | null
}

export interface GeneratedBehaviorContract {
  id: string
  symbol_id: string
  owner: string | null
  entry_points: string[]
  parameters: GeneratedBehaviorParameter[]
  returns: GeneratedBehaviorExpression[]
  throws: GeneratedBehaviorExpression[]
  side_effects: GeneratedBehaviorExpression[]
  data_access: GeneratedDataAccess[]
  external_calls: string[]
  nodes: GeneratedBehaviorNode[]
  edges: GeneratedBehaviorEdge[]
  tests: string[]
  unknowns: string[]
  confidence: GeneratedConfidence
  evidence: string[]
}

export interface GeneratedCoverage {
  mapped: string[]
  partial: string[]
  unmapped: string[]
  unassigned: string[]
  stale: string[]
  ambiguous: string[]
  entry_points_without_sinks: string[]
  behavior_without_implementation: string[]
  external_systems: string[]
}

export interface GeneratedArchitecture {
  system: GeneratedConceptualElement
  subsystems: GeneratedConceptualElement[]
  components: GeneratedConceptualElement[]
  interfaces: GeneratedConceptualElement[]
  data_stores: GeneratedConceptualElement[]
  external_systems: GeneratedConceptualElement[]
  relationships: GeneratedRelationship[]
  coverage: GeneratedCoverage
}

export interface GeneratedImplementationFile {
  id: string
  path: string
  language: string
}

export interface GeneratedImplementationSymbol {
  id: string
  file_id: string
  type: string
  name: string
  qualified_name: string
  signature: string
  start_line: number
  end_line: number
  visibility: string
  exported: boolean
}

export interface GeneratedImplementation {
  files: GeneratedImplementationFile[]
  symbols: GeneratedImplementationSymbol[]
}

export interface GeneratedMapping {
  id: string
  conceptual_id: string
  implementation_id: string
  confidence: GeneratedConfidence
  evidence: string[]
  provenance: string
}

export interface GeneratedSpecSnapshot {
  id: string
  project_id: string
  commit: string
  dirty: boolean
  analyzer: string
  analyzer_version: string
  schema_version: number
}

export interface GeneratedSpecProject {
  id: string
  name: string
  root: string
  language: string
}

export interface GeneratedSpec {
  version: typeof GENERATED_SPEC_VERSION
  snapshot: GeneratedSpecSnapshot
  project: GeneratedSpecProject
  architecture: GeneratedArchitecture
  boundaries: GeneratedBoundaries
  lineage: GeneratedLineage
  implementation: GeneratedImplementation
  mappings: GeneratedMapping[]
  hypotheses: GeneratedHypothesis[]
  requirements: GeneratedBehaviorRecord[]
  behaviors: GeneratedBehaviorContract[]
  contracts: GeneratedContractRecord[]
  verification: GeneratedVerificationRecord[]
  flows: IrFlow[]
  findings: GeneratedFinding[]
  evidence: GeneratedEvidence[]
  unknowns: GeneratedUnknown[]
}
