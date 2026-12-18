import { EvidenceLabels } from "../../../evidence"
import type { WorkbenchBoundaries, WorkbenchLineage } from "../../types"
import { HumanLabel } from "./human-label"

export interface PipelineLineageBoundary {
  id: string
  label: string
  channel: string
  target: string
  role: string
}

export interface PipelineLineageStep {
  id: string
  label: string
  kind: string
  kindLabel: string
  nodeId: string
  ref: string | null
  branch: string | null
  state: string | null
}

export interface PipelineLineagePath {
  id: string
  status: string
  confidence: string
  evidenceLabel: string
  source: PipelineLineageBoundary | null
  sink: PipelineLineageBoundary | null
  steps: PipelineLineageStep[]
  unknowns: string[]
  technicalUnknowns: string[]
}

export class PipelineLineageModel {
  static build(
    lineage: WorkbenchLineage,
    boundaries: WorkbenchBoundaries,
    entryPointId: string,
  ): PipelineLineagePath[] {
    return this.project(
      lineage,
      boundaries,
      lineage.paths.filter((path) => path.entry_point_id === entryPointId),
    )
  }

  static project(
    lineage: WorkbenchLineage,
    boundaries: WorkbenchBoundaries,
    selected: WorkbenchLineage["paths"],
  ): PipelineLineagePath[] {
    const nodes = new Map(lineage.nodes.map((node) => [node.id, node] as const))
    const crossings = new Map(
      boundaries.crossings.map((crossing) => [crossing.id, crossing] as const),
    )
    const endpoints = new Map(
      boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint] as const),
    )
    return selected
      .map((path) => ({
        id: path.id,
        status: path.status,
        confidence: path.confidence,
        evidenceLabel: EvidenceLabels.displayConfidence(path.confidence),
        source: this.boundary(crossings.get(path.source_crossing_id), endpoints, "source"),
        sink:
          path.sink_crossing_id === null
            ? null
            : this.boundary(crossings.get(path.sink_crossing_id), endpoints, "sink"),
        steps: path.steps.map((step, index) => {
          const node = nodes.get(step.node_id)
          const kind = node?.kind ?? "unknown"
          return {
            id: `${path.id}:${index}`,
            label: node?.label ?? "Unknown step",
            kind,
            kindLabel: this.kindLabel(kind),
            nodeId: step.node_id,
            ref: node?.ref ?? null,
            branch: this.branch(step.branch),
            state: step.state === null ? null : `${step.state.operation} ${step.state.target}`,
          }
        }),
        unknowns: path.unknowns.map((unknown) =>
          HumanLabel.unknown(`${unknown.kind}: ${unknown.detail}`),
        ),
        technicalUnknowns: path.unknowns.map((unknown) =>
          unknown.node_id === null
            ? `${unknown.kind}: ${unknown.detail}`
            : `${unknown.kind}: ${unknown.detail} (${unknown.node_id})`,
        ),
      }))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  static kindLabel(kind: string): string {
    switch (kind) {
      case "endpoint":
        return "Source or sink"
      case "crossing":
        return "Crossing"
      case "callable":
        return "Callable"
      case "condition":
        return "Condition"
      case "loop":
        return "Loop"
      case "state":
        return "State"
      case "unknown":
        return "Unknown step"
      default:
        return "Step"
    }
  }

  static statusLabel(status: string): string {
    if (status === "complete") return "Complete path"
    if (status === "truncated") return "Truncated path"
    if (status === "unresolved") return "Unresolved path"

    return "Unknown path"
  }

  private static boundary(
    crossing: WorkbenchBoundaries["crossings"][number] | undefined,
    endpoints: Map<string, WorkbenchBoundaries["endpoints"][number]>,
    fallbackRole: string,
  ): PipelineLineageBoundary | null {
    if (crossing === undefined) return null
    const endpoint = endpoints.get(crossing.endpoint_id)
    if (endpoint === undefined) return null
    const target = endpoint.target.identity ?? endpoint.target.reason ?? "unknown"
    return {
      id: endpoint.id,
      label: endpoint.label,
      channel: endpoint.channel,
      target,
      role: crossing.role || fallbackRole,
    }
  }

  private static branch(branch: {
    condition: string | null
    case: string | null
    edge: string | null
  }): string | null {
    const parts = [
      branch.condition === null ? null : `if ${branch.condition}`,
      branch.case === null ? null : `case ${branch.case}`,
      branch.edge === null ? null : this.edgeLabel(branch.edge),
    ].filter((part): part is string => part !== null)

    return parts.length === 0 ? null : parts.join(" · ")
  }

  private static edgeLabel(edge: string): string {
    if (edge === "cutoff-limit") return "limit reached"

    return `edge ${edge.replaceAll("_", " ")}`
  }
}
