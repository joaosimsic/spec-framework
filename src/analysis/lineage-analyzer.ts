import {
  IrIdentity,
  type IrBehaviorContract,
  type IrBehaviorNode,
  type IrElement,
  type IrEntryPoint,
  type IrRelationship,
} from "./ir"
import type { IrBoundaries } from "./boundary-types"
import {
  LineageGraphBuilder,
  type LineageAttachments,
  type LineageBehavior,
  type LineageGraph,
  type LineageNodeMapping,
} from "./lineage-graph"
import type {
  IrLineage,
  IrLineageBranch,
  IrLineagePath,
  IrLineageStep,
  IrLineageUnknown,
} from "./lineage-types"

interface ActiveSource {
  sourceCrossingId: string
  prefixSteps: IrLineageStep[]
  traceStartIndex: number
  unknowns: IrLineageUnknown[]
  hasSink: boolean
}

interface CallFrame {
  behaviorId: string
  localVisited: Set<string>
  returnNodes: string[]
  pendingBranch: IrLineageBranch | null
}

interface TraversalState {
  behaviorId: string | null
  moduleEntryId: string | null
  nodeId: string
  localVisited: Set<string>
  callStack: CallFrame[]
  pendingBranch: IrLineageBranch | null
  trace: IrLineageStep[]
  active: ActiveSource[]
}

const EMPTY_BRANCH: IrLineageBranch = { condition: null, case: null, edge: null }
const BRANCH_KINDS = new Set<IrBehaviorNode["kind"]>(["if", "switch", "loop", "try", "catch"])

export class LineageAnalyzer {
  private readonly graph: LineageGraph
  private readonly paths = new Map<string, IrLineagePath>()

  constructor(
    elements: IrElement[],
    relationships: IrRelationship[],
    private readonly entryPoints: IrEntryPoint[],
    behaviors: IrBehaviorContract[],
    boundaries: IrBoundaries,
  ) {
    this.graph = new LineageGraphBuilder(
      elements,
      relationships,
      entryPoints,
      behaviors,
      boundaries,
    ).build()
  }

  static analyze(
    elements: IrElement[],
    relationships: IrRelationship[],
    entryPoints: IrEntryPoint[],
    behaviors: IrBehaviorContract[],
    boundaries: IrBoundaries,
  ): IrLineage {
    const analyzer = new LineageAnalyzer(
      elements,
      relationships,
      entryPoints,
      behaviors,
      boundaries,
    )
    return analyzer.run()
  }

