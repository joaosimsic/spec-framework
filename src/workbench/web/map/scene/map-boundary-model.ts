import type { WorkbenchSystemEdge, WorkbenchSystemNode } from "../../../types"
import { HumanLabel } from "../../lib/human-label"
import type {
  MapBoundaryCrossing,
  MapBoundaryEvidence,
  MapBoundaryInput,
  MapBoundaryInterface,
  MapBoundaryPoint,
  MapBoundaryPointKind,
  MapBoundaryPointRow,
  MapBoundaryPort,
  MapBoundaryPortRow,
} from "./map-boundary-types"

interface PointBuilder {
  id: string
  label: string
  kind: MapBoundaryPointKind
  channel: string
  nodeIds: Set<string>
  primaryNodeId: string | null
  summary: string
  relationCount: number
  unresolved: boolean
  evidence: Map<string, MapBoundaryEvidence>
}

const DATA_BOUNDARY = new Set(["data_store"])
const EXTERNAL_BOUNDARY = new Set(["external_system"])
const BOUNDARY_TYPES = new Set(["reads", "writes", "uses_external"])

export class MapBoundaryModel {
  private constructor(
    readonly points: MapBoundaryPoint[],
    readonly ports: MapBoundaryPort[],
    readonly interfaces: MapBoundaryInterface[],
    readonly crossings: MapBoundaryCrossing[],
    private readonly pointById: Map<string, MapBoundaryPoint>,
    private readonly portById: Map<string, MapBoundaryPort>,
    private readonly interfaceByPort: Map<string, MapBoundaryInterface>,
    private readonly nodePointId: Map<string, string>,
    private readonly nodeById: Map<string, WorkbenchSystemNode>,
    private readonly edges: WorkbenchSystemEdge[],
  ) {}

  static build(input: MapBoundaryInput): MapBoundaryModel {
    const nodeById = new Map(input.nodes.map((node) => [node.id, node] as const))
    const builders = new Map<string, PointBuilder>()
    for (const node of input.nodes) {
      const point = MapBoundaryModel.pointForNode(node, builders)
      if (point === null) continue
      point.nodeIds.add(node.id)
      if (point.primaryNodeId === null) point.primaryNodeId = node.id
      if (point.summary === "") point.summary = node.summary ?? ""
    }
    const actor = MapBoundaryModel.actorPoint(input)
    if (actor !== null) builders.set(actor.id, actor)
    const points = [...builders.values()]
      .map((point) => MapBoundaryModel.point(point))
      .sort(
        (left, right) => left.label.localeCompare(right.label) || left.id.localeCompare(right.id),
      )
    const pointById = new Map(points.map((point) => [point.id, point] as const))
    const nodePointId = new Map<string, string>()
    for (const point of points) {
      for (const nodeId of point.nodeIds) nodePointId.set(nodeId, point.id)
    }
    const ports = points.map((point) => MapBoundaryModel.pointPort(point))
    const portById = new Map(ports.map((port) => [port.id, port] as const))
    const interfaces = input.nodes
      .filter((node) => node.kind === "interface")
      .map((node) => MapBoundaryModel.interfaceEntry(node))
      .sort(
        (left, right) =>
          left.label.localeCompare(right.label) || left.nodeId.localeCompare(right.nodeId),
      )
    for (const item of interfaces) {
      const port = MapBoundaryModel.interfacePort(item, item.nodeId, 0, 0)
      ports.push(port)
      portById.set(port.id, port)
    }
    const interfaceByPort = new Map(interfaces.map((item) => [item.portId, item] as const))
    const crossings = MapBoundaryModel.crossingEntries(
      input.edges,
      nodeById,
      nodePointId,
      portById,
      pointById,
    )
    for (const crossing of crossings) {
      const point = pointById.get(crossing.pointId)
      const port = portById.get(crossing.portId)
      if (point === undefined || port === undefined) continue
      point.relationCount += crossing.inCount + crossing.outCount
      point.evidence = MapBoundaryModel.mergeEvidence(point.evidence, crossing.evidence)
      port.inCount += crossing.inCount
      port.outCount += crossing.outCount
      port.relationCount += crossing.inCount + crossing.outCount
    }

    return new MapBoundaryModel(
      points,
      ports,
      interfaces,
      crossings,
      pointById,
      portById,
      interfaceByPort,
      nodePointId,
      nodeById,
      input.edges,
    )
  }

  point(id: string): MapBoundaryPoint | null {
    return this.pointById.get(id) ?? null
  }

  port(id: string): MapBoundaryPort | null {
    return this.portById.get(id) ?? null
  }

  interface(id: string): MapBoundaryInterface | null {
    return this.interfaceByPort.get(id) ?? null
  }

