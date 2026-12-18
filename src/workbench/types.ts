import type { DesignProposal, DesignProposalPreview, TargetDesign } from "../design"
import type { GeneratedEvidenceLabelSummary } from "../evidence"
import type { GapFinding, GapSummary } from "../gap"
import type {
  GeneratedBehaviorContract,
  GeneratedBoundaries,
  GeneratedFinding,
  GeneratedLineage,
  GeneratedSpecState,
} from "../spec"
import type { FindingStatus } from "../persistence"
import type {
  RuntimeCaptureInput,
  RuntimeCaptureObservationLink,
  RuntimeCaptureSource,
  RuntimeObservation,
} from "../runtime"
import type {
  CaptureLaunchGrant,
  CaptureLaunchReceipt,
  CaptureScenarioSummary,
  CaptureSessionDetail,
  CaptureSessionSummary,
} from "./capture-launch-types"
import type { ChecklistRunDetailView, ChecklistRunSummaryView } from "../checklist"

export type WorkbenchTargetDesign = TargetDesign
export type WorkbenchDesignProposal = DesignProposal
export type WorkbenchDesignProposalPreview = DesignProposalPreview
export type WorkbenchBehavior = GeneratedBehaviorContract
export type WorkbenchBoundaries = GeneratedBoundaries
export type WorkbenchLineage = GeneratedLineage
export type WorkbenchCaptureScenario = CaptureScenarioSummary
export type WorkbenchCaptureLaunchGrant = CaptureLaunchGrant
export type WorkbenchCaptureLaunchReceipt = CaptureLaunchReceipt
export type WorkbenchCaptureSessionSummary = CaptureSessionSummary
export type WorkbenchCaptureSessionDetail = CaptureSessionDetail
export type WorkbenchCaptureInput = RuntimeCaptureInput
export type WorkbenchCaptureObservation = RuntimeObservation
export type WorkbenchCaptureObservationLink = RuntimeCaptureObservationLink
export type WorkbenchEvidenceLabelSummary = GeneratedEvidenceLabelSummary
export type WorkbenchChecklistRunDetail = ChecklistRunDetailView
export type WorkbenchChecklistRunSummary = ChecklistRunSummaryView

export interface WorkbenchDesignGap {
  snapshot_id: string | null
  design_ready: boolean
  summary: GapSummary
  findings: GapFinding[]
}

export interface WorkbenchSession {
  csrf_token: string
  mode: "generated"
  project_id: string | null
  snapshot_id: string | null
  commit: string
  dirty: boolean
  workspace_commit: string
  workspace_dirty: boolean
  stale: boolean
  spec_state: GeneratedSpecState
  spec_reason: string | null
  views: string[]
  asset_ready: boolean
}

export interface WorkbenchSourceFile {
  path: string
  language: string
  line_count: number
  text: string
  snapshot_id: string
  start_line: number
  end_line: number
  truncated: boolean
  next_start_line: number | null
}

