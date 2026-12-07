import { join } from "node:path"
import { COMPREHENSION_PROMPTS, COMPREHENSION_QUESTIONS } from "../comprehension"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { ComponentDossiers } from "./component-dossiers"
import type {
  Flow,
  FlowSource,
  GraphData,
  GraphEdge,
  GraphNode,
  ImplementationData,
  ImplementationFile,
  ImplementationSymbol,
} from "./packet-data"
import type { BlindPacket, PacketView } from "./types"

export interface PresentedQuestion {
  id: string
  prompt: string
}

interface PacketLimits {
  census: number
  architecture: number
  relations: number
  findings: number
  unknowns: number
  coverage: number
  flows: number
  boundaries: number
  keyRelations: number
  view: number
  total: number
}

interface Finding {
  id: string
  ruleId: string
  family?: string
  title: string
  severity: string
  status: string
  affectedElements: string[]
  evidence: Array<{ kind: string; reference: string; file: string; line: number }>
  explanation: string
  recommendation?: string
}

interface ArchitectureData {
  coverage?: Record<string, unknown>
  summary?: Record<string, unknown>
  unknowns?: unknown[]
}

export interface PresentedPacketSection {
  id: string
  title: string
  text: string
  required: boolean
}

export interface PresentedPacket {
  version: 1
  sections: PresentedPacketSection[]
}

interface LoadedPacket {
  graph: GraphData
  findings: Finding[]
  flows: Flow[]
  architecture: ArchitectureData
  implementation: ImplementationData | null
  delta: unknown | null
  viewText: string | null
}

export class PacketPresenter {
  static async present(
    packet: BlindPacket,
    questions: PresentedQuestion[] = PacketPresenter.defaultQuestions(),
  ): Promise<Result<PacketView, string>> {
    const loaded = await this.load(packet)
    if (loaded[1] !== null || loaded[0] === null) return fail(loaded[1] ?? "packet is unavailable")
    const data = loaded[0]
    const output = this.output(
      packet,
      questions,
      data.graph,
      data.findings,
      data.flows,
      data.architecture,
      data.implementation,
      data.delta,
      data.viewText,
    )
    const attachments = ["map.png", "node.png", "review.png"].map((name) => ({
      path: join(packet.directory, "view", name),
      mime: "image/png",
      filename: name,
    }))

    return ok({ output, attachments })
  }

  static async presentInterview(
    packet: BlindPacket,
    questions: PresentedQuestion[],
  ): Promise<Result<PresentedPacket, string>> {
    const loaded = await this.load(packet)
    if (loaded[1] !== null || loaded[0] === null) return fail(loaded[1] ?? "packet is unavailable")
    const data = loaded[0]

    return ok({
      version: 1,
      sections: this.interviewSections(
        questions,
        data.graph,
        data.findings,
        data.flows,
        data.architecture,
        data.implementation,
        data.delta,
        data.viewText,
      ),
    })
  }

  private static async load(packet: BlindPacket): Promise<Result<LoadedPacket, string>> {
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

    return ok({
      graph: graphData,
      findings: findingData,
      flows: flowData,
      architecture: architectureData,
      implementation: implementationData,
      delta,
      viewText,
    })
  }

  private static defaultQuestions(): PresentedQuestion[] {
    return COMPREHENSION_QUESTIONS.map((question) => ({
      id: question,
      prompt: COMPREHENSION_PROMPTS[question],
    }))
  }

  private static limits(profile: "refinement" | "interview"): PacketLimits {
    if (profile === "interview") {
      return {
        census: 4000,
        architecture: 12000,
        relations: 6000,
        findings: 9000,
        unknowns: 24000,
        coverage: 5000,
        flows: 8000,
        boundaries: 9000,
        keyRelations: 6000,
        view: 1500,
        total: 40000,
      }
    }

    return {
      census: 0,
      architecture: 6000,
      relations: 4000,
      findings: 7000,
      unknowns: 3000,
      coverage: 3000,
      flows: 7000,
      boundaries: 0,
      keyRelations: 0,
      view: 3500,
      total: 40000,
    }
  }

