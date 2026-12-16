import type { IrBoundaries, IrBoundaryEndpoint } from "../analysis"
import type { ConceptualArchitecture } from "../architecture"
import {
  GeneratedSpecIdentity,
  type GeneratedBoundaries,
  type GeneratedBoundaryCrossing,
  type GeneratedBoundaryEndpoint,
  type GeneratedEvidence,
} from "../spec"
import { GeneratedEvidenceFactory } from "./evidence"

export interface GeneratedBoundaryResult {
  boundaries: GeneratedBoundaries
  evidence: GeneratedEvidence[]
}

export interface GeneratedBoundaryIdentities {
  endpointIds: Map<string, string>
  crossingIds: Map<string, string>
}

export class GeneratedBoundaryFactory {
  static identities(
    boundaries: IrBoundaries,
    architecture: ConceptualArchitecture,
  ): GeneratedBoundaryIdentities {
    const endpointIds = new Map<string, string>()
    for (const endpoint of boundaries.endpoints) {
      endpointIds.set(endpoint.id, this.endpointId(endpoint))
    }
    const crossingIds = new Map<string, string>()
    for (const crossing of boundaries.crossings) {
      const endpointId = endpointIds.get(crossing.endpointId)
      if (endpointId === undefined) continue
      const componentId =
        architecture.component_by_implementation[crossing.owner.implementationId] ?? null
      const crossingId = GeneratedSpecIdentity.boundaryCrossing(
        endpointId,
        crossing.role,
        componentId,
        crossing.owner.symbolId,
        crossing.operation,
        crossing.expressionFingerprint,
      )
      crossingIds.set(crossing.id, crossingId)
    }

    return { endpointIds, crossingIds }
  }

  static build(
    boundaries: IrBoundaries,
    architecture: ConceptualArchitecture,
  ): GeneratedBoundaryResult {
    const { endpointIds, crossingIds } = this.identities(boundaries, architecture)
    const evidenceById = new Map<string, GeneratedEvidence>()
    const crossingEvidence = new Map<string, string[]>()
    const crossingUnknowns = new Map<string, string[]>()
    const crossingValues = new Map<string, GeneratedBoundaryCrossing>()
    for (const crossing of boundaries.crossings) {
      const endpointId = endpointIds.get(crossing.endpointId)
      if (endpointId === undefined) continue
      const item = GeneratedEvidenceFactory.fromProvenance(crossing.provenance, crossing.source)
      evidenceById.set(item.id, item)
      const componentId =
        architecture.component_by_implementation[crossing.owner.implementationId] ?? null
      const crossingId = crossingIds.get(crossing.id)
      if (crossingId === undefined) continue
      const unknowns = [...crossing.unknowns]
      if (componentId === null) unknowns.push("owner component unresolved")
      crossingEvidence.set(crossingId, [...(crossingEvidence.get(crossingId) ?? []), item.id])
      crossingUnknowns.set(crossingId, [...(crossingUnknowns.get(crossingId) ?? []), ...unknowns])
      crossingValues.set(crossingId, {
        id: crossingId,
        endpoint_id: endpointId,
        role: crossing.role,
        direction: crossing.direction,
        owner: {
          component_id: componentId,
          symbol_id: crossing.owner.symbolId,
          interface_id: null,
        },
        operation: crossing.operation,
        resolution: crossing.resolution,
        basis: crossing.basis,
        evidence: [],
        confidence: crossing.confidence,
        unknowns: [],
      })
    }
    const crossings = [...crossingValues.values()]
      .map((crossing) => ({
        ...crossing,
        evidence: this.sorted(crossingEvidence.get(crossing.id) ?? []),
        unknowns: this.sorted(crossingUnknowns.get(crossing.id) ?? []),
      }))
      .sort((left, right) => left.id.localeCompare(right.id))
    const endpoints = boundaries.endpoints
      .map((endpoint) => this.endpoint(endpoint, endpointIds, crossings))
      .sort((left, right) => left.id.localeCompare(right.id))

    return {
      boundaries: { endpoints, crossings },
      evidence: [...evidenceById.values()].sort((left, right) => left.id.localeCompare(right.id)),
    }
  }

  private static endpointId(endpoint: IrBoundaryEndpoint): string {
    return GeneratedSpecIdentity.boundaryEndpoint(
      endpoint.kind,
      endpoint.channel,
      endpoint.target,
      endpoint.expressionFingerprint,
    )
  }

  private static endpoint(
    endpoint: IrBoundaryEndpoint,
    endpointIds: Map<string, string>,
    crossings: GeneratedBoundaryCrossing[],
  ): GeneratedBoundaryEndpoint {
    const id = endpointIds.get(endpoint.id) ?? this.endpointId(endpoint)
    const evidence = this.sorted(
      crossings
        .filter((crossing) => crossing.endpoint_id === id)
        .flatMap((crossing) => crossing.evidence),
    )
    const unknowns = this.sorted([
      ...endpoint.unknowns,
      ...crossings
        .filter((crossing) => crossing.endpoint_id === id)
        .flatMap((crossing) =>
          crossing.unknowns.filter((unknown) => unknown === "owner component unresolved"),
        ),
    ])

    return {
      id,
      kind: endpoint.kind,
      channel: endpoint.channel,
      target: { ...endpoint.target },
      roles: this.roles(endpoint.roles),
      label: endpoint.label,
      evidence,
      confidence: endpoint.confidence,
      unknowns,
    }
  }

  private static roles(values: IrBoundaryEndpoint["roles"]): IrBoundaryEndpoint["roles"] {
    const unique = new Set(values)
    const ordered: IrBoundaryEndpoint["roles"] = ["source", "sink"]
    return ordered.filter((role) => unique.has(role))
  }

  private static sorted(values: string[]): string[] {
    return [...new Set(values)].sort((left, right) => left.localeCompare(right))
  }
}
