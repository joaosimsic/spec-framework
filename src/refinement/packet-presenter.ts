import { join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { BlindPacket, PacketView } from "./types"

interface GraphNode {
  id: string
  label: string
  kind: string
  parent_id: string | null
  summary: string | null
  confidence: string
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
  title: string
  severity: string
  status: string
  explanation: string
}

interface ArchitectureData {
  coverage?: Record<string, unknown>
  summary?: Record<string, unknown>
}

export class PacketPresenter {
  static async present(packet: BlindPacket): Promise<Result<PacketView, string>> {
    const graph = await this.readEnvelope(join(packet.directory, "graph-depth-4.json"))
    if (graph[1] !== null || graph[0] === null) return fail(graph[1] ?? "graph is unavailable")
    const findings = await this.readEnvelope(join(packet.directory, "findings.json"))
    if (findings[1] !== null || findings[0] === null) {
      return fail(findings[1] ?? "findings are unavailable")
    }
    const architecture = await this.readEnvelope(join(packet.directory, "architecture.json"))
    if (architecture[1] !== null || architecture[0] === null) {
      return fail(architecture[1] ?? "architecture is unavailable")
    }
    const graphData = this.graph(graph[0])
    if (graphData === null) return fail("graph shape is invalid")
    const findingData = this.findings(findings[0])
    const architectureData = this.architecture(architecture[0])
    if (findingData === null || architectureData === null) {
      return fail("packet shape is invalid")
    }
    const output = this.output(packet, graphData, findingData, architectureData)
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
    architecture: ArchitectureData,
  ): string {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]))
    const lines = [
      "# Generated architecture packet",
      "",
      `Subject: ${packet.subjectName} @ ${packet.subjectCommit}`,
      `Spec hash: ${packet.specHash}`,
      "",
      "## Architecture",
      "",
      ...graph.nodes.map((node) => this.nodeLine(node, byId)),
      "",
      "## Relations",
      "",
      ...graph.edges.map(
        (edge) =>
          `- ${byId.get(edge.sourceId)?.label ?? edge.sourceId} -> ${byId.get(edge.targetId)?.label ?? edge.targetId}: ${edge.type} (${edge.confidence})`,
      ),
      "",
      "## Coverage",
      "",
      ...this.coverageLines(architecture),
      "",
      "## Findings",
      "",
      ...findings.map(
        (finding) =>
          `- [${finding.severity}/${finding.status}] ${finding.title}: ${finding.explanation}`,
      ),
      "",
      "## Notes",
      "",
      "- The packet contains no source excerpts.",
      "- Use only this output and the attached workbench screenshots.",
    ]

    return this.limit(lines.join("\n"), 40000)
  }

  private static nodeLine(node: GraphNode, byId: Map<string, GraphNode>): string {
    const parent =
      node.parent_id === null ? "" : ` parent=${byId.get(node.parent_id)?.label ?? node.parent_id}`
    const summary = node.summary === null ? "" : ` — ${node.summary}`
    return `- [${node.kind}] ${node.label} (${node.confidence})${parent}${summary}`
  }

  private static coverageLines(architecture: ArchitectureData): string[] {
    const coverage = architecture.coverage ?? {}
    const lines: string[] = []
    for (const [name, value] of Object.entries(coverage).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (Array.isArray(value)) lines.push(`- ${name}: ${value.length}`)
      else if (typeof value === "number" || typeof value === "string")
        lines.push(`- ${name}: ${value}`)
    }
    const summary = architecture.summary ?? {}
    for (const [name, value] of Object.entries(summary).sort(([left], [right]) =>
      left.localeCompare(right),
    )) {
      if (typeof value === "number" || typeof value === "string") lines.push(`- ${name}: ${value}`)
    }

    return lines.length === 0 ? ["- none"] : lines
  }

  private static limit(value: string, maximum: number): string {
    return value.length <= maximum ? value : `${value.slice(0, maximum)}\n\n[packet truncated]`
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

  private static architecture(value: unknown): ArchitectureData | null {
    if (!this.isRecord(value)) return null
    return {
      coverage: this.isRecord(value["coverage"]) ? value["coverage"] : undefined,
      summary: this.isRecord(value["summary"]) ? value["summary"] : undefined,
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
      typeof value["title"] === "string" &&
      typeof value["severity"] === "string" &&
      typeof value["status"] === "string" &&
      typeof value["explanation"] === "string"
    )
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
