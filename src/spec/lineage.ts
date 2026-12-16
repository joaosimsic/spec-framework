import type { GeneratedConfidence } from "./types"

export const GENERATED_LINEAGE_NODE_KINDS = [
  "endpoint",
  "crossing",
  "callable",
  "condition",
  "loop",
  "state",
  "unknown",
] as const

export type GeneratedLineageNodeKind = (typeof GENERATED_LINEAGE_NODE_KINDS)[number]

export const GENERATED_LINEAGE_PATH_STATUSES = ["complete", "unresolved", "truncated"] as const
export type GeneratedLineagePathStatus = (typeof GENERATED_LINEAGE_PATH_STATUSES)[number]

export const GENERATED_LINEAGE_UNKNOWN_KINDS = [
  "unresolved-call",
  "unresolved-target",
  "unresolved-branch",
  "cutoff-limit",
] as const

export type GeneratedLineageUnknownKind = (typeof GENERATED_LINEAGE_UNKNOWN_KINDS)[number]

export const GENERATED_LINEAGE_STATE_OPERATIONS = ["read", "write", "declare", "mutate"] as const

export type GeneratedLineageStateOperation = (typeof GENERATED_LINEAGE_STATE_OPERATIONS)[number]

export interface GeneratedLineageBranch {
  condition: string | null
  case: string | null
  edge: string | null
}

export interface GeneratedLineageState {
  operation: GeneratedLineageStateOperation
  target: string
  ref: string | null
}

export interface GeneratedLineageStep {
  node_id: string
  branch: GeneratedLineageBranch
  state: GeneratedLineageState | null
}

export interface GeneratedLineageUnknown {
  kind: GeneratedLineageUnknownKind
  node_id: string | null
  detail: string
}

export interface GeneratedLineageNode {
  id: string
  kind: GeneratedLineageNodeKind
  ref: string | null
  label: string
  evidence: string[]
  confidence: GeneratedConfidence
  unknowns: string[]
}

export interface GeneratedLineagePath {
  id: string
  entry_point_id: string
  source_crossing_id: string
  sink_crossing_id: string | null
  status: GeneratedLineagePathStatus
  steps: GeneratedLineageStep[]
  unknowns: GeneratedLineageUnknown[]
  evidence: string[]
  confidence: GeneratedConfidence
}

export interface GeneratedLineage {
  nodes: GeneratedLineageNode[]
  paths: GeneratedLineagePath[]
}
