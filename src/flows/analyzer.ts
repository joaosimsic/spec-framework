import {
  type IrElement,
  type IrEntryPoint,
  type IrFlow,
  type IrFlowAccess,
  type IrFlowStep,
  type IrRelationship,
} from "../analysis/ir"

export interface FlowLimits {
  maxDepth: number
  maxSteps: number
}

const DEFAULT_LIMITS: FlowLimits = { maxDepth: 8, maxSteps: 250 }

export class FlowAnalyzer {
  constructor(private readonly limits: FlowLimits = DEFAULT_LIMITS) {}

  analyze(
    elements: IrElement[],
    relationships: IrRelationship[],
    entryPoints: IrEntryPoint[],
  ): IrFlow[] {
    const byId = new Map(elements.map((element) => [element.id, element]))
    const adjacency = new Map<string, string[]>()
    for (const relationship of relationships) {
      if (relationship.type !== "calls") continue
      if (relationship.resolution !== "resolved") continue
      const targets = adjacency.get(relationship.sourceId) ?? []
      targets.push(relationship.targetId)
      adjacency.set(relationship.sourceId, [...new Set(targets)].sort())
    }

    return entryPoints
      .map((entry) => this.flow(entry, byId, adjacency))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private flow(
    entry: IrEntryPoint,
    byId: Map<string, IrElement>,
    adjacency: Map<string, string[]>,
  ): IrFlow {
    const sources = new Map<string, IrFlowAccess>()
    const sinks = new Map<string, IrFlowAccess>()
    const unknowns = new Set<string>()
    const limitsReached = new Set<string>()
    const steps = this.chain(entry, byId, adjacency, limitsReached)
    this.reachability(entry.nodeId, byId, adjacency, sources, sinks, unknowns, limitsReached)

    return {
      id: `FLOW-${entry.id}`,
      entryPointId: entry.id,
      steps,
      sources: [...sources.values()].sort((left, right) =>
        this.accessKey(left).localeCompare(this.accessKey(right)),
      ),
      sinks: [...sinks.values()].sort((left, right) =>
        this.accessKey(left).localeCompare(this.accessKey(right)),
      ),
      returns: [],
      errors: [],
      evidence: "static",
      confidence: unknowns.size === 0 ? "inferred" : "ambiguous",
      unknowns: [...unknowns].sort(),
      limitsReached: [...limitsReached].sort(),
    }
  }

  private chain(
    entry: IrEntryPoint,
    byId: Map<string, IrElement>,
    adjacency: Map<string, string[]>,
    limitsReached: Set<string>,
  ): IrFlowStep[] {
    const steps: IrFlowStep[] = []
    const visited = new Set<string>()
    let currentId = entry.nodeId
    let depth = 0
    while (steps.length < this.limits.maxSteps) {
      const element = byId.get(currentId)
      if (element === undefined) break
      steps.push(this.step(element, steps.length === 0 ? "entry" : "call"))
      visited.add(currentId)
      if (depth >= this.limits.maxDepth) {
        const targets = (adjacency.get(currentId) ?? []).filter(
          (id) => byId.has(id) && !visited.has(id),
        )
        if (targets.length > 0) limitsReached.add("max_depth")
        break
      }
      const targets = (adjacency.get(currentId) ?? []).filter((id) => byId.has(id))
      if (targets.length > 1) limitsReached.add("branch")
      const next = targets.find((id) => !visited.has(id))
      if (next === undefined) break
      if (steps.length >= this.limits.maxSteps) {
        limitsReached.add("max_steps")
        break
      }
      currentId = next
      depth++
    }

    return steps
  }

  private reachability(
    entryNodeId: string,
    byId: Map<string, IrElement>,
    adjacency: Map<string, string[]>,
    sources: Map<string, IrFlowAccess>,
    sinks: Map<string, IrFlowAccess>,
    unknowns: Set<string>,
    limitsReached: Set<string>,
  ): void {
    const visited = new Set<string>()
    const pending: Array<{ id: string; depth: number }> = [{ id: entryNodeId, depth: 0 }]
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index]
      if (current === undefined) continue
      if (visited.has(current.id)) continue
      if (visited.size >= this.limits.maxSteps) {
        limitsReached.add("max_steps")
        break
      }
      const element = byId.get(current.id)
      if (element === undefined) continue
      visited.add(current.id)
      this.accesses(element, sources, sinks)
      for (const call of element.calls) {
        if (call.state !== "unresolved" && call.state !== "ambiguous") continue
        unknowns.add(`${element.filePath}:${call.name} (${call.state})`)
      }
      const targets = (adjacency.get(current.id) ?? []).filter((id) => byId.has(id))
      if (current.depth >= this.limits.maxDepth) {
        if (targets.some((id) => !visited.has(id))) limitsReached.add("max_depth")
        continue
      }
      for (const target of targets) {
        pending.push({ id: target, depth: current.depth + 1 })
      }
    }
  }

  private step(element: IrElement, kind: IrFlowStep["kind"]): IrFlowStep {
    return {
      nodeId: element.id,
      filePath: element.filePath,
      line: element.startLine,
      resolution: "resolved",
      confidence: element.confidence,
      kind,
    }
  }

  private accesses(
    element: IrElement,
    sources: Map<string, IrFlowAccess>,
    sinks: Map<string, IrFlowAccess>,
  ): void {
    for (const access of element.dataAccess) {
      const value: IrFlowAccess = {
        nodeId: element.id,
        channel: access.channel,
        source: access.source,
        ...(access.target === undefined ? {} : { target: access.target }),
        line: access.line,
      }
      const values = access.kind === "read" ? sources : sinks
      const key = this.accessIdentity(value)
      if (!values.has(key)) values.set(key, value)
    }
  }

  private accessIdentity(value: IrFlowAccess): string {
    return `${value.channel}\u0000${value.source}\u0000${value.target ?? ""}`
  }

  private accessKey(value: IrFlowAccess): string {
    return `${value.nodeId}\u0000${value.channel}\u0000${value.source}\u0000${value.target ?? ""}\u0000${value.line}`
  }
}
