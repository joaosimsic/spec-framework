import type { RuntimeCaptureSource } from "../runtime"

export interface WorkbenchCaptureOverlaySession {
  id: string
  scenario_id: string
  scenario_name: string
  source: RuntimeCaptureSource
  observation_count: number
  linked_observation_count: number
  unlinked_observation_count: number
  finding_count: number
}

export interface WorkbenchCaptureOverlayEntryPoint {
  entry_point_id: string
  label: string
  symbol_ref: string
  component_ids: string[]
  flow_ids: string[]
  lineage_path_ids: string[]
  boundary_crossing_ids: string[]
  observation_ids: string[]
  observation_summaries: string[]
  session_ids: string[]
  scenario_names: string[]
}

export interface WorkbenchCaptureOverlayContext {
  component_ids: string[]
  flow_ids: string[]
  lineage_path_ids: string[]
  boundary_crossing_ids: string[]
}

export interface WorkbenchCaptureOverlayUnlinked {
  session_id: string
  observation_id: string
  input_summary: string
  reason: string
  finding_ids: string[]
}

export interface WorkbenchCaptureOverlay {
  snapshot_id: string | null
  selected_session_id: string | null
  sessions: WorkbenchCaptureOverlaySession[]
  entry_points: WorkbenchCaptureOverlayEntryPoint[]
  linked_context: WorkbenchCaptureOverlayContext
  unlinked: WorkbenchCaptureOverlayUnlinked[]
  finding_count: number
  input_count: number
  linked_input_count: number
  unlinked_input_count: number
  unknowns: string[]
}