export interface WorkbenchAnalysisJob {
  id: string
  project_id: string
  state: string
  phase: string
  progress: number
  message: string
  error: string | null
  snapshot_id: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface WorkbenchSnapshotSummary {
  id: string
  project_id: string
  run_id: string
  commit: string
  dirty: boolean
  analyzer: string
  analyzer_version: string
  schema_version: number
  rule_version: string
  prompt_version: string
  model_version: string
  fingerprint: string
  node_count: number
  edge_count: number
  flow_count: number
  finding_count: number
  created_at: string
}

export interface WorkbenchSnapshotHistory {
  snapshots: WorkbenchSnapshotSummary[]
  latest: WorkbenchSnapshotSummary | null
}

export interface WorkbenchProjectSummary {
  id: string
  name: string
  repository_path: string
  created_at: string
}

export interface WorkbenchSystemNode {
  id: string
  label: string
  kind: string
  kind_label: string
  parent_id: string | null
  child_count: number
  confidence: string
  provenance: string
  source: "specified" | "observed" | "inferred" | "unknown"
  file_path: string | null
  start_line: number | null
  end_line: number | null
  signature: string | null
  visibility: string | null
  exported: boolean | null
  entry_point_kind: string | null
  mapping_source: string | null
  label_role: string | null
  label_anchor: string | null
  label_evidence: string[]
  summary: string | null
  entry_points: string[]
  public_surface: string[]
  data_access: Array<{ kind: string; channel: string; target: string; evidence: string[] }>
  tests: string[]
  unknowns: string[]
  hypothesis: WorkbenchHypothesis | null
}

export interface WorkbenchHypothesis {
  id: string
  conceptual_id: string
  text: string
  evidence: Array<{ element_id: string; file_path: string; line: number }>
  confidence: number
  provider: string
  model: string
  prompt_version: string
  status: string
}

export interface WorkbenchSystemEdge {
  id: string
  sourceId: string
  targetId: string
  type: string
  label: string
  resolution: string
  confidence: string
  provenance: string
  evidence: Array<{ kind: string; reference: string; file: string; line: number }>
}

export interface WorkbenchSystemArchitecture {
  project_id: string
  snapshot_id: string
  commit: string
  root_id: string
  coverage: {
    mapped: string[]
    partial: string[]
    unmapped: string[]
    unassigned: string[]
    stale: string[]
    entryPointsWithoutSinks: string[]
    ambiguous: string[]
    behaviorWithoutImplementation: string[]
    externalSystems: string[]
  }
  unknowns?: Array<{
    id: string
    reason: string
    source: string
    confidence: string
  }>
  summary: {
    nodes: number
    edges: number
    files: number
    symbols: number
    components: number
    mapped: number
    mappedSymbols: number
    unmappedSymbols: number
    unassigned: number
  }
}

export interface WorkbenchMapping {
  id: string
  conceptual_id: string
  implementation_id: string
  confidence: string
  evidence: string[]
  provenance: string
}

export interface WorkbenchSystemImplementation {
  files: WorkbenchSystemNode[]
  symbols: WorkbenchSystemNode[]
  mappings: WorkbenchMapping[]
}

export interface WorkbenchSystemGraph {
  nodes: WorkbenchSystemNode[]
  edges: WorkbenchSystemEdge[]
}

export interface WorkbenchUnassignedImplementation {
  files: WorkbenchSystemNode[]
}

export interface WorkbenchFlowStep {
  nodeId: string
  filePath: string
  line: number
  resolution: string
  confidence: string
  kind: string
}

export interface WorkbenchFlowAccess {
  nodeId: string
  channel: string
  source: string
  target?: string
  line: number
}

export interface WorkbenchEntryPoint {
  id: string
  node_id: string
  kind: "cli" | "http_route" | "application_main" | "library_api" | "event_handler"
  label: string
  provenance: string
  confidence: string
  metadata: Record<string, string>
}

export interface WorkbenchFlowPath {
  id: string
  steps: WorkbenchFlowStep[]
}

export interface WorkbenchTypeDefinition {
  id: string
  kind: string
  title: string
  owner: string | null
  surface: string[]
  evidence: string[]
  confidence: string
  status: string
  unknowns?: string[]
}

export interface WorkbenchFlow {
  id: string
  entryPointId: string
  steps: WorkbenchFlowStep[]
  paths?: WorkbenchFlowPath[]
  sources: WorkbenchFlowAccess[]
  sinks: WorkbenchFlowAccess[]
  returns: string[]
  errors: string[]
  evidence: string
  confidence: string
  unknowns: string[]
  limitsReached: string[]
}

export interface WorkbenchFindingCapture {
  source: RuntimeCaptureSource
  scenario_id: string
  scenario_name: string
  session_id: string
}

export interface WorkbenchFinding extends GeneratedFinding {
  status: FindingStatus
  annotation: string | null
  capture?: WorkbenchFindingCapture
}

export type { SnapshotComparison as WorkbenchSnapshotComparison } from "../analysis/comparison"

export type {
  WorkbenchCaptureOverlay,
  WorkbenchCaptureOverlayContext,
  WorkbenchCaptureOverlayEntryPoint,
  WorkbenchCaptureOverlaySession,
  WorkbenchCaptureOverlayUnlinked,
} from "./capture-overlay-types"
