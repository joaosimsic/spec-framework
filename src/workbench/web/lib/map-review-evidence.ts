import { EvidenceLabels } from "../../../evidence"
import type {
  WorkbenchBehavior,
  WorkbenchBoundaries,
  WorkbenchLineage,
  WorkbenchSystemImplementation,
} from "../../types"
import { HumanLabel } from "./human-label"
import { PipelineLineageModel, type PipelineLineagePath } from "./pipeline-lineage-model"

export interface MapBoundaryEvidence {
  id: string
  label: string
  channel: string
  target: string
  role: string
  resolution: string
  resolutionLabel: string
  basis: string
  confidence: string
  evidenceLabel: string
  unknowns: string[]
  technicalUnknowns: string[]
}

export interface MapReviewEvidence {
  crossings: MapBoundaryEvidence[]
  lineagePaths: PipelineLineagePath[]
}

export class MapReviewEvidenceModel {
  static resolutionLabel(resolution: string): string {
    if (resolution === "resolved") return "Resolved"
    if (resolution === "unresolved") return "Unresolved"

    return "Unknown resolution"
  }

  static build(input: {
    nodeId: string
    boundaries: WorkbenchBoundaries
    lineage: WorkbenchLineage
    behaviors: WorkbenchBehavior[]
    implementation: WorkbenchSystemImplementation
  }): MapReviewEvidence {
    const endpoints = new Map(
      input.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint] as const),
    )
    const ownedCrossings = input.boundaries.crossings.filter(
      (crossing) => crossing.owner.component_id === input.nodeId,
    )
    const crossings = ownedCrossings
      .flatMap((crossing) => {
        const endpoint = endpoints.get(crossing.endpoint_id)
        if (endpoint === undefined) return []
        return [
          {
            id: crossing.id,
            label: endpoint.label,
            channel: endpoint.channel,
            target: endpoint.target.identity ?? endpoint.target.reason ?? "unknown",
            role: crossing.role,
            resolution: crossing.resolution,
            resolutionLabel: MapReviewEvidenceModel.resolutionLabel(crossing.resolution),
            basis: crossing.basis,
            confidence: crossing.confidence,
            evidenceLabel: EvidenceLabels.display(
              EvidenceLabels.forBoundaryCrossing(crossing.basis, crossing.confidence),
            ),
            unknowns: [
              ...new Set([...crossing.unknowns, ...endpoint.unknowns].map(HumanLabel.unknown)),
            ].sort(),
            technicalUnknowns: [...new Set([...crossing.unknowns, ...endpoint.unknowns])].sort(),
          },
        ]
      })
      .sort(
        (left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id),
      )
    const crossingIds = new Set(ownedCrossings.map((crossing) => crossing.id))
    const componentSymbols = new Set(
      input.implementation.mappings
        .filter((mapping) => mapping.conceptual_id === input.nodeId)
        .map((mapping) => mapping.implementation_id),
    )
    const behaviorIds = new Set(
      input.behaviors
        .filter((behavior) => componentSymbols.has(behavior.symbol_id))
        .map((behavior) => behavior.id),
    )
    const nodeById = new Map(input.lineage.nodes.map((node) => [node.id, node] as const))
    const selectedPaths = input.lineage.paths.filter(
      (path) =>
        crossingIds.has(path.source_crossing_id) ||
        (path.sink_crossing_id !== null && crossingIds.has(path.sink_crossing_id)) ||
        path.steps.some((step) => {
          const node = nodeById.get(step.node_id)
          if (node === undefined || node.ref === null) return false
          return crossingIds.has(node.ref) || behaviorIds.has(node.ref)
        }),
    )
    return {
      crossings,
      lineagePaths: PipelineLineageModel.project(input.lineage, input.boundaries, selectedPaths),
    }
  }
}
