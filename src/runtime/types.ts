import type { IrCallableScope } from "../analysis/ir"

export interface RuntimeScenarioEvidence {
  id: string
  coverage_hash: string
  hit_files: number
  hit_lines: number
}

export interface RuntimeCallableObservation {
  id: string
  symbol_id: string | null
  owner_id: string | null
  scope: IrCallableScope
  observed: boolean
}

export interface RuntimeBehaviorNodeObservation {
  id: string
  behavior_id: string
  owner_id: string | null
  scope: IrCallableScope
  kind: string
  observed: boolean
}

export interface RuntimeCoverageFile {
  path: string
  hit_lines: number[]
}

export interface RuntimeMetrics {
  callables_total: number
  callables_observed: number
  callables_unobserved: number
  behavior_nodes_total: number
  behavior_nodes_observed: number
  behavior_nodes_unobserved: number
}

export interface RuntimeEvidence {
  version: 1
  snapshot_id: string
  source_hash: string
  inventory_hash: string
  scenario: RuntimeScenarioEvidence
  files: RuntimeCoverageFile[]
  callables: RuntimeCallableObservation[]
  behavior_nodes: RuntimeBehaviorNodeObservation[]
  metrics: RuntimeMetrics
}

import type { RuntimeCaptureScenario } from "./capture-scenario"

export interface RuntimeCoverageScenarioConfig {
  id: string
  coverage: string
}

export type RuntimeScenarioConfig = RuntimeCoverageScenarioConfig | RuntimeCaptureScenario

export interface RuntimeConfig {
  scenarios: RuntimeScenarioConfig[]
}