  portForNode(nodeId: string): MapBoundaryPort | null {
    const pointId = this.nodePointId.get(nodeId)
    if (pointId === undefined) return null
    const point = this.pointById.get(pointId)
    if (point === undefined) return null

    return this.portById.get(MapBoundaryModel.portId(point)) ?? null
  }

  crossingForPort(portId: string): MapBoundaryCrossing[] {
    return this.crossings.filter((crossing) => crossing.portId === portId)
  }

  pointRows(pointId: string): MapBoundaryPointRow[] {
    const point = this.pointById.get(pointId)
    if (point === undefined) return []
    const rows = new Map<string, MapBoundaryPointRow>()
    for (const edge of this.edges) {
      if (!BOUNDARY_TYPES.has(edge.type)) continue
      const boundaryId = point.nodeIds.includes(edge.targetId)
        ? edge.targetId
        : point.nodeIds.includes(edge.sourceId)
          ? edge.sourceId
          : null
      if (boundaryId === null) continue
      const componentId = boundaryId === edge.targetId ? edge.sourceId : edge.targetId
      const component = this.nodeById.get(componentId)
      if (component === undefined || component.kind !== "component") continue
      const row = rows.get(componentId) ?? {
        componentId,
        componentLabel: HumanLabel.of(component.label),
        types: [],
        evidence: [],
      }
      if (!row.types.includes(edge.type)) row.types.push(edge.type)
      row.evidence = MapBoundaryModel.mergeEvidence(row.evidence, edge.evidence)
      rows.set(componentId, row)
    }

    return [...rows.values()]
      .map((row) => ({ ...row, types: [...row.types].sort() }))
      .sort((left, right) => left.componentLabel.localeCompare(right.componentLabel))
  }

  portRows(portId: string): MapBoundaryPortRow[] {
    return this.crossingForPort(portId).map((crossing) => {
      const point = this.pointById.get(crossing.pointId)

      return {
        pointId: crossing.pointId,
        pointLabel: point?.label ?? "Unknown external point",
        clusterLabel: crossing.clusterLabel,
        inCount: crossing.inCount,
        outCount: crossing.outCount,
        relationTypes: crossing.relationTypes,
        evidence: crossing.evidence,
      }
    })
  }

  private static pointForNode(
    node: WorkbenchSystemNode,
    builders: Map<string, PointBuilder>,
  ): PointBuilder | null {
    if (DATA_BOUNDARY.has(node.kind)) return this.dataPoint(node, builders)
    if (EXTERNAL_BOUNDARY.has(node.kind)) return this.externalPoint(node, builders)

    return null
  }

  private static dataPoint(
    node: WorkbenchSystemNode,
    builders: Map<string, PointBuilder>,
  ): PointBuilder {
    const channel = node.data_access[0]?.channel ?? node.label_anchor ?? "other"
    const target = node.public_surface[0] ?? node.label
    const key = this.dataKey(node, channel, target)
    const kind = this.dataKind(channel, target)
    const label = this.dataLabel(node, channel, target)
    const existing = builders.get(key)
    if (existing !== undefined) {
      existing.nodeIds.add(node.id)
      if (!existing.unresolved && node.confidence !== "observed") existing.unresolved = true
      return existing
    }
    const point: PointBuilder = {
      id: key,
      label,
      kind,
      channel,
      nodeIds: new Set([node.id]),
      primaryNodeId: null,
      summary: node.summary ?? "",
      relationCount: 0,
      unresolved: node.confidence !== "observed",
      evidence: new Map(),
    }
    builders.set(key, point)

    return point
  }

  private static externalPoint(
    node: WorkbenchSystemNode,
    builders: Map<string, PointBuilder>,
  ): PointBuilder | null {
    const provenance = node.provenance
    if (provenance === "analysis:external-network") {
      return this.groupedPoint(builders, "network", "Network", "network", "network", node)
    }
    if (provenance === "analysis:external-process") {
      const name = this.humanExternal(node.label)
      return this.groupedPoint(
        builders,
        `process:${name.toLowerCase()}`,
        name,
        "process",
        "external",
        node,
      )
    }
    if (provenance === "analysis:external-import" && /opencode/i.test(node.label)) {
      return this.groupedPoint(
        builders,
        "platform:opencode",
        "OpenCode",
        "platform",
        "platform",
        node,
      )
    }

    return null
  }

  private static groupedPoint(
    builders: Map<string, PointBuilder>,
    key: string,
    label: string,
    kind: MapBoundaryPointKind,
    channel: string,
    node: WorkbenchSystemNode,
  ): PointBuilder {
    const existing = builders.get(key)
    if (existing !== undefined) {
      existing.nodeIds.add(node.id)
      return existing
    }
    const point: PointBuilder = {
      id: key,
      label,
      kind,
      channel,
      nodeIds: new Set([node.id]),
      primaryNodeId: null,
      summary: node.summary ?? "",
      relationCount: 0,
      unresolved: node.confidence !== "observed",
      evidence: new Map(),
    }
    builders.set(key, point)

    return point
  }

