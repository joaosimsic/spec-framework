import { SecretRedactor } from "../ai/redaction"
import {
  IrIdentity,
  type IrBehaviorContract,
  type IrBehaviorNode,
  type IrCall,
  type IrElement,
  type IrEntryPoint,
  type IrRelationship,
} from "./ir"
import type { IrBoundaries, IrBoundaryCrossing, IrBoundaryEndpoint } from "./boundary-types"
import type { IrLineageNode, IrLineageState, IrLineageUnknown } from "./lineage-types"

const LABEL_LIMIT = 120

export interface LineageCrossingInfo {
  crossing: IrBoundaryCrossing
  nodeId: string
  unknown: IrLineageUnknown | null
}

export interface LineageNodeMapping {
  nodeId: string
  state: IrLineageState | null
  unknown: IrLineageUnknown | null
}

export interface LineageAttachments {
  sources: LineageCrossingInfo[]
  sinks: LineageCrossingInfo[]
}

export interface LineageBehavior {
  behavior: IrBehaviorContract
  entryNodeId: string
  nodes: Map<string, IrBehaviorNode>
  edges: Map<string, Array<{ targetId: string; label: string | null }>>
  callableNodeId: string
  mappings: Map<string, LineageNodeMapping>
  attachments: Map<string, LineageAttachments>
}

export interface LineageModule {
  entryPointId: string
  callableNodeId: string
  attachments: LineageAttachments
  callees: LineageBehavior[]
}

export interface LineageGraph {
  nodes: Map<string, IrLineageNode>
  behaviors: Map<string, LineageBehavior>
  behaviorsBySymbol: Map<string, LineageBehavior[]>
  modules: Map<string, LineageModule>
}

export class LineageGraphBuilder {
  private readonly nodes = new Map<string, IrLineageNode>()
  private readonly elements: Map<string, IrElement>
  private readonly endpoints: Map<string, IrBoundaryEndpoint>
  private readonly behaviorsBySymbol = new Map<string, LineageBehavior[]>()

