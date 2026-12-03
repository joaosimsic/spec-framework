import { join } from "node:path"
import { COMPREHENSION_PROMPTS, COMPREHENSION_QUESTIONS } from "./comprehension"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { BlindPacket, PacketView } from "./types"

interface GraphNode {
  id: string
  label: string
  kind: string
  parent_id: string | null
  summary: string | null
  confidence: string
  unknowns?: string[]
}

interface GraphEdge {
  sourceId: string
  targetId: string
  type: string
  label: string
  confidence: string
}

interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

interface Finding {
  id: string
  ruleId: string
  title: string
  severity: string
  status: string
  affectedElements: string[]
  evidence: Array<{ kind: string; reference: string; file: string; line: number }>
  explanation: string
}

interface FlowStep {
  nodeId: string
  filePath: string
  line: number
  kind: string
}

interface FlowSource {
  nodeId: string
  channel: string
  source: string
  line: number
}

interface Flow {
  id: string
  entryPointId: string
  steps: FlowStep[]
  sources: FlowSource[]
  sinks: FlowSource[]
  unknowns: string[]
}

interface ArchitectureData {
  coverage?: Record<string, unknown>
  summary?: Record<string, unknown>
  unknowns?: unknown[]
}

interface ImplementationData {
  mappings: Array<{ conceptual_id: string; implementation_id: string }>
}

export class PacketPresenter {
  static async present(packet: BlindPacket): Promise<Result<PacketView, string>> {
    const graph = await this.readEnvelope(join(packet.directory, "graph-depth-4.json"))
    if (graph[1] !== null || graph[0] === null) return fail(graph[1] ?? "graph is unavailable")
    const findings = await this.readEnvelope(join(packet.directory, "findings.json"))
    if (findings[1] !== null || findings[0] === null) {
      return fail(findings[1] ?? "findings are unavailable")
    }
    const flows = await this.readEnvelope(join(packet.directory, "flows.json"))
    if (flows[1] !== null || flows[0] === null) {
      return fail(flows[1] ?? "flows are unavailable")
    }
    const delta = await this.readOptional(join(packet.directory, "delta.json"))
    const viewText = await this.readText(join(packet.directory, "view", "map-text.txt"))
    const architecture = await this.readEnvelope(join(packet.directory, "architecture.json"))
    if (architecture[1] !== null || architecture[0] === null) {
      return fail(architecture[1] ?? "architecture is unavailable")
    }
    const implementation = await this.readOptional(join(packet.directory, "implementation.json"))
    const graphData = this.graph(graph[0])
    if (graphData === null) return fail("graph shape is invalid")
    const findingData = this.findings(findings[0])
    const flowData = this.flows(flows[0])
    const architectureData = this.architecture(architecture[0])
    const implementationData = this.implementation(implementation)
    if (
      findingData === null ||
      flowData === null ||
      architectureData === null ||
      implementationData === null
    ) {
      return fail("packet shape is invalid")
    }
    const output = this.output(
      packet,
      graphData,
      findingData,
      flowData,
      architectureData,
      implementationData,
      delta,
      viewText,
    )
    const attachments = ["map.png", "node.png", "review.png"].map((name) => ({
      path: join(packet.directory, "view", name),
      mime: "image/png",
      filename: name,
    }))

    return ok({ output, attachments })
  }

