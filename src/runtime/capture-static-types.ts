import type { IrEntryPoint } from "../analysis/ir"
import type { GeneratedSpec } from "../spec"
import type { RuntimeObservation } from "./capture-types"

export type RuntimeCaptureLinkRequest =
  | { adapter: "http"; method: string; path: string }
  | { adapter: "cli"; command: string; args: string[] }
  | { adapter: "queue"; topic: string }

export interface RuntimeCaptureStaticIndexInput {
  snapshot_id: string
  entry_points: IrEntryPoint[]
  spec: GeneratedSpec
}

export type RuntimeCaptureLinkResolution =
  { linked: true; entry_point: IrEntryPoint } | { linked: false; reason: string }

export interface RuntimeCaptureObservationLink {
  observation_id: string
  ref: string
  entry_point_ids: string[]
  entry_point_labels: string[]
  component_ids: string[]
  component_labels: string[]
  flow_ids: string[]
  lineage_path_ids: string[]
  boundary_crossing_ids: string[]
}

export interface RuntimeCaptureLinkedObservation {
  observation: RuntimeObservation
  link: RuntimeCaptureObservationLink | null
}
