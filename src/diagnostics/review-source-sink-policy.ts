import {
  FindingScopeFactory,
  type IrBoundaries,
  type IrConfidence,
  type IrElement,
  type IrEntryPoint,
  type IrFinding,
  type IrFindingEvidence,
  type IrLineage,
  type IrLineagePath,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { SourceSinkPolicyRule } from "./config"

const CONFIDENCE_RANK: Record<IrConfidence, number> = {
  observed: 0,
  inferred: 1,
  ambiguous: 2,
  unknown: 3,
}

export interface SourceSinkPolicySignalInput {
  elements?: IrElement[]
  entryPoints?: IrEntryPoint[]
  boundaries?: IrBoundaries
  lineage?: IrLineage
  rules?: SourceSinkPolicyRule[]
}

interface SourceSinkGroup {
  entryPointId: string
  sourceChannel: string
  sinkChannel: string
  paths: IrLineagePath[]
  unknowns: string[]
}

export class SourceSinkPolicySignal {
  run(input: SourceSinkPolicySignalInput): IrFinding[] {
    const rules = input.rules ?? []
    if (rules.length === 0 || input.lineage === undefined || input.boundaries === undefined) {
      return []
    }
    const crossings = new Map(
      input.boundaries.crossings.map((crossing) => [crossing.id, crossing] as const),
    )
    const endpoints = new Map(
      input.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint] as const),
    )
    const elements = new Map(
      (input.elements ?? []).map((element) => [element.id, element] as const),
    )
    const groups = new Map<string, SourceSinkGroup>()
    for (const path of input.lineage.paths) {
      if (path.sink_crossing_id === null) continue
      const sourceCrossing = crossings.get(path.source_crossing_id)
      const sinkCrossing = crossings.get(path.sink_crossing_id)
      if (sourceCrossing === undefined || sinkCrossing === undefined) continue
      const sourceEndpoint = endpoints.get(sourceCrossing.endpointId)
      const sinkEndpoint = endpoints.get(sinkCrossing.endpointId)
      if (sourceEndpoint === undefined || sinkEndpoint === undefined) continue
      const matches = rules.some(
        (rule) =>
          rule.sourceChannel === sourceEndpoint.channel &&
          rule.sinkChannel === sinkEndpoint.channel,
      )
      if (!matches) continue
      const key = `${path.entry_point_id}\u0000${sourceEndpoint.channel}\u0000${sinkEndpoint.channel}`
      const existing = groups.get(key) ?? {
        entryPointId: path.entry_point_id,
        sourceChannel: sourceEndpoint.channel,
        sinkChannel: sinkEndpoint.channel,
        paths: [],
        unknowns: [],
      }
      existing.paths.push(path)
      existing.unknowns.push(
        ...path.unknowns.map((unknown) => `${unknown.kind}: ${unknown.detail}`),
        ...this.endpointUnknowns(sourceEndpoint),
        ...this.endpointUnknowns(sinkEndpoint),
      )
      groups.set(key, existing)
    }
    return [...groups.values()]
      .map((group) => this.finding(group, input.entryPoints ?? [], crossings, elements))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private endpointUnknowns(endpoint: IrBoundaries["endpoints"][number]): string[] {
    const values = [...endpoint.unknowns]
    if (endpoint.target.reason !== null) {
      values.push(`target ${endpoint.target.status}: ${endpoint.target.reason}`)
    }
    return values
  }

  private finding(
    group: SourceSinkGroup,
    entryPoints: IrEntryPoint[],
    crossings: Map<string, IrBoundaries["crossings"][number]>,
    elements: Map<string, IrElement>,
  ): IrFinding {
    const paths = [...group.paths].sort((left, right) => left.id.localeCompare(right.id))
    const affected = [...new Set(paths.map((path) => path.id))].sort()
    const scope = FindingScopeFactory.empty({ entry_point_id: group.entryPointId })
    const entryPoint = entryPoints.find((item) => item.id === group.entryPointId)
    const label = entryPoint?.label ?? "this entry flow"
    const evidence: IrFindingEvidence[] = paths.map((path) => {
      const crossing = crossings.get(path.source_crossing_id)
      const ownerId = crossing?.owner.symbolId ?? crossing?.owner.implementationId ?? null
      const element = ownerId === null ? undefined : elements.get(ownerId)
      return {
        ref: path.id,
        anchor:
          crossing === undefined || element === undefined
            ? null
            : { file: element.filePath, line: crossing.line },
        note: `${path.status} lineage path ${group.sourceChannel} -> ${group.sinkChannel}`,
      }
    })
    const unknowns = [
      ...new Set(group.unknowns),
      "Configured source-to-sink policy is review intent, not proof of runtime behavior.",
    ].sort()
    return {
      id: IrIdentity.finding("REV-007", "unexpected_lineage", scope, affected),
      rule_id: "REV-007",
      category: "unexpected_lineage",
      family: "deterministic",
      title: "Unexpected source-to-sink path",
      severity: "warning",
      scope,
      affected_ids: affected,
      evidence,
      explanation: `${label} has ${paths.length} ${group.sourceChannel} to ${group.sinkChannel} source-to-sink path${paths.length === 1 ? "" : "s"} forbidden by configured source-to-sink policy.`,
      recommendation:
        "Route the data through an expected internal boundary or capability, or update the configured source-to-sink policy if this path is intentional.",
      confidence: this.combineConfidence(paths.map((path) => path.confidence)),
      unknowns,
      comparative: null,
    }
  }

  private combineConfidence(values: IrConfidence[]): IrConfidence {
    if (values.length === 0) return "unknown"
    return values.reduce((highest, current) =>
      CONFIDENCE_RANK[current] > CONFIDENCE_RANK[highest] ? current : highest,
    )
  }
}
