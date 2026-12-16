import {
  FindingScopeFactory,
  type IrBoundaries,
  type IrElement,
  type IrEntryPoint,
  type IrFinding,
  type IrFindingEvidence,
  type IrLineage,
  type IrLineagePath,
  type IrBehaviorContract,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"
import { BoundarySignalEvidence } from "./review-boundary-evidence"

export interface BypassedBoundarySignalInput {
  elements?: IrElement[]
  entryPoints?: IrEntryPoint[]
  behaviors?: IrBehaviorContract[]
  boundaries?: IrBoundaries
  lineage?: IrLineage
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
}

interface BypassGroup {
  entryPointId: string
  ownerKey: string
  sourceChannel: string
  sinkChannel: string
  paths: IrLineagePath[]
  unknowns: string[]
}

export class BypassedBoundarySignal {
  run(input: BypassedBoundarySignalInput): IrFinding[] {
    if (input.lineage === undefined || input.boundaries === undefined) return []
    const evidence = new BoundarySignalEvidence(input)
    const groups = new Map<string, BypassGroup>()
    for (const path of input.lineage.paths) {
      this.collect(groups, path, evidence)
    }
    const entryPoints = new Map(
      (input.entryPoints ?? []).map((entryPoint) => [entryPoint.id, entryPoint] as const),
    )
    return [...groups.values()]
      .map((group) => this.finding(group, entryPoints, evidence))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private collect(
    groups: Map<string, BypassGroup>,
    path: IrLineagePath,
    evidence: BoundarySignalEvidence,
  ): void {
    if (path.status !== "complete" || path.sink_crossing_id === null) return
    const sourceCrossing = evidence.crossings.get(path.source_crossing_id)
    const sinkCrossing = evidence.crossings.get(path.sink_crossing_id)
    if (sourceCrossing === undefined || sinkCrossing === undefined) return
    if (sourceCrossing.resolution !== "resolved" || sinkCrossing.resolution !== "resolved") return
    const sourceEndpoint = evidence.endpoints.get(sourceCrossing.endpointId)
    const sinkEndpoint = evidence.endpoints.get(sinkCrossing.endpointId)
    if (sourceEndpoint === undefined || sinkEndpoint === undefined) return
    if (sourceEndpoint.target.status !== "resolved" || sinkEndpoint.target.status !== "resolved") {
      return
    }
    const ownerKey = evidence.ownerUnit(sourceCrossing)
    if (ownerKey !== evidence.ownerUnit(sinkCrossing)) return
    if (!this.staysInOwner(path, ownerKey, evidence)) return
    const key = `${path.entry_point_id}\u0000${ownerKey}\u0000${sourceEndpoint.channel}\u0000${sinkEndpoint.channel}`
    const group = groups.get(key) ?? {
      entryPointId: path.entry_point_id,
      ownerKey,
      sourceChannel: sourceEndpoint.channel,
      sinkChannel: sinkEndpoint.channel,
      paths: [],
      unknowns: [],
    }
    group.paths.push(path)
    group.unknowns.push(
      ...path.unknowns.map((unknown) => `${unknown.kind}: ${unknown.detail}`),
      ...evidence.unknownsFor(sourceCrossing, sourceEndpoint),
      ...evidence.unknownsFor(sinkCrossing, sinkEndpoint),
    )
    groups.set(key, group)
  }

  private staysInOwner(
    path: IrLineagePath,
    ownerKey: string,
    evidence: BoundarySignalEvidence,
  ): boolean {
    let callableSteps = 0
    for (const step of path.steps) {
      const node = evidence.nodes.get(step.node_id)
      if (node === undefined || node.kind === "unknown") return false
      if (node.kind !== "callable") continue
      callableSteps++
      if (evidence.callableUnit(node) !== ownerKey) return false
    }
    return callableSteps > 0
  }

  private finding(
    group: BypassGroup,
    entryPoints: Map<string, IrEntryPoint>,
    evidence: BoundarySignalEvidence,
  ): IrFinding {
    const paths = [...group.paths].sort((left, right) => left.id.localeCompare(right.id))
    const affected = [...new Set(paths.map((path) => path.id))].sort()
    const scope = FindingScopeFactory.empty({ entry_point_id: group.entryPointId })
    const entryPoint = entryPoints.get(group.entryPointId)
    const entryLabel = entryPoint?.label ?? "this entry flow"
    const ownerLabel = evidence.labelFor(group.ownerKey)
    const items: IrFindingEvidence[] = paths.map((path) => {
      const crossing = evidence.crossings.get(path.source_crossing_id)
      return {
        ref: path.id,
        anchor: crossing === undefined ? null : evidence.anchorFor(crossing),
        note: `${path.status} lineage path ${group.sourceChannel} -> ${group.sinkChannel} stays within ${ownerLabel}`,
      }
    })
    const unknowns = [
      ...new Set(group.unknowns),
      "Single-owner source-to-sink pass-through is static evidence and may be an intentional adapter, relay, or interface implementation.",
    ].sort()
    return {
      id: IrIdentity.finding("REV-011", "boundary_bypass", scope, affected),
      rule_id: "REV-011",
      category: "boundary_bypass",
      family: "deterministic",
      title: "Bypassed boundary",
      severity: "warning",
      scope,
      affected_ids: affected,
      evidence: items,
      explanation: `${entryLabel} has ${paths.length} ${group.sourceChannel} to ${group.sinkChannel} source-to-sink path${paths.length === 1 ? "" : "s"} that stays within ${ownerLabel} without passing through a distinct component.`,
      recommendation:
        "Route the data through a distinct processing capability or interface, or confirm the single-owner pass-through is an intentional adapter or relay.",
      confidence: evidence.combineConfidence(paths.map((path) => path.confidence)),
      unknowns,
      comparative: null,
    }
  }
}