  private static output(
    packet: BlindPacket,
    graph: GraphData,
    findings: Finding[],
    flows: Flow[],
    architecture: ArchitectureData,
    implementation: ImplementationData | null,
    delta: unknown | null,
    viewText: string | null,
  ): string {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const lines = [
      "# Generated architecture packet",
      "",
      `Subject: ${packet.subjectName} @ ${packet.subjectCommit}`,
      `Tool: ${packet.toolCommit}`,
      `Spec hash: ${packet.specHash}`,
      "",
      ...(delta === null
        ? []
        : this.section("Changes Since Previous Iteration", this.deltaLines(delta), 2000)),
      ...this.section(
        "Questions To Answer",
        COMPREHENSION_QUESTIONS.map(
          (question) => `- ${question}: ${COMPREHENSION_PROMPTS[question]}`,
        ),
        2500,
      ),
      ...this.section(
        "Architecture",
        graph.nodes.map((node) => this.nodeLine(node, byId)),
        6000,
      ),
      ...this.section(
        "Relations",
        graph.edges.map(
          (edge) =>
            `- ${byId.get(edge.sourceId)?.label ?? edge.sourceId} -> ${byId.get(edge.targetId)?.label ?? edge.targetId}: ${edge.type} (${edge.confidence})`,
        ),
        4000,
      ),
      ...this.section(
        "Findings",
        findings.map((finding) => this.findingLine(finding)),
        7000,
      ),
      ...this.section(
        "Unknowns",
        this.unknownLines(graph.nodes, flows, architecture.unknowns ?? []),
        3000,
      ),
      ...this.section("Coverage", this.coverageLines(architecture), 3000),
      ...this.section(
        "Flows",
        [
          "### Capability Sequences",
          "",
          ...this.capabilityFlowLines(flows, graph, implementation),
          "",
          "### Symbol Detail",
          "",
          ...this.flowLines(flows),
        ],
        7000,
      ),
      ...(viewText === null
        ? []
        : this.section("Workbench text view", [this.limit(viewText, 3000)], 3500)),
      ...this.section(
        "Notes",
        [
          "- The packet contains no source excerpts.",
          "- Use this output, the workbench text view, and the attached screenshots.",
        ],
        500,
      ),
    ]

    return this.limit(lines.join("\n"), 40000)
  }

  private static section(title: string, lines: string[], maximum: number): string[] {
    const content = lines.length === 0 ? ["- none"] : lines
    const body = content.join("\n")
    const available = Math.max(0, maximum - title.length - 4)
    if (body.length <= available) return [`## ${title}`, "", ...content, ""]
    const truncated = this.limit(body, available).split("\n")

    return [`## ${title}`, "", ...truncated, ""]
  }

  private static nodeLine(node: GraphNode, byId: Map<string, GraphNode>): string {
    const parent =
      node.parent_id === null ? "" : ` parent=${byId.get(node.parent_id)?.label ?? node.parent_id}`
    const summary = node.summary === null ? "" : ` — ${node.summary}`
    return `- [${node.kind}] ${node.label} (${node.confidence})${parent}${summary}`
  }

  private static deltaLines(delta: unknown): string[] {
    if (!this.isRecord(delta)) return ["- none"]
    const sections = [
      "components",
      "relations",
      "boundaries",
      "flows",
      "findings",
      "unknowns",
      "coverage",
      "nodes",
      "edges",
    ] as const
    const lines: string[] = []
    for (const section of sections) {
      const value = delta[section]
      if (!this.isRecord(value)) continue
      for (const kind of ["added", "removed", "changed"] as const) {
        const values = value[kind]
        if (!Array.isArray(values) || values.length === 0) continue
        const visible = values
          .filter((item): item is string => typeof item === "string")
          .slice(0, 12)
        const more =
          values.length > visible.length ? ` and ${values.length - visible.length} more` : ""
        lines.push(`- ${section}.${kind}: ${visible.join(", ")}${more}`)
      }
    }
    const changedSections = delta["changed_sections"]
    if (Array.isArray(changedSections) && changedSections.length > 0) {
      lines.unshift(
        `- sections: ${changedSections.filter((item): item is string => typeof item === "string").join(", ")}`,
      )
    }

    return lines.length === 0 ? ["- none"] : lines
  }