  private static output(
    packet: BlindPacket,
    questions: PresentedQuestion[],
    graph: GraphData,
    findings: Finding[],
    flows: Flow[],
    architecture: ArchitectureData,
    implementation: ImplementationData | null,
    delta: unknown | null,
    viewText: string | null,
  ): string {
    const limits = this.limits("refinement")
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const notes = [
      "- The packet contains no source excerpts.",
      "- Use this output, the workbench text view, and the attached screenshots.",
    ]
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
        questions.map((question) => `- ${question.id}: ${question.prompt}`),
        2500,
      ),
      ...this.section(
        "Architecture",
        graph.nodes.map((node) => this.nodeLine(node, byId)),
        limits.architecture,
      ),
      ...this.section(
        "Relations",
        graph.edges.map(
          (edge) =>
            `- ${byId.get(edge.sourceId)?.label ?? edge.sourceId} -> ${byId.get(edge.targetId)?.label ?? edge.targetId}: ${edge.type} (${edge.confidence})`,
        ),
        limits.relations,
      ),
      ...this.section(
        "Findings",
        findings.map((finding) => this.findingLine(finding, false)),
        limits.findings,
      ),
      ...this.section(
        "Unknowns",
        this.unknownLines(graph.nodes, flows, architecture.unknowns ?? []),
        limits.unknowns,
      ),
      ...this.section("Coverage", this.coverageLines(architecture, false), limits.coverage),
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
        limits.flows,
      ),
      ...(viewText === null
        ? []
        : this.section("Workbench text view", [this.limit(viewText, 3000)], limits.view)),
      ...this.section("Notes", notes, 500),
    ]

    return this.limit(lines.join("\n"), limits.total)
  }

  private static interviewSections(
    questions: PresentedQuestion[],
    graph: GraphData,
    findings: Finding[],
    flows: Flow[],
    architecture: ArchitectureData,
    implementation: ImplementationData | null,
    delta: unknown | null,
    viewText: string | null,
  ): PresentedPacketSection[] {
    const limits = this.limits("interview")
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const sections: PresentedPacketSection[] = [
      {
        id: "questions",
        title: "Questions To Answer",
        text: questions.map((question) => `- ${question.id}: ${question.prompt}`).join("\n"),
        required: false,
      },
    ]
    if (delta !== null) {
      sections.push({
        id: "changes",
        title: "Changes Since Previous Iteration",
        text: this.sectionText("Changes Since Previous Iteration", this.deltaLines(delta), 2000),
        required: false,
      })
    }
    sections.push({
      id: "system",
      title: "System Purpose",
      text: this.sectionText(
        "System Purpose",
        this.systemPurposeLines(graph.nodes.find((node) => node.kind === "system")),
        4000,
      ),
      required: true,
    })
    sections.push(
      {
        id: "census",
        title: "Element Census",
        text: this.sectionText("Element Census", this.interviewCensusLines(graph), limits.census),
        required: true,
      },
      {
        id: "coverage",
        title: "Coverage",
        text: this.sectionText(
          "Coverage",
          this.coverageLines(architecture, false),
          limits.coverage,
        ),
        required: true,
      },
      {
        id: "flows",
        title: "Flows",
        text: this.sectionText(
          "Flows",
          this.interviewFlowSummaryLines(flows, graph, implementation),
          limits.flows,
        ),
        required: true,
      },
      {
        id: "findings",
        title: "Findings",
        text: this.sectionText(
          "Findings",
          findings.map((finding) => this.compactFindingLine(finding)),
          limits.findings,
        ),
        required: true,
      },
      {
        id: "unknowns",
        title: "Unknowns",
        text: this.sectionText(
          "Unknowns",
          this.unknownLines(graph.nodes, flows, architecture.unknowns ?? []),
          limits.unknowns,
        ),
        required: true,
      },
      {
        id: "key-relations",
        title: "Key Component Relations",
        text: this.sectionText(
          "Key Component Relations",
          this.keyComponentRelationLines(graph),
          limits.keyRelations,
        ),
        required: true,
      },
      {
        id: "boundaries",
        title: "Boundaries",
        text: this.sectionText("Boundaries", this.boundaryLines(graph, byId), limits.boundaries),
        required: true,
      },
      {
        id: "directory",
        title: "Component Directory",
        text: this.sectionText(
          "Component Directory",
          ComponentDossiers.indexLines(graph, implementation),
          8000,
        ),
        required: true,
      },
      {
        id: "relations",
        title: "Relations",
        text: this.sectionText("Relations", this.relationSampleLines(graph), limits.relations),
        required: true,
      },
    )
    sections.push(...ComponentDossiers.sections(graph, implementation, flows))
    if (viewText !== null) {
      sections.push({
        id: "workbench-view",
        title: "Workbench text view",
        text: this.limit(viewText, limits.view),
        required: true,
      })
    }
    sections.push({
      id: "notes",
      title: "Notes",
      text: [
        "- The packet contains no source excerpts.",
        "- Fetch every required section before answering.",
        "- Cite the section ids you used in each answer.",
      ].join("\n"),
      required: false,
    })

    return sections
  }

  private static sectionText(title: string, lines: string[], maximum: number): string {
    const content = lines.length === 0 ? ["- none"] : lines
    const body = content.join("\n")
    const available = Math.max(0, maximum - title.length - 4)

    return body.length <= available ? body : this.limit(body, available)
  }

  private static section(title: string, lines: string[], maximum: number): string[] {
    const content = lines.length === 0 ? ["- none"] : lines
    const body = content.join("\n")
    const available = Math.max(0, maximum - title.length - 4)
    if (body.length <= available) return [`## ${title}`, "", ...content, ""]
    const truncated = this.limit(body, available).split("\n")

    return [`## ${title}`, "", ...truncated, ""]
  }

  private static systemPurposeLines(node: GraphNode | undefined): string[] {
    if (node === undefined) return ["- none"]
    return [
      `- label: ${node.label}`,
      `- confidence: ${node.confidence}`,
      "",
      node.summary === null || node.summary.trim() === "" ? "No summary." : node.summary.trim(),
    ]
  }

  private static nodeLine(node: GraphNode, byId: Map<string, GraphNode>): string {
    const parent =
      node.parent_id === null ? "" : ` parent=${byId.get(node.parent_id)?.label ?? node.parent_id}`
    const summary = node.summary === null ? "" : ` — ${node.summary}`
    return `- [${node.kind}] ${node.label} (${node.confidence})${parent}${summary}`
  }

  private static censusLines(nodes: GraphNode[]): string[] {
    const counts = new Map<string, number>()
    for (const node of nodes) counts.set(node.kind, (counts.get(node.kind) ?? 0) + 1)
    if (counts.size === 0) return ["- none"]

    return [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([kind, count]) => `- ${kind}: ${count}`)
  }

  private static interviewCensusLines(graph: GraphData): string[] {
    const lines = [`- nodes: ${graph.nodes.length}`, ...this.censusLines(graph.nodes)]
    lines.push(`- edges: ${graph.edges.length}`)
    const edgeCounts = new Map<string, number>()
    for (const edge of graph.edges) edgeCounts.set(edge.type, (edgeCounts.get(edge.type) ?? 0) + 1)
    for (const [type, count] of [...edgeCounts.entries()].sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      lines.push(`- edge.${type}: ${count}`)
    }

    const labels = new Map(graph.nodes.map((node) => [node.id, node.label]))
    const componentsBySubsystem = new Map<string, number>()
    for (const node of graph.nodes) {
      if (node.kind !== "component" || node.parent_id === null) continue
      componentsBySubsystem.set(
        node.parent_id,
        (componentsBySubsystem.get(node.parent_id) ?? 0) + 1,
      )
    }
    const subsystemRows = [...componentsBySubsystem.entries()]
      .map(([id, count]) => [labels.get(id) ?? id, count] as const)
      .sort(([leftLabel, leftCount], [rightLabel, rightCount]) => {
        if (leftCount !== rightCount) return rightCount - leftCount
        return leftLabel.localeCompare(rightLabel)
      })
    for (const [label, count] of subsystemRows) lines.push(`- components.${label}: ${count}`)

    return lines
  }

  private static boundaryLines(graph: GraphData, byId: Map<string, GraphNode>): string[] {
    const boundaries = graph.nodes.filter(
      (node) => node.kind === "data_store" || node.kind === "external_system",
    )
    if (boundaries.length === 0) return ["- none"]
    const associations = this.boundaryAssociations(graph, byId)

    return boundaries.map((node) => {
      const linked = associations.get(node.id)
      const text =
        linked === undefined || linked.size === 0
          ? "none"
          : [...linked.values()]
              .sort(
                (left, right) =>
                  left.label.localeCompare(right.label) || left.id.localeCompare(right.id),
              )
              .map((item) => `${item.label} (${item.types.join(", ")})`)
              .join(", ")
      return `${this.nodeLine(node, byId)} reached by: ${text}`
    })
  }

  private static boundaryAssociations(
    graph: GraphData,
    byId: Map<string, GraphNode>,
  ): Map<string, Map<string, { id: string; label: string; types: string[] }>> {
    const values = new Map<string, Map<string, { id: string; label: string; types: Set<string> }>>()
    for (const edge of graph.edges) {
      if (edge.type !== "reads" && edge.type !== "writes" && edge.type !== "uses_external") continue
      const source = byId.get(edge.sourceId)
      const target = byId.get(edge.targetId)
      if (source?.kind !== "component") continue
      if (target?.kind !== "data_store" && target?.kind !== "external_system") continue
      const linked = values.get(target.id) ?? new Map()
      const item = linked.get(source.id) ?? {
        id: source.id,
        label: source.label,
        types: new Set<string>(),
      }
      item.types.add(edge.type)
      linked.set(source.id, item)
      values.set(target.id, linked)
    }

    return new Map(
      [...values.entries()].map(([targetId, linked]) => [
        targetId,
        new Map(
          [...linked.entries()].map(([sourceId, item]) => [
            sourceId,
            { id: item.id, label: item.label, types: [...item.types].sort() },
          ]),
        ),
      ]),
    )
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
    const lines = flows.flatMap((flow) => {
      const sequence = this.capabilitySequence(flow, graph, implementation)
      if (sequence.length === 0) return []
      const sources = flow.sources.map((source) => source.channel)
      const sinks = flow.sinks.map((sink) => sink.channel)
      const boundaries =
        sources.length === 0 && sinks.length === 0
          ? ""
          : ` [reads: ${[...new Set(sources)].sort().join(", ") || "none"}; writes: ${[...new Set(sinks)].sort().join(", ") || "none"}]`
      return [`- ${flow.id}: ${sequence.join(" -> ")}${boundaries}`]
    })

    return lines.length === 0 ? ["- none"] : lines.slice(0, 40)
  }

  private static capabilitySequence(
    flow: Flow,
    graph: GraphData,
    implementation: ImplementationData | null,
  ): string[] {
    if (implementation === null) return []
    const componentByImplementation = new Map(
      implementation.mappings.map((mapping) => [mapping.implementation_id, mapping.conceptual_id]),
    )
    const labelById = new Map(graph.nodes.map((node) => [node.id, node.label]))
    const sequence: string[] = []
    for (const step of flow.steps) {
      const componentId = componentByImplementation.get(step.nodeId)
      if (componentId === undefined) continue
      const label = labelById.get(componentId)
      if (label === undefined) continue
      if (sequence.at(-1) === label) continue
      sequence.push(label)
    }

    return sequence
  }

  private static interviewFlowSummaryLines(
    flows: Flow[],
    graph: GraphData,
    implementation: ImplementationData | null,
  ): string[] {
    const groups = this.flowGroups(flows)
    const populated = groups.filter((group) => group.flows.length > 0)
    const lines = [
      `- total: ${flows.length}`,
      ...groups.map((group) => `- ${group.label}: ${group.flows.length}`),
      "",
      "### Representative Flows",
      "",
      ...populated.flatMap((group) => this.representativeFlowLines(group, graph, implementation)),
    ]

    return lines.length === 0 ? ["- none"] : lines
  }

  private static flowGroups(flows: Flow[]): Array<{ label: string; flows: Flow[] }> {
    const order = ["CLI", "HTTP", "Library API", "Application", "Event handler", "Other"]
    return order.map((label) => ({
      label,
      flows: flows
        .filter((flow) => this.flowGroup(flow) === label)
        .sort((left, right) => left.id.localeCompare(right.id)),
    }))
  }

  private static flowGroup(flow: Flow): string {
    const entry = flow.entryPointId.replace(/^ENTRY-/, "")
    if (entry.startsWith("cli-")) return "CLI"
    if (entry.startsWith("http-")) return "HTTP"
    if (entry.startsWith("library_api-")) return "Library API"
    if (entry.startsWith("application_main-")) return "Application"
    if (entry.startsWith("event_handler-")) return "Event handler"
    return "Other"
  }

  private static representativeFlowLines(
    group: { label: string; flows: Flow[] },
    graph: GraphData,
    implementation: ImplementationData | null,
  ): string[] {
    const flow = group.flows[0]
    if (flow === undefined) return []
    const sequence = this.capabilitySequence(flow, graph, implementation)
    const steps = flow.steps
      .slice(0, 5)
      .map(
        (step, index) =>
          `  ${index + 1}. [${step.kind}] ${step.filePath}:${step.line} node=${step.nodeId}`,
      )
    if (flow.steps.length > steps.length) {
      steps.push(`  ... ${flow.steps.length - steps.length} more steps`)
    }
    return [
      `#### ${group.label}: ${flow.id}`,
      "",
      `- entry: ${flow.entryPointId}`,
      `- capability sequence: ${sequence.join(" -> ") || "none"}`,
      `- reads: ${this.channelList(flow.sources)}`,
      `- writes: ${this.channelList(flow.sinks)}`,
      "- first steps:",
      ...steps,
      "",
    ]
  }

  private static channelList(sources: FlowSource[]): string {
    if (sources.length === 0) return "none"
    return [...new Set(sources.map((source) => source.channel))].sort().join(", ")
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
    const groups = new Map<string, { source: string; detail: string; names: Set<string> }>()
    const entries = new Set<string>()
    const add = (source: string, name: string, detail: string): void => {
      const entry = `${source}\u0000${name}\u0000${detail}`
      if (entries.has(entry)) return
      entries.add(entry)
      const key = `${source}\u0000${detail}`
      const group = groups.get(key) ?? { source, detail, names: new Set<string>() }
      if (name !== "") group.names.add(name)
      groups.set(key, group)
    }
    for (const node of nodes) {
      for (const unknown of node.unknowns ?? []) add("node", node.label, unknown)
    }
    for (const flow of flows) {
      for (const unknown of flow.unknowns) add("flow", flow.id, unknown)
    }
    for (const item of unknowns) {
      if (!this.isRecord(item)) continue
      const reason = item["reason"]
      if (typeof reason !== "string") continue
      const source = typeof item["source"] === "string" ? item["source"] : "unknown"
      const separator = reason.indexOf(": ")
      const name = separator === -1 ? "" : reason.slice(0, separator)
      const detail = separator === -1 ? reason : reason.slice(separator + 2)
      add(source, name, detail)
    }
    if (groups.size === 0) return ["- none"]

    const lines = [`- total: ${entries.size}`]
    for (const group of [...groups.values()].sort((left, right) =>
      `${left.source}:${left.detail}`.localeCompare(`${right.source}:${right.detail}`),
    )) {
      const names = [...group.names].sort((left, right) => left.localeCompare(right))
      lines.push(
        names.length === 0
          ? `- ${group.source}: ${group.detail}`
          : `- ${group.source} (${names.length}): ${names.join(", ")} — ${group.detail}`,
      )
    }
    return lines
  }

  private static implementation(value: unknown | null): ImplementationData | null {
    if (value === null) return { mappings: [], files: [], symbols: [] }
    const data = this.isRecord(value) && this.isRecord(value["data"]) ? value["data"] : value
    if (!this.isRecord(data) || !Array.isArray(data["mappings"])) return null
    const mappings = data["mappings"].flatMap((item) => {
      if (!this.isRecord(item)) return []
      const conceptual = item["conceptual_id"]
      const implementation = item["implementation_id"]
      if (typeof conceptual !== "string" || typeof implementation !== "string") return []
      return [{ conceptual_id: conceptual, implementation_id: implementation }]
    })
    const files: ImplementationFile[] = Array.isArray(data["files"])
      ? data["files"].flatMap((item) => {
          if (!this.isRecord(item)) return []
          const id = item["id"]
          const path = item["path"] ?? item["file_path"] ?? item["label"]
          if (typeof id !== "string" || typeof path !== "string") return []
          return [{ id, path }]
        })
      : []
    const symbols: ImplementationSymbol[] = Array.isArray(data["symbols"])
      ? data["symbols"].flatMap((item) => {
          if (!this.isRecord(item)) return []
          const id = item["id"]
          const label = item["label"]
          const filePath = item["file_path"]
          const startLine = item["start_line"]
          if (
            typeof id !== "string" ||
            typeof label !== "string" ||
            typeof filePath !== "string" ||
            typeof startLine !== "number"
          ) {
            return []
          }
          return [{ id, label, file_path: filePath, start_line: startLine }]
        })
      : []

    return { mappings, files, symbols }
  }

  private static findingLine(finding: Finding, detailed: boolean): string {
    const affected =
      finding.affectedElements.length === 0 ? "none" : finding.affectedElements.join(", ")
    const evidence =
      finding.evidence.length === 0
        ? "none"
        : finding.evidence
            .map((item) => `${item.file}:${item.line} (${item.kind}:${item.reference})`)
            .join(", ")
    if (!detailed) {
      return `- ${finding.id} [${finding.ruleId}] [${finding.severity}/${finding.status}] ${finding.title}: ${finding.explanation} affected=${affected} evidence=${evidence}`
    }
    const visibleAffected = finding.affectedElements.slice(0, 20)
    const affectedMore =
      finding.affectedElements.length > visibleAffected.length
        ? ` and ${finding.affectedElements.length - visibleAffected.length} more`
        : ""
    const visibleEvidence = finding.evidence.slice(0, 5)
    const evidenceMore =
      finding.evidence.length > visibleEvidence.length
        ? ` and ${finding.evidence.length - visibleEvidence.length} more`
        : ""
    const evidenceText =
      visibleEvidence.length === 0
        ? "none"
        : `${visibleEvidence.map((item) => `${item.file}:${item.line} (${item.kind}:${item.reference})`).join(", ")}${evidenceMore}`
    return `- ${finding.id} [${finding.ruleId}] family=${finding.family ?? "unknown"} [${finding.severity}/${finding.status}] ${finding.title}: ${finding.explanation} affected=${visibleAffected.join(", ") || "none"}${affectedMore} evidence=${evidenceText} recommendation=${finding.recommendation ?? "none"}`
  }

  private static compactFindingLine(finding: Finding): string {
    const affected = this.compactList(finding.affectedElements, 5)
    const evidence = this.compactList(
      finding.evidence.map((item) => `${item.file}:${item.line} (${item.kind}:${item.reference})`),
      3,
    )

    return `- ${finding.id} [${finding.ruleId}] family=${finding.family ?? "unknown"} title=${finding.title} [${finding.severity}/${finding.status}] affected=${affected} evidence=${evidence} recommendation=${finding.recommendation ?? "none"} explanation=${this.singleLine(finding.explanation)}`
  }

  private static keyComponentRelationLines(graph: GraphData): string[] {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const priority = [
      "calls",
      "reads",
      "writes",
      "uses_external",
      "implements",
      "exposes",
      "imports",
      "references",
      "contains",
    ]
    const rank = (type: string): number => {
      const index = priority.indexOf(type)
      return index === -1 ? priority.length : index
    }
    const lines = graph.nodes
      .filter((node) => node.kind === "component")
      .sort((left, right) => left.label.localeCompare(right.label))
      .flatMap((component) => {
        const edges = graph.edges
          .filter((edge) => edge.sourceId === component.id || edge.targetId === component.id)
          .sort((left, right) => rank(left.type) - rank(right.type))
          .slice(0, 2)
        if (edges.length === 0) return [`- ${component.label}: no direct relations`]

        return edges.map((edge) => {
          const outgoing = edge.sourceId === component.id
          const otherId = outgoing ? edge.targetId : edge.sourceId
          const other = byId.get(otherId)?.label ?? otherId
          return `- ${component.label} ${outgoing ? "->" : "<-"} ${other}: ${edge.type}`
        })
      })

    return lines.length === 0 ? ["- none"] : lines
  }

  private static relationSampleLines(graph: GraphData): string[] {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const lines = [`- total: ${graph.edges.length}`]
    for (const edge of graph.edges.slice(0, 120)) {
      lines.push(
        `- ${byId.get(edge.sourceId)?.label ?? edge.sourceId} -> ${byId.get(edge.targetId)?.label ?? edge.targetId}: ${edge.type} (${edge.confidence})`,
      )
    }
    if (graph.edges.length > 120) lines.push(`- more: ${graph.edges.length - 120}`)

    return lines
  }

  private static compactList(values: string[], maximum: number): string {
    if (values.length === 0) return "none"
    const visible = values.slice(0, maximum)
    const more = values.length > visible.length ? ` (+${values.length - visible.length} more)` : ""
    return `${visible.join(", ")}${more}`
  }

  private static shortText(value: string | null, maximum: number): string {
    if (value === null) return ""
    const text = this.singleLine(value)
    if (text.length <= maximum) return text
    return `${text.slice(0, maximum)}...`
  }

  private static singleLine(value: string): string {
    return value.replaceAll(/\s+/g, " ").trim()
  }

  private static coverageLines(architecture: ArchitectureData, detailed: boolean): string[] {
    const coverage = architecture.coverage ?? {}
    const lines: string[] = []
    for (const [name, value] of Object.entries(coverage).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (Array.isArray(value)) {
        if (detailed) {
          const identifiers = value
            .filter((item): item is string => typeof item === "string")
            .slice(0, name === "unassigned" ? value.length : 0)
          const suffix = identifiers.length === 0 ? "" : ` (${identifiers.join(", ")})`
          lines.push(`- coverage.${name}: ${value.length}${suffix}`)
          continue
        }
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
