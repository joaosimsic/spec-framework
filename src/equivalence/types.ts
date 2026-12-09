import type { GeneratedSourceAnchor, GeneratedSpec } from "../spec"

export type EquivalenceLevel = "A" | "B2"

export type EquivalenceStatus =
  "represented" | "missing" | "wrong" | "unknown" | "not_applicable" | "redacted_equivalent"

export type EquivalenceScope = "production" | "test" | "fixture"

export interface EquivalenceRow {
  id: string
  level: EquivalenceLevel
  category: string
  source_anchor: GeneratedSourceAnchor | null
  output_id: string | null
  expected: string
  actual: string
  status: EquivalenceStatus
  redacted: boolean
  scope: EquivalenceScope
  anchor_precision: "exact" | "none"
}

export interface EquivalenceArea {
  id: string
  level: EquivalenceLevel
  category: string
  label: string
  required: boolean
  row_ids: string[]
}

export interface EquivalenceMetrics {
  total: number
  represented: number
  missing: number
  wrong: number
  unknown: number
  not_applicable: number
  redacted_equivalent: number
  by_level: Record<EquivalenceLevel, { total: number; represented: number; missing: number }>
}

export interface EquivalenceCoverage {
  required_areas: number
  covered_areas: number
  percent: number
  passed: boolean
  uncovered: EquivalenceArea[]
}

export interface EquivalenceThresholds {
  inventory_parity: number
  b2_callable_coverage: number
  deterministic_coverage: number
  passed: boolean
}

export interface EquivalenceReport {
  version: 3
  snapshot_id: string
  commit: string
  spec_version: GeneratedSpec["version"]
  source_hash: string
  inventory_hash: string
  rows: EquivalenceRow[]
  areas: EquivalenceArea[]
  metrics: EquivalenceMetrics
  thresholds: EquivalenceThresholds
}

export const EQUIVALENCE_THRESHOLDS = {
  inventory_parity: 100,
  b2_callable_coverage: 100,
  deterministic_coverage: 100,
  question_coverage: 100,
} as const
