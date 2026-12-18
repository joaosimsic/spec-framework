import type { IrFinding, SnapshotComparison } from "../analysis"
import type { GeneratedConceptualElement, GeneratedSpec } from "../spec"
import type { DesignOperation, DesignProposal, TargetDesign } from "../design"
import type { GapFinding, GapSummary } from "../gap"
import type { RuntimeCaptureLoaded, RuntimeCaptureSource, RuntimeSessionStatus } from "../runtime"

export const PLUGIN_CONTRACT_VERSION = 1

export interface PluginFailureChoice {
  label: string
  context: string
}

export interface PluginFailure {
  code: string
  message: string
  choices?: PluginFailureChoice[]
}

export interface PluginStatusView {
  contract: number
  project_id: string | null
  snapshot_id: string | null
  commit: string
  dirty: boolean
  architecture: number
  flows: number
  findings: number
  unknowns: number
}

export interface PluginQueryView {
  snapshot_id: string
  commit: string
  elements: GeneratedConceptualElement[]
}

export interface PluginBoundariesView {
  snapshot_id: string
  commit: string
  endpoints: GeneratedSpec["boundaries"]["endpoints"]
  crossings: GeneratedSpec["boundaries"]["crossings"]
}

export interface PluginLineageView {
  snapshot_id: string
  commit: string
  nodes: GeneratedSpec["lineage"]["nodes"]
  paths: GeneratedSpec["lineage"]["paths"]
}

export interface PluginRuntimeCaptureSummary {
  source: RuntimeCaptureSource
  scenario_id: string
  session_id: string
  integrity: string
  staleness: string
  status: RuntimeSessionStatus | null
  observation_count: number
  reasons: string[]
}

export interface PluginRuntimeCaptureListView {
  snapshot_id: string | null
  local: PluginRuntimeCaptureSummary[]
  promoted: PluginRuntimeCaptureSummary[]
}

export interface PluginRuntimeCaptureDetailView {
  snapshot_id: string | null
  source: RuntimeCaptureSource
  capture: RuntimeCaptureLoaded
}

export interface PluginRuntimeFindingEntry {
  source: RuntimeCaptureSource
  scenario_id: string
  scenario_name: string
  session_id: string
  finding: IrFinding
}

export interface PluginRuntimeFindingsView {
  snapshot_id: string | null
  findings: PluginRuntimeFindingEntry[]
}

export type PluginSnapshotComparisonView = SnapshotComparison

export interface PluginContextView {
  status: PluginStatusView
  spec: GeneratedSpec | null
}

export interface PluginCheckView {
  errors: number
  warnings: number
  findings: string[]
}

export interface PluginAnalyzeView {
  job_id: string
  state: string
  project_id: string
}

export interface PluginWorkbenchView {
  url: string
  view: string
}

export interface PluginDesignView {
  design: TargetDesign
  pending: number
}

export interface PluginDesignProposeView {
  proposal: DesignProposal
}

export interface PluginDesignGapView {
  snapshot_id: string | null
  design_ready: boolean
  summary: GapSummary
  findings: GapFinding[]
}

export type { DesignOperation, DesignProposal }
