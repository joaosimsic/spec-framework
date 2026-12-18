import type { WorkbenchEntryPoint } from "../../types"

export interface PipelineAccessRow {
  id: string
  label: string
  line: number
  target: string | null
}

export interface PipelineAccessGroup {
  key: string
  label: string
  rows: PipelineAccessRow[]
}

export interface PipelineStep {
  id: string
  index: number
  nodeId: string
  symbolId: string
  label: string
  kind: string
  kindLabel: string
  filePath: string
  line: number
  summary: string
}

export interface PipelinePathStep {
  label: string
  nodeId: string
}

export interface PipelineBoundedPath {
  id: string
  steps: PipelinePathStep[]
}

export interface PipelineItem {
  id: string
  entryPointId: string
  label: string
  kind: "cli" | "http_route" | "library_api" | "application_main" | "event_handler"
  kindLabel: string
  sourcePath: string
  sourceLine: number
  steps: PipelineStep[]
  paths: PipelineBoundedPath[]
  pathCount: number
  capabilityCount: number
  inputs: PipelineAccessGroup[]
  outputs: PipelineAccessGroup[]
  unknowns: string[]
  limits: string[]
  entryPoint: WorkbenchEntryPoint | null
}

export interface PipelineGroup {
  key: string
  label: string
  items: PipelineItem[]
}
