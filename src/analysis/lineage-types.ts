import type { IrConfidence } from "./ir"

export const IR_LINEAGE_NODE_KINDS = [
  "endpoint",
  "crossing",
  "callable",
  "condition",
  "loop",
  "state",
  "unknown",
] as const

export type IrLineageNodeKind = (typeof IR_LINEAGE_NODE_KINDS)[number]

export const IR_LINEAGE_PATH_STATUSES = ["complete", "unresolved", "truncated"] as const
export type IrLineagePathStatus = (typeof IR_LINEAGE_PATH_STATUSES)[number]

export const IR_LINEAGE_UNKNOWN_KINDS = [
  "unresolved-call",
  "unresolved-target",
  "unresolved-branch",
  "cutoff-limit",
] as const

export type IrLineageUnknownKind = (typeof IR_LINEAGE_UNKNOWN_KINDS)[number]

export const IR_LINEAGE_STATE_OPERATIONS = ["read", "write", "declare", "mutate"] as const
export type IrLineageStateOperation = (typeof IR_LINEAGE_STATE_OPERATIONS)[number]

export interface IrLineageBranch {
  condition: string | null
  case: string | null
  edge: string | null
}

export interface IrLineageState {
  operation: IrLineageStateOperation
  target: string
  ref: string | null
}

export interface IrLineageStep {
  node_id: string
  branch: IrLineageBranch
  state: IrLineageState | null
}

export interface IrLineageUnknown {
  kind: IrLineageUnknownKind
  node_id: string | null
  detail: string
}

export interface IrLineageNode {
  id: string
  kind: IrLineageNodeKind
  ref: string | null
  label: string
  evidence: string[]
  provenance: string
  confidence: IrConfidence
  unknowns: string[]
}

export interface IrLineagePath {
  id: string
  entry_point_id: string
  source_crossing_id: string
  sink_crossing_id: string | null
  status: IrLineagePathStatus
  steps: IrLineageStep[]
  unknowns: IrLineageUnknown[]
  evidence: string[]
  confidence: IrConfidence
}

export interface IrLineage {
  nodes: IrLineageNode[]
  paths: IrLineagePath[]
}

export interface LineageScaleLimits {
  maxExpansionsPerEntry: number
  maxPathsPerEntry: number
  maxStepsPerPath: number
  maxPathsTotal: number
}

export const DEFAULT_LINEAGE_SCALE_LIMITS: LineageScaleLimits = {
  maxExpansionsPerEntry: 1000,
  maxPathsPerEntry: 50,
  maxStepsPerPath: 64,
  maxPathsTotal: 5000,
}
