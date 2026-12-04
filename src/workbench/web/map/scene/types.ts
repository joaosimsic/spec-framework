import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"

export type MapFilterCategory = "capabilities" | "interfaces" | "data" | "external"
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
  system: { x: number; y: number; label: string } | null
  selectedNodeId: string | null
  selectedClusterId: string | null
  hiddenClusterCount: number
  bounds: { width: number; height: number }
  frame: MapSceneFrame
}

export interface MapClusterIndex {
  clusters: MapCluster[]
  clusterByNodeId: Map<string, string>
  system: WorkbenchSystemNode | null
}