  private run(): IrLineage {
    for (const entry of this.entryPoints) {
      this.traceEntry(entry)
    }
    const nodes = [...this.graph.nodes.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    const paths = [...this.paths.values()].sort((left, right) => left.id.localeCompare(right.id))

    return { nodes, paths }
  }

  private traceEntry(entry: IrEntryPoint): void {
    const behaviors = [...this.graph.behaviors.values()].filter(
      (behavior) => behavior.behavior.symbolId === entry.nodeId,
    )
    const pending: TraversalState[] = []
    for (const behavior of behaviors.sort((left, right) =>
      left.behavior.id.localeCompare(right.behavior.id),
    )) {
      if (behavior.entryNodeId === "") continue
      pending.push({
        behaviorId: behavior.behavior.id,
        moduleEntryId: null,
        nodeId: behavior.entryNodeId,
        localVisited: new Set([behavior.entryNodeId]),
        callStack: [],
        pendingBranch: null,
        trace: [],
        active: [],
      })
    }
    const module = this.graph.modules.get(entry.id)
    if (behaviors.length === 0 && module !== undefined) {
      pending.push({
        behaviorId: null,
        moduleEntryId: entry.id,
        nodeId: module.callableNodeId,
        localVisited: new Set(),
        callStack: [],
        pendingBranch: null,
        trace: [],
        active: [],
      })
    }
    while (pending.length > 0) {
      const state = pending.pop()
      if (state === undefined) continue
      this.process(entry, state, pending)
    }
  }

  private process(entry: IrEntryPoint, state: TraversalState, pending: TraversalState[]): void {
    if (state.moduleEntryId !== null) {
      this.processModule(entry, state, pending)
      return
    }
    const info = this.graph.behaviors.get(state.behaviorId ?? "")
    if (info === undefined) {
      this.finishBranch(entry, state.active, state.trace)
      return
    }
    const node = info.nodes.get(state.nodeId)
    if (node === undefined) {
      this.returnOrFinish(entry, state, pending)
      return
    }
    const mapping = info.mappings.get(state.nodeId) ?? null
    const attachments = info.attachments.get(state.nodeId) ?? { sources: [], sinks: [] }
    const incoming = state.pendingBranch
    const nodeBranch = incoming ?? EMPTY_BRANCH
    const trace = [...state.trace]
    let active = [...state.active]
    if (mapping !== null) {
      trace.push(this.step(mapping.nodeId, nodeBranch, mapping.state))
      if (mapping.unknown !== null) active = this.addUnknown(active, mapping.unknown)
    }
    const represented =
      mapping !== null || attachments.sources.length > 0 || attachments.sinks.length > 0
    const pendingAfter = represented ? null : incoming
    active = this.addSources(entry, state, info, mapping, attachments, trace, active, nodeBranch)
    this.emitSinks(entry, info, attachments, trace, active, nodeBranch)
    if (attachments.sinks.length > 0) {
      active = active.map((source) => ({ ...source, hasSink: true }))
    }
    const outgoing = info.edges.get(state.nodeId) ?? []
    const branches = outgoing.map((edge) => ({
      targetId: edge.targetId,
      branch:
        this.branchFor(node, edge.label) ??
        this.edgeBranch(info, edge.targetId, edge.label) ??
        pendingAfter,
    }))
    const callees = this.callees(node)
    if (callees.length > 0) {
      for (const callee of callees) {
        if (this.isRecursive(state, callee)) {
          this.emitCycle(entry, callee, active, trace, pendingAfter)
          continue
        }
        const frame: CallFrame = {
          behaviorId: info.behavior.id,
          localVisited: new Set(state.localVisited),
          returnNodes: outgoing.map((edge) => edge.targetId),
          pendingBranch: null,
        }
        if (callee.entryNodeId === "") {
          this.continueAfterReturn(
            entry,
            [...state.callStack, frame],
            trace,
            active,
            pending,
            pendingAfter,
          )
          continue
        }
        pending.push({
          behaviorId: callee.behavior.id,
          moduleEntryId: null,
          nodeId: callee.entryNodeId,
          localVisited: new Set([callee.entryNodeId]),
          callStack: [...state.callStack, frame],
          pendingBranch: pendingAfter,
          trace,
          active,
        })
      }
      return
    }
    if (branches.length === 0) {
      this.returnOrFinish(entry, state, pending, trace, active)
      return
    }
    for (const item of [...branches].reverse()) {
      if (state.localVisited.has(item.targetId)) {
        this.emitCycleNode(entry, info, item.targetId, active, trace, item.branch)
        continue
      }
      pending.push({
        behaviorId: info.behavior.id,
        moduleEntryId: null,
        nodeId: item.targetId,
        localVisited: new Set([...state.localVisited, item.targetId]),
        callStack: [...state.callStack],
        pendingBranch: item.branch,
        trace,
        active,
      })
    }
  }

  private processModule(
    entry: IrEntryPoint,
    state: TraversalState,
    pending: TraversalState[],
  ): void {
    const module = this.graph.modules.get(state.moduleEntryId ?? "")
    if (module === undefined) return
    const branch = state.pendingBranch ?? EMPTY_BRANCH
    const trace = [...state.trace, this.step(module.callableNodeId, branch, null)]
    let active = [...state.active]
    active = this.addModuleSources(entry, module.callableNodeId, module.attachments, trace, active)
    this.emitModuleSinks(entry, module.attachments, trace, active)
    if (module.attachments.sinks.length > 0) {
      active = active.map((source) => ({ ...source, hasSink: true }))
    }
    if (module.callees.length === 0) {
      this.finishBranch(entry, active, trace)
      return
    }
    for (const callee of [...module.callees].reverse()) {
      if (callee.entryNodeId === "") continue
      pending.push({
        behaviorId: callee.behavior.id,
        moduleEntryId: null,
        nodeId: callee.entryNodeId,
        localVisited: new Set([callee.entryNodeId]),
        callStack: [],
        pendingBranch: state.pendingBranch,
        trace,
        active,
      })
    }
  }

  private returnOrFinish(
    entry: IrEntryPoint,
    state: TraversalState,
    pending: TraversalState[],
    trace = state.trace,
    active = state.active,
  ): void {
    if (state.callStack.length === 0) {
      this.finishBranch(entry, active, trace)
      return
    }
    this.continueAfterReturn(entry, state.callStack, trace, active, pending, state.pendingBranch)
  }

  private continueAfterReturn(
    entry: IrEntryPoint,
    callStack: CallFrame[],
    trace: IrLineageStep[],
    active: ActiveSource[],
    pending: TraversalState[],
    returnBranch: IrLineageBranch | null,
  ): void {
    const stack = [...callStack]
    while (stack.length > 0) {
      const frame = stack.pop()
      if (frame === undefined) continue
      if (frame.returnNodes.length === 0) continue
      for (const nodeId of [...frame.returnNodes].reverse()) {
        if (frame.localVisited.has(nodeId)) {
          const targetInfo = this.graph.behaviors.get(frame.behaviorId)
          if (targetInfo !== undefined) {
            this.emitCycleNode(
              entry,
              targetInfo,
              nodeId,
              active,
              trace,
              returnBranch ?? frame.pendingBranch,
            )
          }
          continue
        }
        pending.push({
          behaviorId: frame.behaviorId,
          moduleEntryId: null,
          nodeId,
          localVisited: new Set([...frame.localVisited, nodeId]),
          callStack: stack,
          pendingBranch: returnBranch ?? frame.pendingBranch,
          trace,
          active,
        })
      }
      return
    }
    this.finishBranch(entry, active, trace)
  }

  private addSources(
    entry: IrEntryPoint,
    state: TraversalState,
    info: LineageBehavior,
    mapping: LineageNodeMapping | null,
    attachments: LineageAttachments,
    trace: IrLineageStep[],
    active: ActiveSource[],
    branch: IrLineageBranch,
  ): ActiveSource[] {
    let values = active
    for (const source of attachments.sources) {
      const sourceStep = this.step(source.nodeId, branch, null)
      const prefix = [sourceStep]
      if (mapping?.nodeId !== info.callableNodeId) {
        prefix.push(this.step(info.callableNodeId, branch, null))
      }
      const traceStartIndex =
        mapping !== null && trace.length > 0 && mapping.nodeId === trace.at(-1)?.node_id
          ? trace.length - 1
          : trace.length
      const unknowns: IrLineageUnknown[] = []
      if (source.unknown !== null) unknowns.push({ ...source.unknown })
      const nodeUnknown = mapping?.unknown ?? null
      if (nodeUnknown !== null && nodeUnknown.node_id !== source.nodeId) {
        unknowns.push({ ...nodeUnknown })
      }
      values = [
        ...values,
        {
          sourceCrossingId: source.crossing.id,
          prefixSteps: prefix,
          traceStartIndex,
          unknowns,
          hasSink: false,
        },
      ]
    }
    return values
  }

  private addModuleSources(
    entry: IrEntryPoint,
    callableNodeId: string,
    attachments: LineageAttachments,
    trace: IrLineageStep[],
    active: ActiveSource[],
  ): ActiveSource[] {
    let values = active
    for (const source of attachments.sources) {
      const prefix = [this.step(source.nodeId, EMPTY_BRANCH, null)]
      if (source.nodeId !== callableNodeId)
        prefix.push(this.step(callableNodeId, EMPTY_BRANCH, null))
      values = [
        ...values,
        {
          sourceCrossingId: source.crossing.id,
          prefixSteps: prefix,
          traceStartIndex: trace.length,
          unknowns: source.unknown === null ? [] : [{ ...source.unknown }],
          hasSink: false,
        },
      ]
    }
    return values
  }

  private emitSinks(
    entry: IrEntryPoint,
    info: LineageBehavior,
    attachments: LineageAttachments,
    trace: IrLineageStep[],
    active: ActiveSource[],
    branch: IrLineageBranch,
  ): void {
    for (const sink of attachments.sinks) {
      const sinkStep = this.step(sink.nodeId, branch, null)
      for (const source of active) {
        const steps = [
          ...source.prefixSteps.map((step) => this.cloneStep(step)),
          ...trace.slice(source.traceStartIndex).map((step) => this.cloneStep(step)),
          this.cloneStep(sinkStep),
        ]
        const unknowns = [...source.unknowns.map((unknown) => ({ ...unknown }))]
        if (sink.unknown !== null) unknowns.push({ ...sink.unknown })
        this.emitPath(entry.id, source, sink.crossing.id, steps, this.uniqueUnknowns(unknowns))
      }
    }
  }

  private emitModuleSinks(
    entry: IrEntryPoint,
    attachments: LineageAttachments,
    trace: IrLineageStep[],
    active: ActiveSource[],
  ): void {
    for (const sink of attachments.sinks) {
      const sinkStep = this.step(sink.nodeId, EMPTY_BRANCH, null)
      for (const source of active) {
        const steps = [
          ...source.prefixSteps.map((step) => this.cloneStep(step)),
          ...trace.slice(source.traceStartIndex).map((step) => this.cloneStep(step)),
          this.cloneStep(sinkStep),
        ]
        const unknowns = [...source.unknowns.map((unknown) => ({ ...unknown }))]
        if (sink.unknown !== null) unknowns.push({ ...sink.unknown })
        this.emitPath(entry.id, source, sink.crossing.id, steps, this.uniqueUnknowns(unknowns))
      }
    }
  }

  private finishBranch(entry: IrEntryPoint, active: ActiveSource[], trace: IrLineageStep[]): void {
    for (const source of active) {
      if (source.hasSink) continue
      const steps = [
        ...source.prefixSteps.map((step) => this.cloneStep(step)),
        ...trace.slice(source.traceStartIndex).map((step) => this.cloneStep(step)),
      ]
      const last = steps.at(-1)?.node_id ?? null
      const unknowns = [
        ...source.unknowns.map((unknown) => ({ ...unknown })),
        {
          kind: "unresolved-target" as const,
          node_id: last,
          detail: "path reached no sink crossing",
        },
      ]
      this.emitPath(entry.id, source, null, steps, this.uniqueUnknowns(unknowns))
    }
  }

  private emitCycle(
    entry: IrEntryPoint,
    callee: LineageBehavior,
    active: ActiveSource[],
    trace: IrLineageStep[],
    branch: IrLineageBranch | null,
  ): void {
    const node = this.graph.nodes.get(callee.callableNodeId)
    this.emitCycleUnknown(
      entry,
      callee.callableNodeId,
      node?.label ?? "callable",
      node?.provenance ?? `analysis:${callee.behavior.id}`,
      active,
      trace,
      branch,
    )
  }

  private emitCycleNode(
    entry: IrEntryPoint,
    info: LineageBehavior,
    targetNodeId: string,
    active: ActiveSource[],
    trace: IrLineageStep[],
    branch: IrLineageBranch | null,
  ): void {
    const target = info.nodes.get(targetNodeId)
    const mapping = info.mappings.get(targetNodeId)
    const label =
      mapping === null || mapping === undefined
        ? (target?.text?.text ?? target?.kind ?? targetNodeId)
        : (this.graph.nodes.get(mapping.nodeId)?.label ?? targetNodeId)
    this.emitCycleUnknown(
      entry,
      mapping?.nodeId ?? targetNodeId,
      this.truncate(label),
      target === undefined
        ? `analysis:${info.behavior.id}`
        : `analysis:${target.anchor.filePath}:${target.anchor.startLine}`,
      active,
      trace,
      branch,
    )
  }

  private emitCycleUnknown(
    entry: IrEntryPoint,
    targetNodeId: string,
    targetLabel: string,
    provenance: string,
    active: ActiveSource[],
    trace: IrLineageStep[],
    branch: IrLineageBranch | null,
  ): void {
    const label = `Cycle to ${targetLabel}`
    const id = IrIdentity.lineageNode("unknown", null, label)
    const detail = `cycle detected at ${targetLabel}`
    if (!this.graph.nodes.has(id)) {
      this.graph.nodes.set(id, {
        id,
        kind: "unknown",
        ref: null,
        label: this.truncate(label),
        evidence: [targetNodeId],
        provenance,
        confidence: "inferred",
        unknowns: [detail],
      })
    }
    const unknown: IrLineageUnknown = { kind: "unresolved-branch", node_id: id, detail }
    const cycleStep = this.step(id, branch ?? EMPTY_BRANCH, null)
    for (const source of active) {
      const steps = [
        ...source.prefixSteps.map((step) => this.cloneStep(step)),
        ...trace.slice(source.traceStartIndex).map((step) => this.cloneStep(step)),
        this.cloneStep(cycleStep),
      ]
      const unknowns = this.uniqueUnknowns([
        ...source.unknowns.map((item) => ({ ...item })),
        unknown,
      ])
      this.emitPath(entry.id, source, null, steps, unknowns)
    }
  }

  private emitPath(
    entryPointId: string,
    source: ActiveSource,
    sinkCrossingId: string | null,
    steps: IrLineageStep[],
    unknowns: IrLineageUnknown[],
  ): void {
    const nodeRefs = steps.map((step) => this.stepRef(step))
    const id = IrIdentity.lineagePath(
      entryPointId,
      source.sourceCrossingId,
      sinkCrossingId,
      nodeRefs,
    )
    if (this.paths.has(id)) return
    const status = sinkCrossingId !== null && unknowns.length === 0 ? "complete" : "unresolved"
    const evidence = this.pathEvidence(steps, source.sourceCrossingId, sinkCrossingId)
    this.paths.set(id, {
      id,
      entry_point_id: entryPointId,
      source_crossing_id: source.sourceCrossingId,
      sink_crossing_id: sinkCrossingId,
      status,
      steps,
      unknowns,
      evidence,
      confidence: this.pathConfidence(steps, unknowns),
    })
  }

  private pathConfidence(
    steps: IrLineageStep[],
    unknowns: IrLineageUnknown[],
  ): IrLineagePath["confidence"] {
    if (unknowns.length === 0) return "inferred"
    const unknownConfidence = steps.some((step) => {
      const node = this.graph.nodes.get(step.node_id)
      return node?.confidence === "unknown"
    })
    return unknownConfidence ? "unknown" : "ambiguous"
  }

  private pathEvidence(
    steps: IrLineageStep[],
    sourceCrossingId: string,
    sinkCrossingId: string | null,
  ): string[] {
    const values = new Set<string>([sourceCrossingId])
    if (sinkCrossingId !== null) values.add(sinkCrossingId)
    for (const step of steps) {
      const ref = this.graph.nodes.get(step.node_id)?.ref
      if (ref !== null && ref !== undefined) values.add(ref)
    }
    return [...values].sort((left, right) => left.localeCompare(right))
  }

  private stepRef(step: IrLineageStep): string {
    const ref = this.nodeRef(step.node_id)
    const branch = `${step.branch.edge ?? ""}:${step.branch.case ?? ""}`
    return `${ref}#${branch}`
  }

  private nodeRef(nodeId: string): string {
    const node = this.graph.nodes.get(nodeId)
    if (node === undefined) return nodeId
    return node.ref ?? `unknown:${node.label}`
  }

  private callees(node: IrBehaviorNode): LineageBehavior[] {
    const calleeId = node.calleeId ?? null
    if (calleeId === null) return []
    const values = this.graph.behaviorsBySymbol.get(calleeId) ?? []
    return values
      .filter((behavior) => this.graph.behaviors.has(behavior.behavior.id))
      .sort((left, right) => left.behavior.id.localeCompare(right.behavior.id))
  }

  private isRecursive(state: TraversalState, callee: LineageBehavior): boolean {
    if (callee.behavior.id === state.behaviorId) return true
    return state.callStack.some((frame) => frame.behaviorId === callee.behavior.id)
  }

  private branchFor(node: IrBehaviorNode, label: string | null): IrLineageBranch | null {
    if (!BRANCH_KINDS.has(node.kind)) return null
    const condition =
      node.kind === "if" || node.kind === "switch" || node.kind === "loop"
        ? (node.text?.text ?? null)
        : null
    if (node.kind === "switch") {
      if (label === "default") return { condition, case: "default", edge: "default" }
      if (label !== null && label.startsWith("case ")) {
        return { condition, case: this.caseValue(label.slice(5)), edge: "case" }
      }
    }
    return { condition, case: null, edge: label }
  }

  private caseValue(value: string): string {
    const trimmed = value.trim()
    if (
      trimmed.length >= 2 &&
      ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ) {
      return trimmed.slice(1, -1)
    }

    return trimmed
  }

  private edgeBranch(
    info: LineageBehavior,
    targetId: string,
    label: string | null,
  ): IrLineageBranch | null {
    if (label === null) return null
    const target = info.nodes.get(targetId)
    const condition = target?.kind === "loop" ? (target.text?.text ?? null) : null

    return { condition, case: null, edge: label }
  }

  private addUnknown(active: ActiveSource[], unknown: IrLineageUnknown): ActiveSource[] {
    return active.map((source) => ({
      ...source,
      unknowns: this.uniqueUnknowns([
        ...source.unknowns.map((item) => ({ ...item })),
        { ...unknown },
      ]),
    }))
  }

  private uniqueUnknowns(values: IrLineageUnknown[]): IrLineageUnknown[] {
    return [
      ...new Map(
        values.map((item) => [`${item.kind}\u0000${item.node_id ?? ""}\u0000${item.detail}`, item]),
      ).values(),
    ].sort((left, right) =>
      `${left.kind}\u0000${left.node_id ?? ""}\u0000${left.detail}`.localeCompare(
        `${right.kind}\u0000${right.node_id ?? ""}\u0000${right.detail}`,
      ),
    )
  }

  private step(
    nodeId: string,
    branch: IrLineageBranch,
    state: IrLineageStep["state"],
  ): IrLineageStep {
    return {
      node_id: nodeId,
      branch: { condition: branch.condition, case: branch.case, edge: branch.edge },
      state: state === null ? null : { ...state },
    }
  }

  private cloneStep(step: IrLineageStep): IrLineageStep {
    return {
      node_id: step.node_id,
      branch: { ...step.branch },
      state: step.state === null ? null : { ...step.state },
    }
  }

  private truncate(value: string): string {
    const normalized = value.replace(/\s+/g, " ").trim()
    if (normalized.length <= 120) return normalized
    return `${normalized.slice(0, 117)}...`
  }
}
