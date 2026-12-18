import { join } from "node:path"
import { BehaviorOutline, COMPREHENSION_PROMPTS, COMPREHENSION_QUESTIONS } from "../comprehension"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import {
  EvidenceLabels,
  EvidenceLabelSummaryFactory,
  type GeneratedEvidenceLabelSummary,
} from "../evidence"
import {
  GENERATED_CONCEPTUAL_ELEMENT_TYPES,
  GENERATED_RELATIONSHIP_TYPES,
  type GeneratedBehaviorContract,
} from "../spec/types"
import type { RuntimeEvidence } from "../runtime/types"
import type { GeneratedBoundaries } from "../spec/boundaries"
import type { GeneratedLineage } from "../spec/lineage"
import { ComponentDossiers } from "./component-dossiers"
import { PacketReviewEvidence } from "./packet-review-evidence"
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
import type {
  BlindPacket,
  PacketAttachment,
  PresentedPacket,
  PresentedPacketSection,
  PresentedRefinementPacket,
} from "./types"

export interface PresentedQuestion {
  id: string
  prompt: string
}

interface Finding {
  id: string
  rule_id: string
  category: string
  family: string
  title: string
  severity: string
  status?: string
  confidence: string
  affected_ids: string[]
  evidence: Array<{
    ref: string | null
    anchor: { file: string; line: number } | null
    note: string
  }>
  explanation: string
  recommendation: string
  unknowns: string[]
}

interface BehaviorCensusCounts {
  branches: number
  loops: number
  parameters: number
  returns: number
  throws: number
  sideEffects: number
  dataAccesses: number
  externalBoundaries: number
}

interface ArchitectureData {
  coverage?: Record<string, unknown>
  summary?: Record<string, unknown>
  unknowns?: unknown[]
}

interface TypeDefinition {
  id: string
  kind: string
  title: string
  owner: string | null
  surface: string[]
}

interface LoadedPacket {
  graph: GraphData
  behaviors: GeneratedBehaviorContract[]
  types: TypeDefinition[]
  findings: Finding[]
  flows: Flow[]
  architecture: ArchitectureData
  implementation: ImplementationData | null
  runtime: RuntimeEvidence | null
  boundaries: GeneratedBoundaries | null
  lineage: GeneratedLineage | null
  evidenceSummary: GeneratedEvidenceLabelSummary | null
  delta: unknown | null
  viewText: string | null
}

