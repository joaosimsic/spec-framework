import type { IrConfidence } from "./ir"

export const IR_FINDING_CATEGORIES = [
  "duplicate_behavior",
  "scattered_behavior",
  "boundary_violation",
  "boundary_bypass",
  "unexpected_lineage",
  "logic_inefficiency",
  "consistency_drift",
  "unclear_ownership",
  "unknown_boundary",
  "runtime_dead_behavior",
  "runtime_unexpected_path",
  "runtime_resolved_unknown",
] as const

export type IrFindingCategory = (typeof IR_FINDING_CATEGORIES)[number]

export const IR_FINDING_FAMILIES = ["deterministic", "ai_hypothesis"] as const
export type IrFindingFamily = (typeof IR_FINDING_FAMILIES)[number]

export const IR_FINDING_CHANGES = ["new", "persisted", "changed", "resolved"] as const
export type IrFindingChange = (typeof IR_FINDING_CHANGES)[number]

export const IR_FINDING_SEVERITIES = ["error", "warning"] as const
export type IrFindingSeverity = (typeof IR_FINDING_SEVERITIES)[number]

export const IR_FINDING_SCOPE_KEYS = [
  "entry_point_id",
  "component_id",
  "symbol_id",
  "lineage_path_id",
  "scenario_id",
  "session_id",
] as const
export type IrFindingScopeKey = (typeof IR_FINDING_SCOPE_KEYS)[number]

export interface IrFindingScope {
  entry_point_id: string | null
  component_id: string | null
  symbol_id: string | null
  lineage_path_id: string | null
  scenario_id: string | null
  session_id: string | null
}

export interface IrFindingEvidenceAnchor {
  file: string
  line: number
}

export interface IrFindingEvidence {
  ref: string | null
  anchor: IrFindingEvidenceAnchor | null
  note: string
}

export interface IrFindingEvidenceDelta {
  change: "added" | "removed"
  evidence: IrFindingEvidence
}

export interface IrFindingComparative {
  base_snapshot_id: string
  base_finding_id: string
  change: IrFindingChange
  evidence_delta: IrFindingEvidenceDelta[]
}

export interface IrFinding {
  id: string
  rule_id: string
  category: IrFindingCategory
  family: IrFindingFamily
  title: string
  severity: IrFindingSeverity
  scope: IrFindingScope
  affected_ids: string[]
  evidence: IrFindingEvidence[]
  explanation: string
  recommendation: string
  confidence: IrConfidence
  unknowns: string[]
  comparative: IrFindingComparative | null
  provider?: string
  model?: string
  prompt_version?: string
  input_hashes?: string[]
}

export class FindingScopeFactory {
  static empty(overrides: Partial<IrFindingScope> = {}): IrFindingScope {
    return {
      entry_point_id: null,
      component_id: null,
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: null,
      session_id: null,
      ...overrides,
    }
  }

  static forAffected(affected: string[]): IrFindingScope {
    const ids = [...new Set(affected)].sort()
    const single = ids.length === 1 ? ids[0] : undefined
    if (single === undefined) return this.empty()
    if (single.startsWith("ENTRY-")) return this.empty({ entry_point_id: single })
    if (single.startsWith("CMP-")) return this.empty({ component_id: single })
    if (single.startsWith("SYM-")) return this.empty({ symbol_id: single })
    if (single.startsWith("LIN-")) return this.empty({ lineage_path_id: single })

    return this.empty()
  }
}
