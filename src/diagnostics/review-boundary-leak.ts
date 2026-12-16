import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrBoundaries,
  type IrElement,
  type IrEntryPoint,
  type IrFinding,
  type IrFindingEvidence,
  type IrLineage,
  type IrLineageNode,
  type IrLineagePath,
  type IrLineageStep,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedMapping } from "../spec"
import { BoundarySignalEvidence } from "./review-boundary-evidence"

const NON_PROCESSING_BLOCKERS = new Set<IrLineageNode["kind"]>(["unknown", "condition", "loop"])

export interface LeakedBoundarySignalInput {
  elements?: IrElement[]
  entryPoints?: IrEntryPoint[]
  behaviors?: IrBehaviorContract[]
  boundaries?: IrBoundaries
  lineage?: IrLineage
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
}

interface LeakGroup {
  entryPointId: string
  sourceComponentId: string
  sinkComponentId: string
  sourceChannel: string
  sinkChannel: string
  paths: IrLineagePath[]
  unknowns: string[]
}

export class LeakedBoundarySignal {
  run(input: LeakedBoundarySignalInput): IrFinding[] {
    if (input.lineage === undefined || input.boundaries === undefined) return []
    const evidence = new BoundarySignalEvidence(input)
    const groups = new Map<string, LeakGroup>()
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
    groups: Map<string, LeakGroup>,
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
    const sourceComponentId = evidence.componentForCrossing(sourceCrossing)
    const sinkComponentId = evidence.componentForCrossing(sinkCrossing)
    if (sourceComponentId === undefined || sinkComponentId === undefined) return
    if (sourceComponentId === sinkComponentId) return
    if (!this.directFlow(path, sourceComponentId, sinkComponentId, evidence)) return
    const key = `${path.entry_point_id}\u0000${sourceComponentId}\u0000${sinkComponentId}\u0000${sourceEndpoint.channel}\u0000${sinkEndpoint.channel}`
    const group = groups.get(key) ?? {
      entryPointId: path.entry_point_id,
      sourceComponentId,
      sinkComponentId,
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

  private directFlow(
    path: IrLineagePath,
    sourceComponentId: string,
    sinkComponentId: string,
    evidence: BoundarySignalEvidence,
  ): boolean {
    const boundaryComponents = new Set([sourceComponentId, sinkComponentId])
    let callableSteps = 0
    for (const step of path.steps) {
      const node = evidence.nodes.get(step.node_id)
      if (node === undefined) return false
      if (NON_PROCESSING_BLOCKERS.has(node.kind)) return false
      if (this.blocksDirectFlow(step, node, boundaryComponents, evidence)) return false
      if (node.kind !== "callable") continue
      callableSteps++
    }
    return callableSteps > 0
  }

  private blocksDirectFlow(
    step: IrLineageStep,
    node: IrLineageNode,
    boundaryComponents: Set<string>,
    evidence: BoundarySignalEvidence,
  ): boolean {
    if (node.kind === "state") {
      return step.state === null || step.state.operation !== "declare"
    }
    if (node.kind !== "callable") return false
    const component = evidence.callableComponent(node)
    return component === null || !boundaryComponents.has(component)
  }

  private finding(
    group: LeakGroup,
    entryPoints: Map<string, IrEntryPoint>,
    evidence: BoundarySignalEvidence,
  ): IrFinding {
    const paths = [...group.paths].sort((left, right) => left.id.localeCompare(right.id))
    const affected = [...new Set(paths.map((path) => path.id))].sort()
    const scope = FindingScopeFactory.empty({ entry_point_id: group.entryPointId })
    const entryPoint = entryPoints.get(group.entryPointId)
    const entryLabel = entryPoint?.label ?? "this entry flow"
    const sourceLabel = evidence.labelFor(group.sourceComponentId)
    const sinkLabel = evidence.labelFor(group.sinkComponentId)
    const items: IrFindingEvidence[] = paths.map((path) => {
      const crossing = evidence.crossings.get(path.source_crossing_id)
      return {
        ref: path.id,
        anchor: crossing === undefined ? null : evidence.anchorFor(crossing),
        note: `${path.status} lineage path ${group.sourceChannel} -> ${group.sinkChannel} passes from ${sourceLabel} to ${sinkLabel} without observed processing`,
      }
    })
    const unknowns = [
      ...new Set(group.unknowns),
      "Direct cross-component source-to-sink flow is static evidence; component decomposition may differ from intended boundaries and delegation may be intentional.",
    ].sort()
    return {
      id: IrIdentity.finding("REV-012", "boundary_violation", scope, affected),
      rule_id: "REV-012",
      category: "boundary_violation",
      family: "deterministic",
      title: "Leaked boundary flow",
      severity: "warning",
      scope,
      affected_ids: affected,
      evidence: items,
      explanation: `${entryLabel} has ${paths.length} ${group.sourceChannel} to ${group.sinkChannel} source-to-sink path${paths.length === 1 ? "" : "s"} crossing directly from ${sourceLabel} to ${sinkLabel} without observed condition, state change, or intermediate component processing.`,
      recommendation:
        "Validate or transform the source data in an owned processing capability before it reaches the sink, or confirm the direct boundary flow is intentional.",
      confidence: evidence.combineConfidence(paths.map((path) => path.confidence)),
      unknowns,
      comparative: null,
    }
  }
}
