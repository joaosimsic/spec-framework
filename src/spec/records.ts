import type { GeneratedConfidence } from "./types"

export type GeneratedContractKind =
  | "cli"
  | "http_routes"
  | "json_schema"
  | "library_api"
  | "package_exports"
  | "type_definition"
  | "value_definition"

export type GeneratedVerificationMethod =
  "compiler" | "test" | "analysis" | "inspection" | "external"

export type GeneratedVerificationResult = "passed" | "failed" | "unknown"

export interface GeneratedEvidence {
  id: string
  kind: string
  reference: string
  file: string
  line: number
  hash: string
}

export interface GeneratedBehaviorRecord {
  id: string
  kind: "observed_behavior"
  title: string
  statement: string
  component: string | null
  entry_point: string | null
  evidence: string[]
  confidence: GeneratedConfidence
  status: GeneratedConfidence
  unknowns: string[]
}

export interface GeneratedContractRecord {
  id: string
  kind: GeneratedContractKind
  title: string
  owner: string | null
  surface: string[]
  evidence: string[]
  confidence: GeneratedConfidence
  status: GeneratedConfidence
  unknowns?: string[]
}

export interface GeneratedVerificationRecord {
  id: string
  method: GeneratedVerificationMethod
  title: string
  target: string
  result: GeneratedVerificationResult
  evidence: string[]
  confidence: GeneratedConfidence
  status: GeneratedConfidence
}

export interface GeneratedUnknown {
  id: string
  reason: string
  source: string
  confidence: GeneratedConfidence
}

export interface GeneratedHypothesisEvidence {
  element_id: string
  file_path: string
  line: number
}

export interface GeneratedHypothesis {
  id: string
  conceptual_id: string
  text: string
  evidence: GeneratedHypothesisEvidence[]
  confidence: number
  provider: string
  model: string
  prompt_version: string
  input_hashes: string[]
  status: string
}