  private static capabilityFlowLines(
    flows: Flow[],
    graph: GraphData,
    implementation: ImplementationData | null,
  ): string[] {
    if (implementation === null) return ["- mappings are unavailable"]
    const componentByImplementation = new Map(
      implementation.mappings.map((mapping) => [mapping.implementation_id, mapping.conceptual_id]),
    )
    const labelById = new Map(graph.nodes.map((node) => [node.id, node.label]))
    const lines: string[] = []
    for (const flow of flows) {
      const sequence: string[] = []
      for (const step of flow.steps) {
        const componentId = componentByImplementation.get(step.nodeId)
        if (componentId === undefined) continue
        const label = labelById.get(componentId)
        if (label === undefined) continue
        if (sequence.at(-1) === label) continue
        sequence.push(label)
      }
      if (sequence.length === 0) continue
      const sources = flow.sources.map((source) => source.channel)
      const sinks = flow.sinks.map((sink) => sink.channel)
      const boundaries =
        sources.length === 0 && sinks.length === 0
          ? ""
          : ` [reads: ${[...new Set(sources)].sort().join(", ") || "none"}; writes: ${[...new Set(sinks)].sort().join(", ") || "none"}]`
      lines.push(`- ${flow.id}: ${sequence.join(" -> ")}${boundaries}`)
    }

    return lines.length === 0 ? ["- none"] : lines.slice(0, 40)
  }

  private static flowLines(flows: Flow[]): string[] {
    if (flows.length === 0) return ["- none"]
    return flows.slice(0, 40).map((flow) => {
      const sources = flow.sources.map((source) => `${source.channel}:${source.source}`)
      const sinks = flow.sinks.map((sink) => `${sink.channel}:${sink.source}`)
      const unknowns = flow.unknowns.length === 0 ? "none" : flow.unknowns.join("; ")
      return `- ${flow.id} entry=${flow.entryPointId} steps=${flow.steps.length} sources=${sources.join(", ") || "none"} sinks=${sinks.join(", ") || "none"} unknowns=${unknowns}`
    })
  }

  private static unknownLines(nodes: GraphNode[], flows: Flow[], unknowns: unknown[]): string[] {
    const values = new Set<string>()
    for (const node of nodes) {
      for (const unknown of node.unknowns ?? []) values.add(`${node.label}: ${unknown}`)
    }
    for (const flow of flows) {
      for (const unknown of flow.unknowns) values.add(`${flow.id}: ${unknown}`)
    }
    for (const item of unknowns) {
      if (!this.isRecord(item)) continue
      const reason = item["reason"]
      if (typeof reason !== "string") continue
      const source = typeof item["source"] === "string" ? item["source"] : "unknown"
      values.add(`${source}: ${reason}`)
    }
    if (values.size === 0) return ["- none"]

    return [...values]
      .sort((left, right) => left.localeCompare(right))
      .slice(0, 80)
      .map((value) => `- ${value}`)
  }

  private static implementation(value: unknown | null): ImplementationData | null {
    if (value === null) return { mappings: [] }
    const data = this.isRecord(value) && this.isRecord(value["data"]) ? value["data"] : value
    if (!this.isRecord(data) || !Array.isArray(data["mappings"])) return null
    const mappings = data["mappings"].flatMap((item) => {
      if (!this.isRecord(item)) return []
      const conceptual = item["conceptual_id"]
      const implementation = item["implementation_id"]
      if (typeof conceptual !== "string" || typeof implementation !== "string") return []
      return [{ conceptual_id: conceptual, implementation_id: implementation }]
    })

    return { mappings }
  }

  private static findingLine(finding: Finding): string {
    const affected =
      finding.affectedElements.length === 0 ? "none" : finding.affectedElements.join(", ")
    const evidence =
      finding.evidence.length === 0
        ? "none"
        : finding.evidence
            .map((item) => `${item.file}:${item.line} (${item.kind}:${item.reference})`)
            .join(", ")
    return `- ${finding.id} [${finding.ruleId}] [${finding.severity}/${finding.status}] ${finding.title}: ${finding.explanation} affected=${affected} evidence=${evidence}`
  }