  constructor(
    private readonly elementsList: IrElement[],
    private readonly relationships: IrRelationship[],
    private readonly entryPoints: IrEntryPoint[],
    private readonly behaviors: IrBehaviorContract[],
    private readonly boundaries: IrBoundaries,
  ) {
    this.elements = new Map(elementsList.map((element) => [element.id, element]))
    this.endpoints = new Map(boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint]))
  }

  build(): LineageGraph {
    this.addBoundaryNodes()
    const behaviors = this.addBehaviors()
    this.attachCrossings(behaviors)
    const modules = this.addModules(behaviors)
    this.attachModuleCrossings(modules)

    return {
      nodes: this.nodes,
      behaviors,
      behaviorsBySymbol: this.behaviorsBySymbol,
      modules,
    }
  }

  addNode(node: IrLineageNode): void {
    if (!this.nodes.has(node.id)) this.nodes.set(node.id, node)
  }

  private addBoundaryNodes(): void {
    for (const endpoint of this.boundaries.endpoints) {
      const first = this.boundaries.crossings.find(
        (crossing) => crossing.endpointId === endpoint.id,
      )
      const id = IrIdentity.lineageNode("endpoint", endpoint.id, endpoint.label)
      this.addNode({
        id,
        kind: "endpoint",
        ref: endpoint.id,
        label: endpoint.label,
        evidence: [...endpoint.evidence],
        provenance: first?.provenance ?? `analysis:${endpoint.id}`,
        confidence: endpoint.confidence,
        unknowns: [...endpoint.unknowns],
      })
    }
    for (const crossing of this.boundaries.crossings) {
      const endpoint = this.endpoints.get(crossing.endpointId)
      const label = `${crossing.role} ${crossing.operation} ${endpoint?.label ?? crossing.endpointId}`
      const id = IrIdentity.lineageNode("crossing", crossing.id, label)
      this.addNode({
        id,
        kind: "crossing",
        ref: crossing.id,
        label: this.truncate(label),
        evidence: [...crossing.evidence],
        provenance: crossing.provenance,
        confidence: crossing.confidence,
        unknowns: [...crossing.unknowns],
      })
    }
  }

  private addBehaviors(): Map<string, LineageBehavior> {
    const result = new Map<string, LineageBehavior>()
    for (const behavior of [...this.behaviors].sort((left, right) =>
      left.id.localeCompare(right.id),
    )) {
      const element = this.elements.get(behavior.symbolId)
      const label = element?.qualifiedName ?? behavior.symbolId
      const callableNodeId = IrIdentity.lineageNode("callable", behavior.id, label)
      this.addNode({
        id: callableNodeId,
        kind: "callable",
        ref: behavior.id,
        label: this.truncate(label),
        evidence: [behavior.id],
        provenance: this.behaviorProvenance(behavior),
        confidence: behavior.confidence,
        unknowns: [...behavior.unknowns].sort(),
      })
      const info: LineageBehavior = {
        behavior,
        entryNodeId: behavior.nodes.find((node) => node.kind === "entry")?.id ?? "",
        nodes: new Map(behavior.nodes.map((node) => [node.id, node])),
        edges: this.edges(behavior),
        callableNodeId,
        mappings: new Map(),
        attachments: new Map(),
      }
      this.mapBehaviorNodes(info, element)
      result.set(behavior.id, info)
      const symbol = this.behaviorsBySymbol.get(behavior.symbolId) ?? []
      symbol.push(info)
      this.behaviorsBySymbol.set(behavior.symbolId, symbol)
    }

    return result
  }

  private edges(
    behavior: IrBehaviorContract,
  ): Map<string, Array<{ targetId: string; label: string | null }>> {
    const values = new Map<string, Array<{ targetId: string; label: string | null }>>()
    for (const edge of [...behavior.edges].sort((left, right) => {
      return (
        left.sourceId.localeCompare(right.sourceId) ||
        left.targetId.localeCompare(right.targetId) ||
        (left.label ?? "").localeCompare(right.label ?? "")
      )
    })) {
      const list = values.get(edge.sourceId) ?? []
      list.push({ targetId: edge.targetId, label: edge.label })
      values.set(edge.sourceId, list)
    }

    return values
  }

  private mapBehaviorNodes(info: LineageBehavior, element: IrElement | undefined): void {
    for (const node of info.behavior.nodes) {
      const mapped = this.mapBehaviorNode(info, node, element)
      if (mapped !== null) info.mappings.set(node.id, mapped)
    }
  }

  private mapBehaviorNode(
    info: LineageBehavior,
    node: IrBehaviorNode,
    element: IrElement | undefined,
  ): LineageNodeMapping | null {
    if (node.kind === "entry") {
      return { nodeId: info.callableNodeId, state: null, unknown: null }
    }
    const label = this.nodeLabel(node)
    if (node.kind === "if" || node.kind === "switch") {
      return this.addMapped(info, node, "condition", label, null, null)
    }
    if (node.kind === "loop") {
      return this.addMapped(info, node, "loop", label, null, null)
    }
    if (node.kind === "declaration") {
      const target = this.declarationTarget(node.text?.text ?? "")
      if (target !== null) {
        return this.addMapped(
          info,
          node,
          "state",
          `declare ${target}`,
          { operation: "declare", target, ref: info.behavior.symbolId },
          null,
        )
      }
    }
    if (node.kind === "write") {
      const parsed = this.assignmentTarget(node.text?.text ?? "")
      if (parsed !== null) {
        return this.addMapped(
          info,
          node,
          "state",
          `${parsed.operation} ${parsed.target}`,
          { operation: parsed.operation, target: parsed.target, ref: info.behavior.symbolId },
          null,
        )
      }
    }
    if (node.kind === "unknown") {
      const detail = this.behaviorUnknown(info.behavior)
      const unknownId = IrIdentity.lineageNode("unknown", node.id, "Unresolved behavior")
      this.addNode({
        id: unknownId,
        kind: "unknown",
        ref: node.id,
        label: "Unresolved behavior",
        evidence: [node.id],
        provenance: this.anchorProvenance(node),
        confidence: "unknown",
        unknowns: [detail],
      })
      return {
        nodeId: unknownId,
        state: null,
        unknown: { kind: "unresolved-branch", node_id: unknownId, detail },
      }
    }
    const unresolved = this.unresolvedCall(element, node)
    if (unresolved !== null) {
      const label = `Unresolved call ${unresolved.name}`
      const unknownId = IrIdentity.lineageNode("unknown", node.id, label)
      const detail = `${unresolved.name} (${unresolved.state})`
      this.addNode({
        id: unknownId,
        kind: "unknown",
        ref: node.id,
        label: this.truncate(label),
        evidence: [node.id],
        provenance: this.anchorProvenance(node),
        confidence: "ambiguous",
        unknowns: [detail],
      })
      return {
        nodeId: unknownId,
        state: null,
        unknown: { kind: "unresolved-call", node_id: unknownId, detail },
      }
    }

    return null
  }

  private addMapped(
    info: LineageBehavior,
    node: IrBehaviorNode,
    kind: "condition" | "loop" | "state",
    label: string,
    state: IrLineageState | null,
    unknown: IrLineageUnknown | null,
  ): LineageNodeMapping {
    const id = IrIdentity.lineageNode(kind, node.id, label)
    this.addNode({
      id,
      kind,
      ref: node.id,
      label: this.truncate(label),
      evidence: [node.id],
      provenance: this.anchorProvenance(node),
      confidence: info.behavior.confidence,
      unknowns: [],
    })

    return { nodeId: id, state, unknown }
  }

  private attachCrossings(behaviors: Map<string, LineageBehavior>): void {
    for (const crossing of this.boundaries.crossings) {
      const endpoint = this.endpoints.get(crossing.endpointId)
      if (endpoint === undefined) continue
      const info = this.crossingInfo(crossing, endpoint)
      const candidates = [
        ...(this.behaviorsBySymbol.get(crossing.owner.implementationId) ?? []),
        ...(crossing.owner.symbolId === null
          ? []
          : (this.behaviorsBySymbol.get(crossing.owner.symbolId) ?? [])),
      ]
      const unique = [...new Map(candidates.map((item) => [item.behavior.id, item])).values()]
      for (const behavior of unique) {
        this.attachToBehavior(behavior, crossing, info)
      }
    }
    for (const behavior of behaviors.values()) {
      for (const list of behavior.attachments.values()) {
        list.sources.sort((left, right) => left.crossing.id.localeCompare(right.crossing.id))
        list.sinks.sort((left, right) => left.crossing.id.localeCompare(right.crossing.id))
      }
    }
  }

  private attachToBehavior(
    behavior: LineageBehavior,
    crossing: IrBoundaryCrossing,
    info: LineageCrossingInfo,
  ): void {
    const matches = [...behavior.nodes.values()]
      .filter((node) => node.anchor.startLine === crossing.line)
      .sort((left, right) => left.id.localeCompare(right.id))
    const targets =
      matches.length > 0
        ? matches
        : [behavior.nodes.get(behavior.entryNodeId)].filter(
            (node): node is IrBehaviorNode => node !== undefined,
          )
    for (const node of targets) {
      const list = behavior.attachments.get(node.id) ?? { sources: [], sinks: [] }
      if (crossing.role === "source") list.sources.push(info)
      else list.sinks.push(info)
      behavior.attachments.set(node.id, list)
    }
  }

  private addModules(behaviors: Map<string, LineageBehavior>): Map<string, LineageModule> {
    const modules = new Map<string, LineageModule>()
    for (const entry of this.entryPoints) {
      if (this.isBehaviorEntry(entry, behaviors)) continue
      const label = entry.label || entry.nodeId
      const callableNodeId = IrIdentity.lineageNode("callable", entry.id, label)
      this.addNode({
        id: callableNodeId,
        kind: "callable",
        ref: entry.id,
        label: this.truncate(label),
        evidence: [entry.id],
        provenance: entry.provenance,
        confidence: entry.confidence,
        unknowns: [],
      })
      const callees = this.calleesFor(entry, behaviors)
      modules.set(entry.id, {
        entryPointId: entry.id,
        callableNodeId,
        attachments: { sources: [], sinks: [] },
        callees,
      })
    }

    return modules
  }

  private isBehaviorEntry(entry: IrEntryPoint, behaviors: Map<string, LineageBehavior>): boolean {
    return [...behaviors.values()].some((behavior) => behavior.behavior.symbolId === entry.nodeId)
  }

  private calleesFor(
    entry: IrEntryPoint,
    behaviors: Map<string, LineageBehavior>,
  ): LineageBehavior[] {
    const targets = new Set<string>()
    for (const relationship of this.relationships) {
      if (relationship.sourceId !== entry.nodeId) continue
      if (relationship.type !== "calls" || relationship.resolution !== "resolved") continue
      targets.add(relationship.targetId)
    }
    const values = [...targets]
      .sort()
      .flatMap((target) => this.behaviorsBySymbol.get(target) ?? [])
      .filter((behavior) => behaviors.has(behavior.behavior.id))

    return [...new Map(values.map((item) => [item.behavior.id, item])).values()]
  }

  private attachModuleCrossings(modules: Map<string, LineageModule>): void {
    for (const entry of this.entryPoints) {
      const module = modules.get(entry.id)
      if (module === undefined) continue
      const element = this.elements.get(entry.nodeId)
      const ownerId = element?.id ?? entry.nodeId
      for (const crossing of this.boundaries.crossings) {
        if (crossing.owner.implementationId !== ownerId) continue
        const endpoint = this.endpoints.get(crossing.endpointId)
        if (endpoint === undefined) continue
        const info = this.crossingInfo(crossing, endpoint)
        if (crossing.role === "source") module.attachments.sources.push(info)
        else module.attachments.sinks.push(info)
      }
      module.attachments.sources.sort((left, right) =>
        left.crossing.id.localeCompare(right.crossing.id),
      )
      module.attachments.sinks.sort((left, right) =>
        left.crossing.id.localeCompare(right.crossing.id),
      )
    }
  }

  private crossingInfo(
    crossing: IrBoundaryCrossing,
    endpoint: IrBoundaryEndpoint,
  ): LineageCrossingInfo {
    const nodeId = IrIdentity.lineageNode(
      "crossing",
      crossing.id,
      `${crossing.role} ${crossing.operation} ${endpoint.label}`,
    )
    const unknown =
      crossing.resolution === "resolved"
        ? null
        : {
            kind: "unresolved-target" as const,
            node_id: nodeId,
            detail:
              crossing.unknowns[0] ??
              `${crossing.role} crossing ${crossing.resolution} for ${endpoint.label}`,
          }

    return { crossing, nodeId, unknown }
  }

  private unresolvedCall(element: IrElement | undefined, node: IrBehaviorNode): IrCall | null {
    if (element === undefined) return null
    const line = node.anchor.startLine
    return (
      element.calls.find((call) => {
        const match = /:(\d+)$/.exec(call.provenance)
        if (match === null || Number(match[1]) !== line) return false
        return call.state === "unresolved" || call.state === "ambiguous"
      }) ?? null
    )
  }

  private behaviorUnknown(behavior: IrBehaviorContract): string {
    return behavior.unknowns.find((unknown) => unknown.includes("limit")) ?? "unresolved behavior"
  }

  private nodeLabel(node: IrBehaviorNode): string {
    const text = node.text?.text ?? node.kind
    return this.truncate(SecretRedactor.redactText(text))
  }

  private behaviorProvenance(behavior: IrBehaviorContract): string {
    const anchor = behavior.evidence[0] ?? behavior.nodes[0]?.anchor
    if (anchor === undefined) return `analysis:${behavior.symbolId}`

    return `analysis:${anchor.filePath}:${anchor.startLine}`
  }

  private anchorProvenance(node: IrBehaviorNode): string {
    return `analysis:${node.anchor.filePath}:${node.anchor.startLine}`
  }

  private declarationTarget(text: string): string | null {
    const normalized = this.normalize(text)
    if (normalized === "") return null
    const withoutType = normalized.split(":")[0] ?? normalized
    const target = (withoutType.split("=")[0] ?? "").trim()
    if (target === "") return null

    return this.truncate(target)
  }

  private assignmentTarget(text: string): { operation: "write" | "mutate"; target: string } | null {
    const normalized = this.normalize(text)
    if (normalized === "" || normalized.includes("=>")) return null
    const increment = /^\s*(\+\+|--)?\s*([A-Za-z_$][\w$.[\]'"]*)\s*(\+\+|--)?\s*$/.exec(normalized)
    if (increment !== null && (increment[1] !== undefined || increment[3] !== undefined)) {
      const target = increment[2] ?? ""
      if (target !== "") return { operation: "mutate", target: this.truncate(target) }
    }
    const assignment =
      /^\s*([^=+\-*/%!<>&|^?:]+?)\s*(?:\?\?=|\|\|=|&&=|\*\*=|<<=|>>=|>>>=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|=)(?!=|>)/.exec(
        normalized,
      )
    if (assignment === null) return null
    const target = (assignment[1] ?? "").trim()
    if (target === "" || target.includes("(")) return null
    const operator = normalized.slice(target.length).trimStart()
    const operation = operator.startsWith("=") ? "write" : "mutate"

    return { operation, target: this.truncate(target) }
  }

  private normalize(value: string): string {
    return value.replace(/\s+/g, " ").trim()
  }

  private truncate(value: string): string {
    const normalized = this.normalize(value)
    if (normalized.length <= LABEL_LIMIT) return normalized
    return `${normalized.slice(0, LABEL_LIMIT - 3)}...`
  }
}