  private static actorPoint(input: MapBoundaryInput): PointBuilder | null {
    const cli = input.entryPoints.filter((entry) => entry.kind === "cli")
    if (cli.length === 0) return null
    const evidence = input.flows
      .filter((flow) => cli.some((entry) => entry.id === flow.entryPointId))
      .flatMap((flow) => {
        const step = flow.steps[0]
        if (step === undefined || step.filePath === "") return []
        return [{ kind: "source", reference: "CLI entry", file: step.filePath, line: step.line }]
      })

    return {
      id: "actor:cli",
      label: "User / terminal",
      kind: "actor",
      channel: "cli",
      nodeIds: new Set(),
      primaryNodeId: null,
      summary: `${cli.length} command-line entry point${cli.length === 1 ? "" : "s"}.`,
      relationCount: cli.length,
      unresolved: false,
      evidence: new Map(
        evidence.map((item) => [`${item.file}:${item.line}:${item.reference}`, item]),
      ),
    }
  }

  private static point(builder: PointBuilder): MapBoundaryPoint {
    return {
      id: builder.id,
      label: builder.label,
      kind: builder.kind,
      channel: builder.channel,
      nodeIds: [...builder.nodeIds].sort(),
      primaryNodeId: builder.primaryNodeId,
      summary: builder.summary,
      relationCount: builder.relationCount,
      unresolved: builder.unresolved,
      evidence: [...builder.evidence.values()].sort(compareEvidence),
    }
  }

  private static pointPort(point: MapBoundaryPoint): MapBoundaryPort {
    return {
      id: this.portId(point),
      label: this.portLabel(point),
      pointId: point.id,
      interfaceNodeId: null,
      inCount: 0,
      outCount: 0,
      relationCount: 0,
      unresolved: point.unresolved,
    }
  }

  private static interfaceEntry(node: WorkbenchSystemNode): MapBoundaryInterface {
    const label = this.interfaceLabel(node.label)

    return {
      id: `boundary:interface:${node.id}`,
      nodeId: node.id,
      label,
      portId: `boundary:port:interface:${node.id}`,
    }
  }

  private static interfacePort(
    item: MapBoundaryInterface,
    _nodeId: string,
    inCount: number,
    outCount: number,
  ): MapBoundaryPort {
    return {
      id: item.portId,
      label: item.label.toUpperCase(),
      pointId: null,
      interfaceNodeId: item.nodeId,
      inCount,
      outCount,
      relationCount: inCount + outCount,
      unresolved: false,
    }
  }

