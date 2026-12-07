import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"

export type MapFilterCategory = "internal" | "interfaces" | "external"
export type MapLabelMode = "clusters" | "nodes" | "relations"
export type MapSceneMode = "overview" | "cluster" | "focus"

export interface MapCluster {
  id: string
  label: string
  kind: "subsystem" | "data" | "external" | "other"
  colorKind: string
  nodeIds: string[]
  relationCount: number
}

export interface PlacedCluster extends MapCluster {
  x: number
  y: number
  radius: number
  visibleCount: number
}

export interface MapSceneNode {
  id: string
  label: string
  kind: string
  kindLabel: string
  clusterId: string
  x: number
  y: number
  radius: number
  selected: boolean
  dimmed: boolean
  labelRank: number
}

export interface MapSceneEdge {
  id: string
  type: string
  label: string
  kind: "aggregate" | "relation"
  sourceId: string
  targetId: string
  sourceClusterId: string
  targetClusterId: string
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  count: number
  emphasized: boolean
  lowSignal: boolean
}

export interface MapScenePort {
  id: string
  label: string
  x: number
  y: number
  direction: "in" | "out"
}

export type MapBoundarySelectionKind = "point" | "port"

export interface MapSceneBoundaryPoint {
  id: string
  label: string
  kind: string
  x: number
  y: number
  radius: number
  relationCount: number
  selected: boolean
  unresolved: boolean
}

export interface MapSceneBoundaryPort {
  id: string
  label: string
  x: number
  y: number
  pointId: string | null
  interfaceNodeId: string | null
  inCount: number
  outCount: number
  selected: boolean
  unresolved: boolean
}

export interface MapSceneBoundaryCrossing {
  id: string
  portId: string
  pointId: string
  clusterId: string
  sourceX: number
  sourceY: number
  portX: number
  portY: number
  targetX: number
  targetY: number
  inCount: number
  outCount: number
  selected: boolean
}

export interface MapSceneBoundary {
  ringRadius: number
  points: MapSceneBoundaryPoint[]
  ports: MapSceneBoundaryPort[]
  crossings: MapSceneBoundaryCrossing[]
}

export interface MapSceneFrame {
  x: number
  y: number
  width: number
  height: number
}

export interface MapScene {
  mode: MapSceneMode
  labelMode: MapLabelMode
  contentScale: number
  nodes: WorkbenchSystemNode[]
  edges: WorkbenchSystemEdge[]
  clusters: PlacedCluster[]
  sceneNodes: MapSceneNode[]
  sceneEdges: MapSceneEdge[]
  ports: MapScenePort[]
  boundary: MapSceneBoundary
  system: { x: number; y: number; label: string } | null
  selectedNodeId: string | null
  selectedClusterId: string | null
  selectedBoundaryId: string | null
  selectedBoundaryKind: MapBoundarySelectionKind | null
  hiddenClusterCount: number
  bounds: { width: number; height: number }
  frame: MapSceneFrame
}

export interface MapClusterIndex {
  clusters: MapCluster[]
  clusterByNodeId: Map<string, string>
  system: WorkbenchSystemNode | null
}
