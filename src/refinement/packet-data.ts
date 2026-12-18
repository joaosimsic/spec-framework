export interface GraphEvidence {
  kind: string
  reference: string
  file: string
  line: number
}

export interface GraphDataAccess {
  kind: string
  channel: string
  target: string
  evidence: string[]
}

export interface GraphNode {
  id: string
  label: string
  kind: string
  parent_id: string | null
  summary: string | null
  confidence: string
  public_surface?: string[]
  data_access?: GraphDataAccess[]
  tests?: string[]
  entry_points?: string[]
  unknowns?: string[]
}

export interface GraphEdge {
  sourceId: string
  targetId: string
  type: string
  label: string
  confidence: string
  evidence?: GraphEvidence[]
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface FlowStep {
  nodeId: string
  filePath: string
  line: number
  kind: string
}

export interface FlowSource {
  nodeId: string
  channel: string
  source: string
  line: number
}

export interface FlowPath {
  id: string
  steps: FlowStep[]
}

export interface Flow {
  id: string
  entryPointId: string
  steps: FlowStep[]
  paths?: FlowPath[]
  sources: FlowSource[]
  sinks: FlowSource[]
  unknowns: string[]
  limitsReached?: string[]
}

export interface ImplementationMapping {
  conceptual_id: string
  implementation_id: string
}

export interface ImplementationFile {
  id: string
  path: string
}

export interface ImplementationSymbol {
  id: string
  label: string
  file_path: string
  start_line: number
}

export interface ImplementationData {
  mappings: ImplementationMapping[]
  files: ImplementationFile[]
  symbols: ImplementationSymbol[]
}