  private static crossingEntries(
    edges: WorkbenchSystemEdge[],
    nodeById: Map<string, WorkbenchSystemNode>,
    nodePointId: Map<string, string>,
    portById: Map<string, MapBoundaryPort>,
    pointById: Map<string, MapBoundaryPoint>,
  ): MapBoundaryCrossing[] {
    const values = new Map<string, MapBoundaryCrossing>()
    for (const edge of edges) {
      if (!BOUNDARY_TYPES.has(edge.type)) continue
      const targetPoint = nodePointId.get(edge.targetId)
      const sourcePoint = nodePointId.get(edge.sourceId)
      const boundaryId = targetPoint === undefined ? edge.sourceId : edge.targetId
      const pointId = targetPoint ?? sourcePoint
      if (pointId === undefined) continue
      const point = pointById.get(pointId)
      if (point === undefined) continue
      const port = [...portById.values()].find((item) => item.pointId === pointId)
      if (port === undefined) continue
      const componentId = boundaryId === edge.targetId ? edge.sourceId : edge.targetId
      const component = nodeById.get(componentId)
      if (component === undefined || component.kind !== "component") continue
      const cluster = this.clusterFor(component, nodeById)
      const key = `${port.id}\u0000${cluster.id}`
      const crossing = values.get(key) ?? {
        id: `boundary:crossing:${key}`,
        clusterId: cluster.id,
        clusterLabel: cluster.label,
        pointId,
        portId: port.id,
        edgeIds: [],
        inCount: 0,
        outCount: 0,
        relationTypes: [],
        evidence: [],
      }
      const direction = this.direction(edge.type)
      if (direction === "in") crossing.inCount++
      else crossing.outCount++
      if (!crossing.relationTypes.includes(edge.type)) crossing.relationTypes.push(edge.type)
      crossing.edgeIds.push(edge.id)
      crossing.evidence = this.mergeEvidence(crossing.evidence, edge.evidence)
      values.set(key, crossing)
    }

    return [...values.values()]
      .map((crossing) => ({ ...crossing, relationTypes: [...crossing.relationTypes].sort() }))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private static clusterFor(
    node: WorkbenchSystemNode,
    nodeById: Map<string, WorkbenchSystemNode>,
  ): { id: string; label: string } {
    let current = node
    const seen = new Set<string>()
    while (current.parent_id !== null && !seen.has(current.id)) {
      seen.add(current.id)
      const parent = nodeById.get(current.parent_id)
      if (parent === undefined) break
      if (parent.kind === "subsystem") return { id: parent.id, label: parent.label }
      current = parent
    }

    return { id: "cluster:other", label: "Other" }
  }

  private static direction(type: string): "in" | "out" {
    if (type === "reads") return "in"

    return "out"
  }

  private static dataKey(node: WorkbenchSystemNode, channel: string, target: string): string {
    if (channel === "filesystem") return "storage:filesystem"
    if (channel === "environment") return "config:environment"
    if (channel === "database") return `storage:${node.label.toLowerCase()}`
    if (channel === "network") return "network"
    if (channel === "external") {
      return target.toLowerCase() === "unresolved"
        ? "other:external"
        : `process:${target.toLowerCase()}`
    }
    if (channel === "queue" || channel === "event_stream" || channel === "standard_stream") {
      return `stream:${channel}`
    }

    return `other:${channel}`
  }

  private static dataKind(channel: string, target: string): MapBoundaryPointKind {
    if (channel === "database" || channel === "filesystem") return "storage"
    if (channel === "environment") return "config"
    if (channel === "network") return "network"
    if (channel === "external") {
      return target.toLowerCase() === "unresolved" ? "other" : "process"
    }
    if (channel === "queue" || channel === "event_stream" || channel === "standard_stream") {
      return "stream"
    }

    return "other"
  }

  private static dataLabel(node: WorkbenchSystemNode, channel: string, target: string): string {
    if (channel === "filesystem") return "Filesystem"
    if (channel === "environment") return "Environment"
    if (channel === "network") return "Network"
    if (channel === "external") {
      return target.toLowerCase() === "unresolved" ? "Other I/O" : this.humanExternal(target)
    }
    if (channel === "queue") return "Queue"
    if (channel === "event_stream") return "Event stream"
    if (channel === "standard_stream") return "Standard streams"

    return HumanLabel.of(node.label)
  }

  private static portId(point: MapBoundaryPoint): string {
    return `boundary:port:${point.id}`
  }

  private static portLabel(point: MapBoundaryPoint): string {
    if (point.channel === "database") return "STORAGE"
    if (point.channel === "filesystem") return "FILE"
    if (point.channel === "environment") return "CONFIG"
    if (point.channel === "network") return "NETWORK"
    if (point.channel === "external") {
      return point.kind === "other" ? "OTHER" : point.label.toUpperCase()
    }
    if (point.kind === "platform") return "PLUGIN"
    if (point.kind === "actor") return "CLI"
    if (point.channel === "queue") return "QUEUE"
    if (point.channel === "event_stream") return "EVENT"
    if (point.channel === "standard_stream") return "STDIO"
    if (point.kind === "stream") return "STREAM"
    if (point.kind === "other") return "OTHER"

    return point.kind.toUpperCase()
  }

  private static interfacePoint(
    item: MapBoundaryInterface,
    points: MapBoundaryPoint[],
  ): MapBoundaryPoint | null {
    const label = item.label.toLowerCase()
    const kind = label.includes("opencode")
      ? "platform"
      : /session|v1|http/.test(label)
        ? "network"
        : label.includes("cli")
          ? "actor"
          : label.includes("plugin")
            ? "platform"
            : null
    if (kind === null) return null

    return points.find((point) => point.kind === kind) ?? null
  }

  private static humanExternal(value: string): string {
    const label = HumanLabel.of(value)
    if (label === "") return label

    return `${label.charAt(0).toUpperCase()}${label.slice(1)}`
  }

  private static interfaceLabel(value: string): string {
    return HumanLabel.of(value)
      .replace(/\s+interface$/i, "")
      .replace(/^Spec framework\s+/i, "")
      .replace(/^OpenCode\s+/i, "OpenCode ")
  }

  private static mergeEvidence(
    left: MapBoundaryEvidence[],
    right: MapBoundaryEvidence[],
  ): MapBoundaryEvidence[] {
    const values = new Map<string, MapBoundaryEvidence>()
    for (const item of [...left, ...right]) {
      values.set(`${item.file}\u0000${item.line}\u0000${item.kind}\u0000${item.reference}`, item)
    }

    return [...values.values()].sort(compareEvidence)
  }
}

function compareEvidence(left: MapBoundaryEvidence, right: MapBoundaryEvidence): number {
  return `${left.file}\u0000${left.line}\u0000${left.kind}\u0000${left.reference}`.localeCompare(
    `${right.file}\u0000${right.line}\u0000${right.kind}\u0000${right.reference}`,
  )
}
