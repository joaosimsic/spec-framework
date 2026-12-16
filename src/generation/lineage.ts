import type {
  IrBehaviorContract,
  IrLineage,
  IrLineageNode,
  IrLineagePath,
  IrLineageStep,
} from "../analysis"
import type { ConceptualArchitecture } from "../architecture"
import {
  GeneratedSpecIdentity,
  type GeneratedEvidence,
  type GeneratedLineage,
  type GeneratedLineageNode,
  type GeneratedLineagePath,
  type GeneratedLineageStep,
} from "../spec"
import { GeneratedBoundaryFactory } from "./boundaries"
import { GeneratedEvidenceFactory } from "./evidence"

export interface GeneratedLineageIdentities {
  nodeIds: Map<string, string>
  pathIds: Map<string, string>
}

export interface GeneratedLineageResult {
  lineage: GeneratedLineage
  evidence: GeneratedEvidence[]
  identities: GeneratedLineageIdentities
}

export class GeneratedLineageFactory {
  static build(
    lineage: IrLineage,
    boundaries: Parameters<typeof GeneratedBoundaryFactory.identities>[0],
    architecture: ConceptualArchitecture,
    behaviors: IrBehaviorContract[],
  ): GeneratedLineageResult {
    const boundaryIds = GeneratedBoundaryFactory.identities(boundaries, architecture)
    const behaviorIds = new Map(
      behaviors.map((behavior) => [
        behavior.id,
        GeneratedSpecIdentity.behaviorContract(behavior.id),
      ]),
    )
    const mapRef = (ref: string | null): string | null => {
      if (ref === null) return null
      if (boundaryIds.endpointIds.has(ref)) return boundaryIds.endpointIds.get(ref) ?? ref
      if (boundaryIds.crossingIds.has(ref)) return boundaryIds.crossingIds.get(ref) ?? ref
      if (behaviorIds.has(ref)) return behaviorIds.get(ref) ?? ref
      return ref
    }
    const evidenceById = new Map<string, GeneratedEvidence>()
    const nodeIds = new Map<string, string>()
    const pathIds = new Map<string, string>()
    const nodes: GeneratedLineageNode[] = []
    for (const node of lineage.nodes) {
      const mapped = this.node(node, mapRef, nodeIds, evidenceById)
      nodes.push(mapped)
    }
    const byId = new Map(nodes.map((node) => [node.id, node]))
    const paths = lineage.paths
      .map((path) => this.path(path, nodeIds, pathIds, byId, mapRef))
      .sort((left, right) => left.id.localeCompare(right.id))

    return {
      lineage: {
        nodes: nodes.sort((left, right) => left.id.localeCompare(right.id)),
        paths,
      },
      evidence: [...evidenceById.values()].sort((left, right) => left.id.localeCompare(right.id)),
      identities: { nodeIds, pathIds },
    }
  }

  private static node(
    node: IrLineageNode,
    mapRef: (ref: string | null) => string | null,
    nodeIds: Map<string, string>,
    evidenceById: Map<string, GeneratedEvidence>,
  ): GeneratedLineageNode {
    const ref = mapRef(node.ref)
    const id = GeneratedSpecIdentity.lineageNode(node.kind, ref, node.label)
    nodeIds.set(node.id, id)
    const item = GeneratedEvidenceFactory.fromProvenance(node.provenance, ref ?? node.label)
    evidenceById.set(item.id, item)
    return {
      id,
      kind: node.kind,
      ref,
      label: node.label,
      evidence: [item.id],
      confidence: node.confidence,
      unknowns: this.sorted(node.unknowns),
    }
  }

  private static path(
    path: IrLineagePath,
    nodeIds: Map<string, string>,
    pathIds: Map<string, string>,
    nodes: Map<string, GeneratedLineageNode>,
    mapRef: (ref: string | null) => string | null,
  ): GeneratedLineagePath {
    const entryPointId = path.entry_point_id
    const sourceCrossingId = mapRef(path.source_crossing_id) ?? path.source_crossing_id
    const sinkCrossingId = mapRef(path.sink_crossing_id)
    const steps = path.steps.map((step) => this.step(step, nodeIds, mapRef))
    const refs = steps.map((step) => {
      const node = nodes.get(step.node_id)
      const ref = node?.ref ?? `unknown:${node?.label ?? step.node_id}`
      return `${ref}#${step.branch.edge ?? ""}:${step.branch.case ?? ""}`
    })
    const id = GeneratedSpecIdentity.lineagePath(
      entryPointId,
      sourceCrossingId,
      sinkCrossingId,
      refs,
    )
    pathIds.set(path.id, id)
    const unknowns = path.unknowns
      .map((unknown) => ({
        kind: unknown.kind,
        node_id:
          unknown.node_id === null ? null : (nodeIds.get(unknown.node_id) ?? unknown.node_id),
        detail: unknown.detail,
      }))
      .sort((left, right) =>
        `${left.kind}\u0000${left.node_id ?? ""}\u0000${left.detail}`.localeCompare(
          `${right.kind}\u0000${right.node_id ?? ""}\u0000${right.detail}`,
        ),
      )
    const evidence = [
      ...new Set(
        path.evidence.map((ref) =>
          ref === path.source_crossing_id ? sourceCrossingId : (mapRef(ref) ?? ref),
        ),
      ),
    ].sort((left, right) => left.localeCompare(right))

    return {
      id,
      entry_point_id: entryPointId,
      source_crossing_id: sourceCrossingId,
      sink_crossing_id: sinkCrossingId,
      status: path.status,
      steps,
      unknowns,
      evidence,
      confidence: path.confidence,
    }
  }

  private static step(
    step: IrLineageStep,
    nodeIds: Map<string, string>,
    mapRef: (ref: string | null) => string | null,
  ): GeneratedLineageStep {
    return {
      node_id: nodeIds.get(step.node_id) ?? step.node_id,
      branch: { ...step.branch },
      state:
        step.state === null
          ? null
          : {
              operation: step.state.operation,
              target: step.state.target,
              ref: mapRef(step.state.ref),
            },
    }
  }

  private static sorted(values: string[]): string[] {
    return [...new Set(values)].sort((left, right) => left.localeCompare(right))
  }
}
