import type { RuntimeCaptureAdapterKind, RuntimeCaptureScenario } from "./capture-scenario"

export const RUNTIME_CAPTURE_SCHEMA_VERSION = 1

export const RUNTIME_SESSION_STATUSES = ["active", "completed", "stopped", "failed"] as const
export type RuntimeSessionStatus = (typeof RUNTIME_SESSION_STATUSES)[number]

export const RUNTIME_OBSERVATION_STEP_KINDS = [
  "call",
  "branch",
  "state",
  "data_access",
  "sink_crossing",
  "result",
  "error",
  "unknown",
] as const
export type RuntimeObservationStepKind = (typeof RUNTIME_OBSERVATION_STEP_KINDS)[number]

export const RUNTIME_OBSERVATION_RESULTS = ["ok", "error", "unknown"] as const
export type RuntimeObservationResultStatus = (typeof RUNTIME_OBSERVATION_RESULTS)[number]

export type RuntimeCaptureInput =
  | { adapter: "cli"; input: string }
  | { adapter: "http"; request: Record<string, unknown> }
  | { adapter: "queue"; event: Record<string, unknown> }

export interface RuntimeCaptureSnapshotRef {
  commit: string
  snapshot_id: string
  analyzer_version: string
}

export interface RuntimeCaptureBinding extends RuntimeCaptureSnapshotRef {
  scenario_hash: string
  session_hash: string
}

export interface RuntimeCaptureSession {
  id: string
  scenario_id: string
  binding: RuntimeCaptureBinding
  status: RuntimeSessionStatus
  observations: string[]
}

export interface RuntimeObservationInput {
  adapter: RuntimeCaptureAdapterKind
  summary: string
  hash: string
}

export interface RuntimeObservationStep {
  kind: RuntimeObservationStepKind
  ref: string | null
  linked: boolean
  summary: string
  unknown_reason: string | null
  timing_ms: number
}

export interface RuntimeObservationResult {
  status: RuntimeObservationResultStatus
  summary: string
}

export interface RuntimeObservation {
  id: string
  session_id: string
  sequence: number
  basis: "observed"
  input: RuntimeObservationInput
  steps: RuntimeObservationStep[]
  result: RuntimeObservationResult
  unknowns: string[]
  redactions: string[]
}

export interface RuntimeCaptureDataset {
  version: typeof RUNTIME_CAPTURE_SCHEMA_VERSION
  sessions: RuntimeCaptureSession[]
  observations: RuntimeObservation[]
}

export interface RuntimeCaptureHashChainEntry {
  sequence: number
  observation_id: string
  observation_hash: string
  chain_hash: string
}

export interface RuntimeCaptureManifest {
  version: typeof RUNTIME_CAPTURE_SCHEMA_VERSION
  schema_version: number
  commit: string
  snapshot_id: string
  analyzer_version: string
  scenario_id: string
  session_id: string
  scenario_hash: string
  session_hash: string
  artifacts: Record<string, string>
  hash_chain: RuntimeCaptureHashChainEntry[]
}

export interface RuntimeCaptureSessionFile {
  version: typeof RUNTIME_CAPTURE_SCHEMA_VERSION
  session: RuntimeCaptureSession
}

export interface RuntimeCapturePromotedScenario {
  version: typeof RUNTIME_CAPTURE_SCHEMA_VERSION
  scenario: RuntimeCaptureScenario
  session: RuntimeCaptureSession
}

export interface RuntimeCaptureBundle {
  session: RuntimeCaptureSession
  observations: RuntimeObservation[]
  manifest: RuntimeCaptureManifest
}

export type RuntimeCaptureIntegrity = "valid" | "tampered" | "missing"
export type RuntimeCaptureStaleness = "current" | "stale" | "unknown"
export type RuntimeCaptureSource = "local" | "promoted"

export interface RuntimeCaptureInspection {
  source: RuntimeCaptureSource
  scenario_id: string
  session_id: string
  integrity: RuntimeCaptureIntegrity
  staleness: RuntimeCaptureStaleness
  reasons: string[]
  manifest: RuntimeCaptureManifest | null
}

export interface RuntimeCaptureLoaded {
  source: RuntimeCaptureSource
  scenario_id: string
  session_id: string
  scenario: RuntimeCaptureScenario | null
  session: RuntimeCaptureSession
  observations: RuntimeObservation[]
  manifest: RuntimeCaptureManifest
  integrity: "valid"
  staleness: RuntimeCaptureStaleness
}

export interface RuntimeCaptureCatalogEntry {
  inspection: RuntimeCaptureInspection
  scenario: RuntimeCaptureScenario | null
  session: RuntimeCaptureSession | null
  observations: RuntimeObservation[]
}

export interface RuntimeCaptureSessionDraft {
  scenario: RuntimeCaptureScenario
  session_id: string
  status: RuntimeSessionStatus
  snapshot: RuntimeCaptureSnapshotRef
  observations: RuntimeObservation[]
}