  private static coverageLines(architecture: ArchitectureData): string[] {
    const coverage = architecture.coverage ?? {}
    const lines: string[] = []
    for (const [name, value] of Object.entries(coverage).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (Array.isArray(value)) {
        const identifiers = value
          .filter((item): item is string => typeof item === "string")
          .slice(0, 8)
        const more =
          value.length > identifiers.length ? ` and ${value.length - identifiers.length} more` : ""
        lines.push(
          `- coverage.${name}: ${value.length} ids${identifiers.length === 0 ? "" : ` (${identifiers.join(", ")}${more})`}`,
        )
        continue
      }
      if (typeof value === "number" || typeof value === "string")
        lines.push(`- coverage.${name}: ${value}`)
    }
    const summary = architecture.summary ?? {}
    for (const [name, value] of Object.entries(summary).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (typeof value === "number" || typeof value === "string")
        lines.push(`- summary.${name}: ${value}`)
    }

    return lines.length === 0 ? ["- none"] : lines
  }

  private static limit(value: string, maximum: number): string {
    return value.length <= maximum ? value : `${value.slice(0, maximum)}\n\n[packet truncated]`
  }

  private static async readText(path: string): Promise<string | null> {
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return null
    const trimmed = text.trim()

    return trimmed === "" ? null : trimmed
  }

  private static async readOptional(path: string): Promise<unknown | null> {
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return null
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return null

    return parsed
  }

  private static async readEnvelope(path: string): Promise<Result<unknown, string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? `cannot read ${path}`)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return fail(parseError ?? `invalid ${path}`)
    if (!this.isRecord(parsed)) return fail(`invalid ${path}`)
    return ok(parsed["data"] ?? parsed)
  }

  private static graph(value: unknown): GraphData | null {
    if (!this.isRecord(value)) return null
    const nodes = Array.isArray(value["nodes"]) ? value["nodes"] : []
    const edges = Array.isArray(value["edges"]) ? value["edges"] : []
    return {
      nodes: nodes.filter((node) => this.isNode(node)),
      edges: edges.filter((edge) => this.isEdge(edge)),
    }
  }

  private static findings(value: unknown): Finding[] | null {
    if (!Array.isArray(value)) return null
    return value.filter((finding) => this.isFinding(finding))
  }

  private static flows(value: unknown): Flow[] | null {
    if (!Array.isArray(value)) return null

    return value.filter((flow) => this.isFlow(flow))
  }

  private static architecture(value: unknown): ArchitectureData | null {
    if (!this.isRecord(value)) return null
    return {
      coverage: this.isRecord(value["coverage"]) ? value["coverage"] : undefined,
      summary: this.isRecord(value["summary"]) ? value["summary"] : undefined,
      unknowns: Array.isArray(value["unknowns"]) ? value["unknowns"] : undefined,
    }
  }

  private static isNode(value: unknown): value is GraphNode {
    return (
      this.isRecord(value) &&
      typeof value["id"] === "string" &&
      typeof value["label"] === "string" &&
      typeof value["kind"] === "string" &&
      typeof value["confidence"] === "string" &&
      (value["parent_id"] === null || typeof value["parent_id"] === "string") &&
      (value["summary"] === null || typeof value["summary"] === "string")
    )
  }

  private static isEdge(value: unknown): value is GraphEdge {
    return (
      this.isRecord(value) &&
      typeof value["sourceId"] === "string" &&
      typeof value["targetId"] === "string" &&
      typeof value["type"] === "string" &&
      typeof value["label"] === "string" &&
      typeof value["confidence"] === "string"
    )
  }

  private static isFinding(value: unknown): value is Finding {
    return (
      this.isRecord(value) &&
      typeof value["id"] === "string" &&
      typeof value["ruleId"] === "string" &&
      typeof value["title"] === "string" &&
      typeof value["severity"] === "string" &&
      typeof value["status"] === "string" &&
      typeof value["explanation"] === "string" &&
      Array.isArray(value["affectedElements"]) &&
      Array.isArray(value["evidence"])
    )
  }

  private static isFlow(value: unknown): value is Flow {
    return (
      this.isRecord(value) &&
      typeof value["id"] === "string" &&
      typeof value["entryPointId"] === "string" &&
      Array.isArray(value["steps"]) &&
      Array.isArray(value["sources"]) &&
      Array.isArray(value["sinks"]) &&
      Array.isArray(value["unknowns"])
    )
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
