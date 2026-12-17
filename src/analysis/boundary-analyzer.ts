import { IrIdentity, type IrDataAccess, type IrElement, type IrConfidence } from "./ir"
import type {
  IrBoundaries,
  IrBoundaryCrossing,
  IrBoundaryEndpoint,
  IrBoundaryRole,
  IrBoundaryTarget,
} from "./boundary-types"
import { BoundaryTargetResolver, type ResolvedBoundaryAccess } from "./boundary-target"

const TEST_PATH = /(?:^tests?\/|\.test\.|\.spec\.)/

export class BoundaryAnalyzer {
  static analyze(elements: IrElement[]): IrBoundaries {
    const endpoints = new Map<string, IrBoundaryEndpoint>()
    const crossings = new Map<string, IrBoundaryCrossing>()
    for (const element of [...elements].sort((left, right) => left.id.localeCompare(right.id))) {
      if (TEST_PATH.test(element.filePath) || element.type === "module") continue
      const accesses = [...element.dataAccess].sort((left, right) =>
        this.compareAccess(left, right),
      )
      for (const access of accesses) {
        this.record(element, access, endpoints, crossings)
      }
    }

    return {
      endpoints: [...endpoints.values()].sort((left, right) => left.id.localeCompare(right.id)),
      crossings: [...crossings.values()].sort((left, right) => left.id.localeCompare(right.id)),
    }
  }

  private static record(
    element: IrElement,
    access: IrDataAccess,
    endpoints: Map<string, IrBoundaryEndpoint>,
    crossings: Map<string, IrBoundaryCrossing>,
  ): void {
    const resolved = BoundaryTargetResolver.resolve(access)
    const endpointId = this.endpointId(resolved)
    const symbolId = element.type === "module" ? null : element.id
    const crossingId = IrIdentity.boundaryCrossing(
      endpointId,
      resolved.role,
      element.id,
      symbolId,
      resolved.operation,
      resolved.fingerprint,
    )
    const anchor = `${element.id}#L${access.line}`
    const resolution = IrIdentity.boundaryResolution(resolved.target)
    const confidence = this.confidence(resolved.target)
    this.recordEndpoint(endpoints, endpointId, resolved, anchor, confidence)
    this.recordCrossing(crossings, {
      id: crossingId,
      endpointId,
      role: resolved.role,
      direction: resolved.direction,
      owner: { implementationId: element.id, symbolId },
      operation: resolved.operation,
      resolution,
      basis: "static-inferred",
      evidence: [anchor],
      confidence,
      unknowns: resolved.unknowns,
      source: access.source,
      provenance: `analysis:${element.filePath}:${access.line}`,
      line: access.line,
      expressionFingerprint: resolved.fingerprint,
    })
  }

  private static endpointId(resolved: ResolvedBoundaryAccess): string {
    const fingerprint = resolved.target.status === "resolved" ? null : resolved.fingerprint
    return IrIdentity.boundaryEndpoint(
      resolved.kind,
      resolved.channel,
      resolved.target,
      fingerprint,
    )
  }

  private static recordEndpoint(
    endpoints: Map<string, IrBoundaryEndpoint>,
    endpointId: string,
    resolved: ResolvedBoundaryAccess,
    anchor: string,
    confidence: IrConfidence,
  ): void {
    const existing = endpoints.get(endpointId)
    if (existing !== undefined) {
      existing.roles = this.roles([...existing.roles, resolved.role])
      existing.evidence = this.sorted([...existing.evidence, anchor])
      existing.unknowns = this.sorted([...existing.unknowns, ...resolved.unknowns])
      existing.confidence = confidence
      return
    }
    endpoints.set(endpointId, {
      id: endpointId,
      kind: resolved.kind,
      channel: resolved.channel,
      target: { ...resolved.target },
      roles: this.roles([resolved.role]),
      label: resolved.label,
      evidence: [anchor],
      confidence,
      unknowns: this.sorted(resolved.unknowns),
      expressionFingerprint: resolved.target.status === "resolved" ? null : resolved.fingerprint,
    })
  }

  private static recordCrossing(
    crossings: Map<string, IrBoundaryCrossing>,
    crossing: IrBoundaryCrossing,
  ): void {
    const existing = crossings.get(crossing.id)
    if (existing !== undefined) {
      existing.evidence = this.sorted([...existing.evidence, ...crossing.evidence])
      existing.unknowns = this.sorted([...existing.unknowns, ...crossing.unknowns])
      return
    }
    crossings.set(crossing.id, crossing)
  }

  private static confidence(target: IrBoundaryTarget): IrConfidence {
    if (target.status === "resolved") return "inferred"
    if (target.reason === "redacted" || target.reason === "not-observed") return "unknown"

    return "ambiguous"
  }

  private static roles(values: IrBoundaryRole[]): IrBoundaryRole[] {
    const unique = new Set(values)
    const ordered: IrBoundaryRole[] = ["source", "sink"]
    return ordered.filter((role) => unique.has(role))
  }

  private static compareAccess(left: IrDataAccess, right: IrDataAccess): number {
    const leftKey = `${left.line}\u0000${left.kind}\u0000${left.channel}\u0000${left.source}`
    const rightKey = `${right.line}\u0000${right.kind}\u0000${right.channel}\u0000${right.source}`
    if (leftKey < rightKey) return -1
    if (leftKey > rightKey) return 1

    return 0
  }

  private static sorted(values: string[]): string[] {
    return [...new Set(values)].sort((left, right) => left.localeCompare(right))
  }
}