export class PacketPresenter {
  static async present(
    packet: BlindPacket,
    questions: PresentedQuestion[] = PacketPresenter.defaultQuestions(),
  ): Promise<Result<PresentedRefinementPacket, string>> {
    const loaded = await this.load(packet)
    if (loaded[1] !== null || loaded[0] === null) return fail(loaded[1] ?? "packet is unavailable")
    const data = loaded[0]
    const sections = this.refinementSections(
      packet,
      questions,
      data.graph,
      data.findings,
      data.flows,
      data.architecture,
      data.implementation,
      data.boundaries,
      data.lineage,
      data.evidenceSummary,
      data.delta,
      data.viewText,
    )
    const attachments: PacketAttachment[] = ["map.png", "node.png", "review.png"].map((name) => ({
      path: join(packet.directory, "view", name),
      mime: "image/png",
      filename: name,
    }))

    return ok({ version: 1, sections, attachments })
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
        data.behaviors,
        data.types,
        data.flows,
        data.architecture,
        data.implementation,
        data.runtime,
        data.boundaries,
        data.lineage,
        data.evidenceSummary,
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
    const behaviors = await this.readOptional(join(packet.directory, "behaviors.json"))
    const types = await this.readOptional(join(packet.directory, "types.json"))
    const runtime = await this.readOptional(join(packet.directory, "runtime.json"))
    const boundaries = await this.readOptional(join(packet.directory, "boundaries.json"))
    const lineage = await this.readOptional(join(packet.directory, "lineage.json"))
    const evidenceLabels = await this.readOptional(join(packet.directory, "evidence-labels.json"))
    const evidenceSummary = this.evidenceSummary(evidenceLabels)
    if (evidenceSummary[1] !== null) return fail(evidenceSummary[1])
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
      behaviors: this.behaviors(behaviors),
      types: this.types(types),
      findings: findingData,
      flows: flowData,
      architecture: architectureData,
      implementation: implementationData,
      runtime: this.runtime(runtime),
      boundaries: PacketReviewEvidence.boundaries(boundaries),
      lineage: PacketReviewEvidence.lineage(lineage),
      evidenceSummary: evidenceSummary[0],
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

  private static refinementSections(
    packet: BlindPacket,
    questions: PresentedQuestion[],
    graph: GraphData,
    findings: Finding[],
    flows: Flow[],
    architecture: ArchitectureData,
    implementation: ImplementationData | null,
    boundaries: GeneratedBoundaries | null,
    lineage: GeneratedLineage | null,
    evidenceSummary: GeneratedEvidenceLabelSummary | null,
    delta: unknown | null,
    viewText: string | null,
  ): PresentedPacketSection[] {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const notes = [
      "- The packet contains no source excerpts.",
      "- Use the packet sections, the workbench text view, and the attached screenshots.",
      "- Fetch every required section before answering.",
    ]
    const sections: PresentedPacketSection[] = [
      this.presentedSection(
        "metadata",
        "Packet Metadata",
        [
          `- subject: ${packet.subjectName} @ ${packet.subjectCommit}`,
          `- tool: ${packet.toolCommit}`,
          `- spec hash: ${packet.specHash}`,
        ],
        true,
      ),
    ]
    if (delta !== null) {
      sections.push(
        this.presentedSection(
          "changes",
          "Changes Since Previous Iteration",
          this.deltaLines(delta),
          false,
        ),
      )
    }
    sections.push(
      this.presentedSection(
        "questions",
        "Questions To Answer",
        questions.map((question) => `- ${question.id}: ${question.prompt}`),
        true,
      ),
      this.presentedSection(
        "architecture",
        "Architecture",
        graph.nodes.map((node) => this.nodeLine(node, byId)),
        true,
      ),
      this.presentedSection("relations", "Relations", this.relationLines(graph), true),
      ...(boundaries === null
        ? []
        : [
            this.presentedSection(
              "directional-boundaries",
              "Directional Boundaries",
              PacketReviewEvidence.boundaryLines(boundaries),
              true,
            ),
          ]),
      ...(lineage === null
        ? []
        : [
            this.presentedSection(
              "lineage",
              "Source-to-Sink Lineage",
              PacketReviewEvidence.lineageLines(lineage),
              true,
            ),
          ]),
      this.presentedSection(
        "findings",
        "Findings",
        findings.map((finding) => this.findingLine(finding, false)),
        true,
      ),
      ...(evidenceSummary === null
        ? []
        : [
            this.presentedSection(
              "evidence-labels",
              "Evidence Labels",
              EvidenceLabelSummaryFactory.lines(evidenceSummary),
              true,
            ),
          ]),
      this.presentedSection(
        "unknowns",
        "Unknowns",
        this.unknownLines(graph.nodes, flows, architecture.unknowns ?? []),
        true,
      ),
      this.presentedSection("coverage", "Coverage", this.coverageLines(architecture, false), true),
      this.presentedSection(
        "flows",
        "Flows",
        this.flowCensusLines(flows, graph, implementation),
        true,
      ),
    )
    if (viewText !== null) {
      sections.push(
        this.presentedSection("workbench-view", "Workbench text view", [viewText], true),
      )
    }
    sections.push(this.presentedSection("notes", "Notes", notes, false))
    return sections
  }

  private static interviewSections(
    questions: PresentedQuestion[],
    graph: GraphData,
    findings: Finding[],
    behaviors: GeneratedBehaviorContract[],
    types: TypeDefinition[],
    flows: Flow[],
    architecture: ArchitectureData,
    implementation: ImplementationData | null,
    runtime: RuntimeEvidence | null,
    boundaries: GeneratedBoundaries | null,
    lineage: GeneratedLineage | null,
    evidenceSummary: GeneratedEvidenceLabelSummary | null,
    delta: unknown | null,
    viewText: string | null,
  ): PresentedPacketSection[] {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const sections: PresentedPacketSection[] = [
      this.presentedSection(
        "questions",
        "Questions To Answer",
        questions.map((question) => `- ${question.id}: ${question.prompt}`),
        false,
      ),
    ]
    if (delta !== null) {
      sections.push(
        this.presentedSection(
          "changes",
          "Changes Since Previous Iteration",
          this.deltaLines(delta),
          false,
        ),
      )
    }
    sections.push(
      this.presentedSection(
        "system",
        "System Purpose",
        this.systemPurposeLines(graph.nodes.find((node) => node.kind === "system")),
        true,
      ),
      this.presentedSection("census", "Element Census", this.interviewCensusLines(graph), true),
      this.presentedSection("coverage", "Coverage", this.coverageLines(architecture, false), true),
      this.presentedSection(
        "entry-points",
        "Entry Point Census",
        this.entryPointCensusLines(flows),
        true,
      ),
      this.presentedSection(
        "flows",
        "Flows",
        this.flowCensusLines(flows, graph, implementation),
        true,
      ),
      this.presentedSection(
        "findings",
        "Findings",
        findings.map((finding) => this.compactFindingLine(finding)),
        true,
      ),
      ...(evidenceSummary === null
        ? []
        : [
            this.presentedSection(
              "evidence-labels",
              "Evidence Labels",
              EvidenceLabelSummaryFactory.lines(evidenceSummary),
              true,
            ),
          ]),
      this.presentedSection(
        "unknowns",
        "Unknowns",
        this.unknownLines(graph.nodes, flows, architecture.unknowns ?? []),
        true,
      ),
      this.presentedSection(
        "key-relations",
        "Key Component Relations",
        this.keyComponentRelationLines(graph),
        true,
      ),
      this.presentedSection("boundaries", "Boundaries", this.boundaryLines(graph, byId), true),
      ...(boundaries === null
        ? []
        : [
            this.presentedSection(
              "directional-boundaries",
              "Directional Boundaries",
              PacketReviewEvidence.boundaryLines(boundaries),
              true,
            ),
          ]),
      ...(lineage === null
        ? []
        : [
            this.presentedSection(
              "lineage",
              "Source-to-Sink Lineage",
              PacketReviewEvidence.lineageLines(lineage),
              true,
            ),
          ]),
      this.presentedSection(
        "directory",
        "Component Directory",
        ComponentDossiers.indexLines(graph, implementation),
        true,
      ),
      this.presentedSection("relations", "Relations", this.relationLines(graph), true),
    )
    sections.push(...ComponentDossiers.sections(graph, implementation, flows, { behaviors, types }))
    if (types.length > 0) {
      sections.push(
        this.presentedSection(
          "types",
          "Type and Value Definitions",
          types.flatMap((item) => [
            `- [${item.kind}] ${item.title} id=${item.id} owner=${item.owner ?? "none"}`,
            ...item.surface.map((line) => `  ${line}`),
          ]),
          true,
        ),
      )
    }
    sections.push(...this.behaviorSections(behaviors, graph))
    if (runtime !== null) {
      sections.push(
        this.presentedSection(
          "runtime-summary",
          "Runtime Evidence",
          this.runtimeLines(runtime),
          true,
        ),
      )
    }
    if (viewText !== null) {
      sections.push(
        this.presentedSection("workbench-view", "Workbench text view", [viewText], true),
      )
    }
    sections.push(
      this.presentedSection(
        "notes",
        "Notes",
        [
          "- The packet contains normalized behavior expressions with source anchors, never raw source blocks.",
          "- Fetch every required section before answering.",
          "- Cite the section ids you used in each answer.",
        ],
        false,
      ),
    )
    return sections
  }

  private static presentedSection(
    id: string,
    title: string,
    lines: string[],
    required: boolean,
  ): PresentedPacketSection {
    return { id, title, text: lines.length === 0 ? "- none" : lines.join("\n"), required }
  }

  private static runtimeLines(runtime: RuntimeEvidence): string[] {
    return [
      `- scenario: ${runtime.scenario.id}`,
      `- coverage hash: ${runtime.scenario.coverage_hash}`,
      `- callables total: ${runtime.metrics.callables_total}`,
      `- callables observed: ${runtime.metrics.callables_observed}`,
      `- callables unobserved: ${runtime.metrics.callables_unobserved}`,
      `- behavior nodes total: ${runtime.metrics.behavior_nodes_total}`,
      `- behavior nodes observed: ${runtime.metrics.behavior_nodes_observed}`,
      `- behavior nodes unobserved: ${runtime.metrics.behavior_nodes_unobserved}`,
    ]
  }

  private static behaviorSections(
    behaviors: GeneratedBehaviorContract[],
    graph: GraphData,
  ): PresentedPacketSection[] {
    if (behaviors.length === 0) return []
    const labels = new Map(graph.nodes.map((node) => [node.id, node.label]))
    const sections: PresentedPacketSection[] = [
      this.behaviorSummarySection(behaviors, labels),
      this.behaviorCensusSection(behaviors, labels),
    ]
    for (const behavior of behaviors) {
      const owner = this.behaviorOwner(behavior, labels)
      const title = `Behavior ${owner}: ${behavior.symbol_id}`
      const lines = [
        `- symbol: ${behavior.symbol_id}`,
        `- owner: ${owner}`,
        `- confidence: ${behavior.confidence}`,
        `- entry points: ${behavior.entry_points.join(", ") || "none"}`,
        `- parameters: ${behavior.parameters.map((parameter) => `${parameter.name}: ${parameter.type}${parameter.optional ? "?" : ""}`).join(", ") || "none"}`,
        `- returns: ${behavior.returns.map((item) => this.behaviorExpression(item)).join(" | ") || "none"}`,
        `- throws: ${behavior.throws.map((item) => this.behaviorExpression(item)).join(" | ") || "none"}`,
        `- side effects: ${behavior.side_effects.map((item) => this.behaviorExpression(item)).join(" | ") || "none"}`,
        `- external calls: ${behavior.external_calls.join(", ") || "none"}`,
        `- tests: ${behavior.tests.join(", ") || "none"}`,
        `- unknowns: ${behavior.unknowns.join("; ") || "none"}`,
        `- nodes: ${behavior.nodes.length}`,
        `- edges: ${behavior.edges.length}`,
        "",
        "Outline:",
        ...BehaviorOutline.lines(behavior).map((line) => `- ${line}`),
        "",
        "Nodes:",
        ...behavior.nodes.map(
          (node) =>
            `- ${node.kind}: ${node.text === null ? "none" : this.behaviorExpression(node.text)}${node.callee_id === undefined ? "" : ` -> ${node.callee_id}`} [${node.anchor.file}:${node.anchor.start_line}:${node.anchor.start_column}]`,
        ),
        "",
        "Edges:",
        ...behavior.edges.map(
          (edge) =>
            `- ${edge.source_id} -> ${edge.target_id}${edge.label === null ? "" : ` (${edge.label})`}`,
        ),
      ]
      sections.push(this.presentedSection(`behavior-${behavior.id}`, title, lines, false))
    }

    return sections
  }

  private static behaviorSummarySection(
    behaviors: GeneratedBehaviorContract[],
    labels: Map<string, string>,
  ): PresentedPacketSection {
    const ranked = [...behaviors]
      .sort(
        (left, right) =>
          right.nodes.length - left.nodes.length ||
          left.symbol_id.localeCompare(right.symbol_id) ||
          left.id.localeCompare(right.id),
      )
      .slice(0, 10)
    const families = new Set(behaviors.map((behavior) => this.behaviorOwner(behavior, labels)))
    const counts = this.behaviorCensusCounts(behaviors)
    const lines = [
      `- contracts: ${behaviors.length}`,
      `- families: ${families.size}`,
      `- branches: ${counts.branches}`,
      `- loops: ${counts.loops}`,
      `- parameters: ${counts.parameters}`,
      `- returns: ${counts.returns}`,
      `- throws: ${counts.throws}`,
      `- side effects: ${counts.sideEffects}`,
      `- data accesses: ${counts.dataAccesses}`,
      `- external boundaries: ${counts.externalBoundaries}`,
      "",
      "Largest by node count:",
      "",
      ...ranked.map(
        (behavior) =>
          `- nodes ${behavior.nodes.length}, edges ${behavior.edges.length}: ${this.behaviorOwner(behavior, labels)} — ${behavior.symbol_id} (${behavior.id})`,
      ),
    ]

    return {
      id: "behavior-summary",
      title: "Behavior Contracts",
      text: lines.join("\n"),
      required: true,
    }
  }

  private static behaviorCensusSection(
    behaviors: GeneratedBehaviorContract[],
    labels: Map<string, string>,
  ): PresentedPacketSection {
    return {
      id: "behavior-census",
      title: "Behavior Census",
      text: this.behaviorCensusLines(behaviors, labels).join("\n"),
      required: true,
    }
  }

  private static behaviorCensusLines(
    behaviors: GeneratedBehaviorContract[],
    labels: Map<string, string>,
  ): string[] {
    const families = new Map<string, GeneratedBehaviorContract[]>()
    for (const behavior of behaviors) {
      const family = this.behaviorOwner(behavior, labels)
      const contracts = families.get(family) ?? []
      contracts.push(behavior)
      families.set(family, contracts)
    }
    const lines = [`- contracts: ${behaviors.length}`, `- families: ${families.size}`]
    for (const [family, contracts] of [...families.entries()].sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      const sorted = [...contracts].sort((left, right) =>
        left.symbol_id.localeCompare(right.symbol_id),
      )
      lines.push("", `#### ${family}`, "", ...this.behaviorFamilySummaryLines(sorted))
      for (const behavior of sorted) lines.push(...this.behaviorContractCensusLines(behavior))
    }
    return lines.length === 0 ? ["- none"] : lines
  }

  private static behaviorCensusCounts(
    behaviors: GeneratedBehaviorContract[],
  ): BehaviorCensusCounts {
    return {
      branches: behaviors.reduce(
        (total, behavior) => total + this.behaviorBranchNodes(behavior).length,
        0,
      ),
      loops: behaviors.reduce(
        (total, behavior) => total + this.behaviorLoopNodes(behavior).length,
        0,
      ),
      parameters: behaviors.reduce((total, behavior) => total + behavior.parameters.length, 0),
      returns: behaviors.reduce((total, behavior) => total + behavior.returns.length, 0),
      throws: behaviors.reduce((total, behavior) => total + behavior.throws.length, 0),
      sideEffects: behaviors.reduce((total, behavior) => total + behavior.side_effects.length, 0),
      dataAccesses: behaviors.reduce((total, behavior) => total + behavior.data_access.length, 0),
      externalBoundaries: behaviors.reduce(
        (total, behavior) => total + behavior.external_calls.length,
        0,
      ),
    }
  }

  private static behaviorFamilySummaryLines(behaviors: GeneratedBehaviorContract[]): string[] {
    const counts = this.behaviorCensusCounts(behaviors)
    return [
      `- callables: ${behaviors.length}`,
      `- members: ${behaviors.map((behavior) => behavior.symbol_id).join(", ")}`,
      `- anchor: ${this.behaviorAnchor(behaviors[0])}`,
      `- branches: ${counts.branches}`,
      `- loops: ${counts.loops}`,
      `- parameters: ${counts.parameters}`,
      `- returns: ${counts.returns}`,
      `- throws: ${counts.throws}`,
      `- side effects: ${counts.sideEffects}`,
      `- data accesses: ${counts.dataAccesses}`,
      `- external boundaries: ${counts.externalBoundaries}`,
    ]
  }

  private static behaviorContractCensusLines(behavior: GeneratedBehaviorContract): string[] {
    const nodeById = new Map(behavior.nodes.map((node) => [node.id, node]))
    const branchNodes = this.behaviorBranchNodes(behavior)
    const loopNodes = this.behaviorLoopNodes(behavior)
    return [
      "",
      `- ${behavior.symbol_id} (${behavior.id})`,
      `  - anchor: ${this.behaviorAnchor(behavior)}`,
      `  - data accesses: ${behavior.data_access.length}${this.behaviorChannelSummary(behavior)}`,
      `  - external boundaries: ${behavior.external_calls.length}${behavior.external_calls.length === 0 ? "" : ` (${behavior.external_calls.join(", ")})`}`,
      `  - branches: ${branchNodes.length}`,
      ...branchNodes.flatMap((node) => this.behaviorBranchLines(node, behavior, nodeById)),
      `  - loops: ${loopNodes.length}`,
      ...loopNodes.map((node) => `    - ${this.behaviorNodeValue(node)}`),
      `  - parameters: ${behavior.parameters.length}`,
      ...(behavior.parameters.length === 0
        ? []
        : [
            `    - ${behavior.parameters
              .map(
                (parameter) =>
                  `${parameter.name}: ${parameter.type}${parameter.optional ? "?" : ""}${parameter.rest ? "..." : ""}`,
              )
              .join(", ")}`,
          ]),
      `  - returns: ${behavior.returns.length}`,
      ...behavior.returns.map((item) => `    - ${this.behaviorExpressionValue(item)}`),
      `  - throws: ${behavior.throws.length}`,
      ...behavior.throws.map((item) => `    - ${this.behaviorExpressionValue(item)}`),
      `  - side effects: ${behavior.side_effects.length}`,
      ...behavior.side_effects.map((item) => `    - ${this.behaviorExpressionValue(item)}`),
    ]
  }

  private static behaviorBranchNodes(
    behavior: GeneratedBehaviorContract,
  ): GeneratedBehaviorContract["nodes"] {
    return behavior.nodes.filter((node) => node.kind === "if" || node.kind === "switch")
  }

  private static behaviorLoopNodes(
    behavior: GeneratedBehaviorContract,
  ): GeneratedBehaviorContract["nodes"] {
    return behavior.nodes.filter((node) => node.kind === "loop")
  }

  private static behaviorBranchLines(
    node: GeneratedBehaviorContract["nodes"][number],
    behavior: GeneratedBehaviorContract,
    nodeById: Map<string, GeneratedBehaviorContract["nodes"][number]>,
  ): string[] {
    const outgoing = behavior.edges.filter((edge) => edge.source_id === node.id)
    if (outgoing.length === 0) return [`    - ${this.behaviorNodeValue(node)}`]
    return outgoing.map((edge) => {
      const target = nodeById.get(edge.target_id)
      const targetText = target === undefined ? edge.target_id : this.behaviorNodeValue(target)
      return `    - ${this.behaviorNodeValue(node)}; ${edge.label ?? "next"} -> ${targetText}`
    })
  }

  private static behaviorNodeValue(node: GeneratedBehaviorContract["nodes"][number]): string {
    const callee = node.callee_id === undefined ? "" : ` -> ${node.callee_id}`
    if (node.text === null) return `${node.kind} ${node.id}${callee}`
    return `${node.kind} ${this.behaviorExpressionValue(node.text)}${callee}`
  }

  private static behaviorExpressionValue(
    expression: GeneratedBehaviorContract["returns"][number],
  ): string {
    const text = expression.text === "" ? "empty" : expression.text
    return `${text}${expression.redacted ? " [redacted]" : ""}`
  }
  private static behaviorAnchor(behavior: GeneratedBehaviorContract | undefined): string {
    if (behavior === undefined) return "unavailable"
    const anchor = behavior.nodes[0]?.anchor ?? behavior.returns[0]?.anchor
    if (anchor === undefined) return "unavailable"
    return `${anchor.file}:${anchor.start_line}:${anchor.start_column}`
  }

  private static behaviorChannelSummary(behavior: GeneratedBehaviorContract): string {
    if (behavior.data_access.length === 0) return ""
    const channels = new Map<string, number>()
    for (const access of behavior.data_access) {
      const key = `${access.kind}:${access.channel}`
      channels.set(key, (channels.get(key) ?? 0) + 1)
    }
    return ` (${[...channels.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, count]) => `${key}=${count}`)
      .join(", ")})`
  }

  private static behaviorOwner(
    behavior: GeneratedBehaviorContract,
    labels: Map<string, string>,
  ): string {
    return behavior.owner === null ? "Unassigned" : (labels.get(behavior.owner) ?? behavior.owner)
  }

  private static behaviorExpression(
    expression: GeneratedBehaviorContract["returns"][number],
  ): string {
    const text = expression.text === "" ? "empty" : expression.text
    return `${text}${expression.redacted ? " [redacted]" : ""} [${expression.anchor.file}:${expression.anchor.start_line}:${expression.anchor.start_column}]`
  }

  private static runtime(value: unknown): RuntimeEvidence | null {
    if (!this.isRecord(value)) return null
    if (value["version"] !== 1) return null
    if (!this.isRecord(value["scenario"]) || !this.isRecord(value["metrics"])) return null
    return value as unknown as RuntimeEvidence
  }

  private static types(value: unknown | null): TypeDefinition[] {
    const data = this.isRecord(value) && Array.isArray(value["data"]) ? value["data"] : []
    return data.flatMap((item) => {
      if (!this.isRecord(item)) return []
      const id = typeof item["id"] === "string" ? item["id"] : ""
      const kind = typeof item["kind"] === "string" ? item["kind"] : ""
      const title = typeof item["title"] === "string" ? item["title"] : ""
      const owner = typeof item["owner"] === "string" ? item["owner"] : null
      const surface = Array.isArray(item["surface"])
        ? item["surface"].filter((line): line is string => typeof line === "string")
        : []
      return id === "" ? [] : [{ id, kind, title, owner, surface }]
    })
  }

  private static behaviors(value: unknown): GeneratedBehaviorContract[] {
    const items = Array.isArray(value)
      ? value
      : this.isRecord(value) && Array.isArray(value["data"])
        ? value["data"]
        : []
    return items.filter((item): item is GeneratedBehaviorContract => this.isRecord(item))
  }

  private static systemPurposeLines(node: GraphNode | undefined): string[] {
    if (node === undefined) return ["- none"]
    return [
      `- id: ${node.id}`,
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
    return `- [${node.kind}] ${node.label} id=${node.id} (${node.confidence})${parent}${summary}`
  }

  private static interviewCensusLines(graph: GraphData): string[] {
    const nodeCounts = new Map<string, number>()
    for (const node of graph.nodes) {
      nodeCounts.set(node.kind, (nodeCounts.get(node.kind) ?? 0) + 1)
    }
    const edgeCounts = new Map<string, number>()
    for (const edge of graph.edges) edgeCounts.set(edge.type, (edgeCounts.get(edge.type) ?? 0) + 1)

    const lines = [`- nodes: ${graph.nodes.length}`]
    const canonicalKinds = new Set<string>(GENERATED_CONCEPTUAL_ELEMENT_TYPES)
    for (const kind of GENERATED_CONCEPTUAL_ELEMENT_TYPES) {
      lines.push(`- ${kind}: ${nodeCounts.get(kind) ?? 0}`)
    }
    for (const [kind, count] of [...nodeCounts.entries()]
      .filter(([kind]) => !canonicalKinds.has(kind))
      .sort(([left], [right]) => left.localeCompare(right))) {
      lines.push(`- ${kind}: ${count}`)
    }

    lines.push(`- edges: ${graph.edges.length}`)
    const canonicalEdgeTypes = new Set<string>(GENERATED_RELATIONSHIP_TYPES)
    for (const type of GENERATED_RELATIONSHIP_TYPES) {
      lines.push(`- edge.${type}: ${edgeCounts.get(type) ?? 0}`)
    }
    for (const [type, count] of [...edgeCounts.entries()]
      .filter(([type]) => !canonicalEdgeTypes.has(type))
      .sort(([left], [right]) => left.localeCompare(right))) {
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
    const subsystemIds = new Set(componentsBySubsystem.keys())
    for (const node of graph.nodes) {
      if (node.kind === "subsystem") subsystemIds.add(node.id)
    }
    const subsystemRows = [...subsystemIds]
      .map((id) => [labels.get(id) ?? id, componentsBySubsystem.get(id) ?? 0] as const)
      .sort(([leftLabel, leftCount], [rightLabel, rightCount]) => {
        if (leftCount !== rightCount) return rightCount - leftCount
        return leftLabel.localeCompare(rightLabel)
      })
    for (const [label, count] of subsystemRows) lines.push(`- components.${label}: ${count}`)

    const kindOrder = new Map<string, number>(
      GENERATED_CONCEPTUAL_ELEMENT_TYPES.map((kind, index) => [kind, index]),
    )
    const elements = [...graph.nodes].sort((left, right) => {
      const kind =
        (kindOrder.get(left.kind) ?? kindOrder.size) - (kindOrder.get(right.kind) ?? kindOrder.size)
      return kind === 0 ? left.label.localeCompare(right.label) : kind
    })
    lines.push("", "### Element IDs", "")
    for (const node of elements) {
      const parent =
        node.parent_id === null ? "" : ` parent=${labels.get(node.parent_id) ?? node.parent_id}`
      lines.push(`- [${node.kind}] ${node.label} id=${node.id}${parent}`)
    }

    return lines
  }

  private static boundaryLines(graph: GraphData, byId: Map<string, GraphNode>): string[] {
    const boundaries = graph.nodes.filter(
      (node) => node.kind === "data_store" || node.kind === "external_system",
    )
    if (boundaries.length === 0) return ["- none"]
    const dataStores = boundaries.filter((node) => node.kind === "data_store").length
    const externalSystems = boundaries.length - dataStores
    const associations = this.boundaryAssociations(graph, byId)

    return [
      `- boundary elements: ${boundaries.length} (data stores ${dataStores}, external systems ${externalSystems})`,
      ...boundaries.map((node) => {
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
      }),
    ]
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
        const visible = values.filter((item): item is string => typeof item === "string")
        lines.push(`- ${section}.${kind}: ${visible.join(", ")}`)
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

  private static entryPointCensusLines(flows: Flow[]): string[] {
    const groups = this.flowGroups(flows)
    const lines = [`- flows: ${flows.length}`]
    for (const group of groups) {
      lines.push(`- ${group.label}: ${group.flows.length}`)
    }
    for (const group of groups) {
      if (group.flows.length === 0) continue
      lines.push("", `#### ${group.label}`, "")
      for (const flow of group.flows) {
        const downstream = flow.steps.length > 1 ? "" : " no-downstream"
        lines.push(
          `- ${flow.entryPointId} flow=${flow.id} trigger=${group.label} steps=${flow.steps.length}${downstream}`,
        )
      }
    }
    return lines
  }

  private static flowCensusLines(
    flows: Flow[],
    graph: GraphData,
    implementation: ImplementationData | null,
  ): string[] {
    const groups = this.flowGroups(flows)
    const lines = [
      "### Flow Totals",
      "",
      ...this.flowSummaryLines(flows),
      "",
      "### Entry Point Census",
      "",
    ]
    for (const group of groups) {
      lines.push(`#### ${group.label}`, "", ...this.flowSummaryLines(group.flows), "")
      for (const flow of group.flows) {
        lines.push(...this.flowCensusFlowLines(flow, graph, implementation))
      }
    }
    return lines
  }

  private static flowCensusFlowLines(
    flow: Flow,
    graph: GraphData,
    implementation: ImplementationData | null,
  ): string[] {
    const sequence = this.capabilitySequence(flow, graph, implementation)
    const downstream = flow.steps.length > 1 ? "" : " no-downstream"
    const sources = this.channelList(flow.sources)
    const sinks = this.channelList(flow.sinks)
    const lines = [
      `- ${flow.id} entry=${flow.entryPointId} steps=${flow.steps.length}${downstream} reads=${sources} writes=${sinks} capabilities=${sequence.join(" -> ") || "none"}`,
      ...flow.steps.map(
        (step, index) =>
          `  ${index + 1}. [${step.kind}] ${step.filePath}:${step.line} node=${step.nodeId}`,
      ),
    ]
    const paths = flow.paths ?? []
    if (paths.length > 0) {
      lines.push(`  bounded paths: ${paths.length}`)
      for (const path of paths) {
        lines.push(
          `  - ${path.id}: ${path.steps.map((step) => step.nodeId).join(" -> ") || "none"}`,
        )
      }
    }
    const limitsReached = flow.limitsReached ?? []
    if (limitsReached.length > 0) lines.push(`  limits reached: ${limitsReached.join(", ")}`)
    if (flow.unknowns.length > 0) lines.push(`  unknowns: ${flow.unknowns.join("; ")}`)
    return lines
  }

  private static flowSummaryLines(flows: Flow[]): string[] {
    const histogram = [0, 0, 0, 0]
    const readChannels = new Map<string, number>()
    const writeChannels = new Map<string, number>()
    let steps = 0
    let withReads = 0
    let withWrites = 0
    for (const flow of flows) {
      steps += flow.steps.length
      histogram[Math.min(3, Math.max(0, flow.steps.length - 1))] += 1
      if (flow.sources.length > 0) withReads += 1
      if (flow.sinks.length > 0) withWrites += 1
      for (const channel of new Set(flow.sources.map((source) => source.channel))) {
        readChannels.set(channel, (readChannels.get(channel) ?? 0) + 1)
      }
      for (const channel of new Set(flow.sinks.map((sink) => sink.channel))) {
        writeChannels.set(channel, (writeChannels.get(channel) ?? 0) + 1)
      }
    }

    return [
      `- flows: ${flows.length}`,
      `- steps: ${steps}`,
      `- steps per flow: 1=${histogram[0]}, 2=${histogram[1]}, 3=${histogram[2]}, 4+=${histogram[3]}`,
      `- flows with reads: ${withReads}`,
      `- flows with writes: ${withWrites}`,
      `- read channels: ${this.channelCounts(readChannels)}`,
      `- write channels: ${this.channelCounts(writeChannels)}`,
    ]
  }

  private static channelCounts(counts: Map<string, number>): string {
    if (counts.size === 0) return "none"

    return [...counts.entries()]
      .sort(([leftName, leftCount], [rightName, rightCount]) =>
        leftCount === rightCount ? leftName.localeCompare(rightName) : rightCount - leftCount,
      )
      .map(([name, count]) => `${name} (${count} ${count === 1 ? "flow" : "flows"})`)
      .join(", ")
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

  private static channelList(sources: FlowSource[]): string {
    if (sources.length === 0) return "none"
    return [...new Set(sources.map((source) => source.channel))].sort().join(", ")
  }

  private static unknownLines(nodes: GraphNode[], flows: Flow[], unknowns: unknown[]): string[] {
    const groups = new Map<string, { source: string; detail: string; names: Set<string> }>()
    const entries = new Set<string>()
    const add = (source: string, name: string, detail: string): void => {
      const normalized = detail.replace(/\s+/g, " ").trim()
      const entry = `${source}\u0000${name}\u0000${normalized}`
      if (entries.has(entry)) return
      entries.add(entry)
      const key = `${source}\u0000${normalized}`
      const group = groups.get(key) ?? { source, detail: normalized, names: new Set<string>() }
      if (name !== "") group.names.add(name)
      groups.set(key, group)
    }
    let recordTotal = 0
    for (const item of unknowns) {
      if (!this.isRecord(item)) continue
      const reason = item["reason"]
      if (typeof reason !== "string") continue
      recordTotal++
      const source = typeof item["source"] === "string" ? item["source"] : "unknown"
      const separator = reason.indexOf(": ")
      const name = separator === -1 ? "" : reason.slice(0, separator)
      const detail = separator === -1 ? reason : reason.slice(separator + 2)
      add(source, name, detail)
    }
    if (recordTotal === 0) {
      for (const node of nodes) {
        for (const unknown of node.unknowns ?? []) add("node", node.label, unknown)
      }
      for (const flow of flows) {
        for (const unknown of flow.unknowns) add("flow", flow.id, unknown)
      }
    }
    if (groups.size === 0) return ["- none"]

    const total = recordTotal > 0 ? recordTotal : entries.size
    const lines = [`- total: ${total}`]
    if (entries.size !== total) lines.push(`- grouped entries: ${entries.size}`)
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
    const affected = finding.affected_ids.length === 0 ? "none" : finding.affected_ids.join(", ")
    const status = finding.status ?? "local"
    const evidenceText = (item: Finding["evidence"][number]): string => {
      const location =
        item.anchor === null ? (item.ref ?? "generated") : `${item.anchor.file}:${item.anchor.line}`
      return `${location} (${item.ref ?? "anchor"}: ${item.note})`
    }
    const evidence =
      finding.evidence.length === 0 ? "none" : finding.evidence.map(evidenceText).join(", ")
    const evidenceLabel = EvidenceLabels.forFinding(finding.family, finding.confidence)
    if (!detailed) {
      return `- ${finding.id} [${finding.rule_id}] [${finding.severity}/${status}] ${finding.title}: ${finding.explanation} family=${finding.family} confidence=${finding.confidence} evidence-label=${evidenceLabel} affected=${affected} evidence=${evidence}`
    }
    const visibleAffected = finding.affected_ids.slice(0, 20)
    const affectedMore =
      finding.affected_ids.length > visibleAffected.length
        ? ` and ${finding.affected_ids.length - visibleAffected.length} more`
        : ""
    const visibleEvidence = finding.evidence.slice(0, 5)
    const evidenceMore =
      finding.evidence.length > visibleEvidence.length
        ? ` and ${finding.evidence.length - visibleEvidence.length} more`
        : ""
    const visibleEvidenceText =
      visibleEvidence.length === 0
        ? "none"
        : `${visibleEvidence.map(evidenceText).join(", ")}${evidenceMore}`
    return `- ${finding.id} [${finding.rule_id}] category=${finding.category} family=${finding.family} confidence=${finding.confidence} evidence-label=${evidenceLabel} [${finding.severity}/${status}] ${finding.title}: ${finding.explanation} affected=${visibleAffected.join(", ") || "none"}${affectedMore} evidence=${visibleEvidenceText} recommendation=${finding.recommendation}`
  }

  private static compactFindingLine(finding: Finding): string {
    const affected = this.compactList(finding.affected_ids, 5)
    const status = finding.status ?? "local"
    const evidence = this.compactList(
      finding.evidence.map((item) =>
        item.anchor === null
          ? `${item.ref ?? "generated"} (${item.note})`
          : `${item.anchor.file}:${item.anchor.line} (${item.ref ?? "anchor"}: ${item.note})`,
      ),
      3,
    )

    return `- ${finding.id} [${finding.rule_id}] category=${finding.category} family=${finding.family} confidence=${finding.confidence} evidence-label=${EvidenceLabels.forFinding(finding.family, finding.confidence)} title=${finding.title} [${finding.severity}/${status}] affected=${affected} evidence=${evidence} recommendation=${finding.recommendation} explanation=${this.singleLine(finding.explanation)}`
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
    const legend = [
      "- arrows are literal: A -> B means A acts on B; A <- B means B acts on A",
      "- relation verbs are literal: calls is component invocation; reads and writes target data stores, not components",
    ]

    return lines.length === 0 ? [...legend, "- none"] : [...legend, ...lines]
  }

  private static relationLines(graph: GraphData): string[] {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    return [
      `- total: ${graph.edges.length}`,
      ...graph.edges.map(
        (edge) =>
          `- ${byId.get(edge.sourceId)?.label ?? edge.sourceId} -> ${byId.get(edge.targetId)?.label ?? edge.targetId}: ${edge.type} (${edge.confidence})`,
      ),
    ]
  }

  private static compactList(values: string[], maximum: number): string {
    if (values.length === 0) return "none"
    const visible = values.slice(0, maximum)
    const more = values.length > visible.length ? ` (+${values.length - visible.length} more)` : ""
    return `${visible.join(", ")}${more}`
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

  private static evidenceSummary(
    value: unknown | null,
  ): Result<GeneratedEvidenceLabelSummary | null, string> {
    if (value === null) return ok(null)
    const data = this.isRecord(value) && this.isRecord(value["data"]) ? value["data"] : value
    return EvidenceLabelSummaryFactory.parse(data)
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

    return value.filter((flow) => this.isFlow(flow)).map((flow) => this.flowWithPaths(flow))
  }

  private static flowWithPaths(flow: Flow): Flow {
    const record = flow as unknown as Record<string, unknown>
    const rawPaths = Array.isArray(record["paths"]) ? record["paths"] : []
    const paths = rawPaths.flatMap((path) => {
      if (!this.isRecord(path)) return []
      if (typeof path["id"] !== "string" || !Array.isArray(path["steps"])) return []
      const steps = path["steps"].filter((step) => this.isFlowStep(step))
      return [{ id: path["id"], steps }]
    })
    const limitsReached = Array.isArray(record["limitsReached"])
      ? record["limitsReached"].filter((limit): limit is string => typeof limit === "string")
      : []
    return {
      ...flow,
      ...(paths.length === 0 ? {} : { paths }),
      ...(limitsReached.length === 0 ? {} : { limitsReached }),
    }
  }

  private static isFlowStep(value: unknown): boolean {
    return (
      this.isRecord(value) &&
      typeof value["nodeId"] === "string" &&
      typeof value["filePath"] === "string" &&
      typeof value["line"] === "number" &&
      typeof value["kind"] === "string"
    )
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
      typeof value["rule_id"] === "string" &&
      typeof value["category"] === "string" &&
      typeof value["family"] === "string" &&
      typeof value["title"] === "string" &&
      typeof value["severity"] === "string" &&
      typeof value["confidence"] === "string" &&
      typeof value["explanation"] === "string" &&
      typeof value["recommendation"] === "string" &&
      Array.isArray(value["affected_ids"]) &&
      value["affected_ids"].every((id) => typeof id === "string") &&
      Array.isArray(value["evidence"]) &&
      value["evidence"].every((item) => this.isFindingEvidence(item)) &&
      Array.isArray(value["unknowns"]) &&
      value["unknowns"].every((item) => typeof item === "string") &&
      (value["status"] === undefined || typeof value["status"] === "string")
    )
  }

  private static isFindingEvidence(value: unknown): boolean {
    if (!this.isRecord(value)) return false
    if (value["ref"] !== null && typeof value["ref"] !== "string") return false
    if (typeof value["note"] !== "string") return false
    if (value["anchor"] === null) return true
    if (!this.isRecord(value["anchor"])) return false

    return (
      typeof value["anchor"]["file"] === "string" && typeof value["anchor"]["line"] === "number"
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
