import type { IrFinding, IrFlow } from "../analysis/ir"
import type {
  GeneratedBehaviorRecord,
  GeneratedContractRecord,
  GeneratedEvidence,
  GeneratedHypothesis,
  GeneratedUnknown,
  GeneratedVerificationRecord,
} from "./records"

export const GENERATED_SPEC_VERSION = 3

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

export type GeneratedConceptualElementType =
  "system" | "subsystem" | "component" | "interface" | "data_store" | "external_system"

export interface GeneratedDataAccess {
  kind: "read" | "write"
  channel: string
  target: string
  evidence: string[]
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
  implementation: GeneratedImplementation
  mappings: GeneratedMapping[]
  hypotheses: GeneratedHypothesis[]
  requirements: GeneratedBehaviorRecord[]
  contracts: GeneratedContractRecord[]
  verification: GeneratedVerificationRecord[]
  flows: IrFlow[]
  findings: IrFinding[]
  evidence: GeneratedEvidence[]
  unknowns: GeneratedUnknown[]
}
