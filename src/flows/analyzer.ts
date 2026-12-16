import {
  type IrElement,
  type IrEntryPoint,
  type IrFlow,
  type IrFlowAccess,
  type IrFlowPath,
  type IrFlowStep,
  type IrRelationship,
} from "../analysis/ir"

export interface FlowLimits {
  maxDepth: number
  maxSteps: number
  maxPaths?: number
}

const DEFAULT_LIMITS: FlowLimits = { maxDepth: 8, maxSteps: 250, maxPaths: 16 }
const TARGETED_CHANNELS = new Set(["filesystem", "network", "environment", "database", "external"])

interface SpanNode {
  id: string
  depth: number
  seen: Set<string>
}

interface PendingPath {
  id: string
  depth: number
  steps: IrFlowStep[]
  seen: Set<string>
}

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
    const paths = this.paths(entry, byId, adjacency, limitsReached)
    this.reachability(entry.nodeId, byId, adjacency, sources, sinks, unknowns, limitsReached)
    for (const limit of limitsReached) unknowns.add(`traversal limit reached: ${limit}`)

    return {
      id: `FLOW-${entry.id}`,
      entryPointId: entry.id,
      steps,
      paths,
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
    for (;;) {
      const element = byId.get(currentId)
      if (element === undefined) break
      steps.push(this.step(element, steps.length === 0 ? "entry" : "call"))
      visited.add(currentId)
      const targets = (adjacency.get(currentId) ?? []).filter(
        (id) => byId.has(id) && !visited.has(id),
      )
      if (targets.length === 0) break
      if (depth >= this.limits.maxDepth) {
        limitsReached.add("max_depth")
        break
      }
      if (steps.length >= this.limits.maxSteps) {
        limitsReached.add("max_steps")
        break
      }
      currentId = this.deepestTarget(
        targets,
        byId,
        adjacency,
        visited,
        this.limits.maxDepth - depth,
      )
      depth++
    }

    return steps
  }

  private paths(
    entry: IrEntryPoint,
    byId: Map<string, IrElement>,
    adjacency: Map<string, string[]>,
    limitsReached: Set<string>,
  ): IrFlowPath[] {
    const maximumPaths = this.limits.maxPaths ?? 16
    const pending: PendingPath[] = [{ id: entry.nodeId, depth: 0, steps: [], seen: new Set() }]
    const paths: IrFlowPath[] = []
    while (pending.length > 0 && paths.length < maximumPaths) {
      const current = pending.pop()
      if (current === undefined) continue
      const element = byId.get(current.id)
      if (element === undefined) continue
      const steps = [
        ...current.steps,
        this.step(element, current.steps.length === 0 ? "entry" : "call"),
      ]
      const seen = new Set([...current.seen, current.id])
      const targets = (adjacency.get(current.id) ?? [])
        .filter((id) => byId.has(id) && !seen.has(id))
        .sort()
      const depthLimited = current.depth >= this.limits.maxDepth && targets.length > 0
      const stepLimited = steps.length >= this.limits.maxSteps && targets.length > 0
      if (depthLimited) limitsReached.add("max_depth")
      if (stepLimited) limitsReached.add("max_steps")
      if (targets.length === 0 || depthLimited || stepLimited) {
        paths.push({ id: `${entry.id}#path-${paths.length + 1}`, steps })
        continue
      }
      for (const target of [...targets].reverse()) {
        pending.push({
          id: target,
          depth: current.depth + 1,
          steps,
          seen,
        })
      }
      if (pending.length > 0 && paths.length + pending.length > maximumPaths) {
        limitsReached.add("max_paths")
      }
    }
    if (pending.length > 0) limitsReached.add("max_paths")
    if (paths.length === 0) {
      const element = byId.get(entry.nodeId)
      if (element !== undefined) {
        paths.push({
          id: `${entry.id}#path-1`,
          steps: [this.step(element, "entry")],
        })
      }
    }

    return paths
  }

  private deepestTarget(
    candidates: string[],
    byId: Map<string, IrElement>,
    adjacency: Map<string, string[]>,
    visited: Set<string>,
    budget: number,
  ): string {
    let selected = candidates[0] ?? ""
    let bestLength = -1
    for (const candidate of [...candidates].sort()) {
      const length = this.span(candidate, byId, adjacency, visited, budget)
      if (length <= bestLength) continue
      selected = candidate
      bestLength = length
    }

    return selected
  }

  private span(
    start: string,
    byId: Map<string, IrElement>,
    adjacency: Map<string, string[]>,
    visited: Set<string>,
    budget: number,
  ): number {
    if (budget <= 0) return 0
    const pending: SpanNode[] = [{ id: start, depth: 1, seen: new Set([...visited, start]) }]
    let best = 0
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index]
      if (current === undefined) continue
      if (!byId.has(current.id)) continue
      best = Math.max(best, current.depth)
      pending.push(...this.spanExtensions(current, adjacency, byId, budget))
    }

    return best
  }

  private spanExtensions(
    current: SpanNode,
    adjacency: Map<string, string[]>,
    byId: Map<string, IrElement>,
    budget: number,
  ): SpanNode[] {
    if (current.depth >= budget) return []

    return (adjacency.get(current.id) ?? [])
      .filter((id) => byId.has(id) && !current.seen.has(id))
      .sort()
      .map((id) => ({
        id,
        depth: current.depth + 1,
        seen: new Set([...current.seen, id]),
      }))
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
      this.accesses(element, sources, sinks, unknowns)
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
    unknowns: Set<string>,
  ): void {
    for (const access of element.dataAccess) {
      if (this.unresolvedAccess(access)) {
        unknowns.add(`unresolved ${access.channel} access: ${this.sourceLabel(access.source)}`)
      }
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

  private sourceLabel(value: string): string {
    const normalized = value.replace(/\s+/g, " ").trim()
    if (normalized.length <= 120) return normalized
    return `${normalized.slice(0, 117)}...`
  }

  private unresolvedAccess(access: IrElement["dataAccess"][number]): boolean {
    if (!TARGETED_CHANNELS.has(access.channel)) return false
    return access.target === undefined || access.target.trim() === ""
  }

  private accessIdentity(value: IrFlowAccess): string {
    return `${value.channel}\u0000${value.source}\u0000${value.target ?? ""}`
  }

  private accessKey(value: IrFlowAccess): string {
    return `${value.nodeId}\u0000${value.channel}\u0000${value.source}\u0000${value.target ?? ""}\u0000${value.line}`
  }
}
