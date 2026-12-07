import type {
  WorkbenchEntryPoint,
  WorkbenchFlow,
  WorkbenchSystemEdge,
  WorkbenchSystemNode,
} from "../../../types"

export type MapBoundaryPointKind =
  "storage" | "network" | "platform" | "process" | "config" | "stream" | "actor" | "other"

export interface MapBoundaryEvidence {
  kind: string
  reference: string
  file: string
  line: number
}

export interface MapBoundaryPoint {
  id: string
  label: string
  kind: MapBoundaryPointKind
  channel: string
  nodeIds: string[]
  primaryNodeId: string | null
  summary: string
  relationCount: number
  unresolved: boolean
  evidence: MapBoundaryEvidence[]
}

export interface MapBoundaryPort {
  id: string
  label: string
  pointId: string | null
  interfaceNodeId: string | null
  inCount: number
  outCount: number
  relationCount: number
  unresolved: boolean
}

export interface MapBoundaryInterface {
  id: string
  nodeId: string
  label: string
  portId: string
}

export interface MapBoundaryCrossing {
  id: string
  clusterId: string
  clusterLabel: string
  pointId: string
  portId: string
  edgeIds: string[]
  inCount: number
  outCount: number
  relationTypes: string[]
  evidence: MapBoundaryEvidence[]
}

export interface MapBoundaryPointRow {
  componentId: string
  componentLabel: string
  types: string[]
  evidence: MapBoundaryEvidence[]
}

export interface MapBoundaryPortRow {
  pointId: string
  pointLabel: string
  clusterLabel: string
  inCount: number
  outCount: number
  relationTypes: string[]
  evidence: MapBoundaryEvidence[]
}

export interface MapBoundaryInput {
  nodes: WorkbenchSystemNode[]
  edges: WorkbenchSystemEdge[]
  flows: WorkbenchFlow[]
  entryPoints: WorkbenchEntryPoint[]
}
