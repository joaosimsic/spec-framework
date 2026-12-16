import { EvidenceLabels } from "../evidence"
import type { GeneratedBoundaries } from "../spec/boundaries"
import type { GeneratedLineage } from "../spec/lineage"

export class PacketReviewEvidence {
  static boundaries(value: unknown | null): GeneratedBoundaries | null {
    const data = this.data(value)
    if (
      !this.isRecord(data) ||
      !Array.isArray(data["endpoints"]) ||
      !Array.isArray(data["crossings"])
    ) {
      return null
    }
    return {
      endpoints: data["endpoints"].filter((item) =>
        this.isRecord(item),
      ) as unknown as GeneratedBoundaries["endpoints"],
      crossings: data["crossings"].filter((item) =>
        this.isRecord(item),
      ) as unknown as GeneratedBoundaries["crossings"],
    }
  }

  static lineage(value: unknown | null): GeneratedLineage | null {
    const data = this.data(value)
    if (!this.isRecord(data) || !Array.isArray(data["nodes"]) || !Array.isArray(data["paths"])) {
      return null
    }
    return {
      nodes: data["nodes"].filter((item) =>
        this.isRecord(item),
      ) as unknown as GeneratedLineage["nodes"],
      paths: data["paths"].filter((item) =>
        this.isRecord(item),
      ) as unknown as GeneratedLineage["paths"],
    }
  }

  static boundaryLines(boundaries: GeneratedBoundaries): string[] {
    const endpoints = [...boundaries.endpoints].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    const crossings = [...boundaries.crossings].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    return [
      `- endpoints: ${endpoints.length}`,
      `- crossings: ${crossings.length}`,
      ...endpoints.map((endpoint) => {
        const target = endpoint.target.identity ?? endpoint.target.reason ?? "unknown"
        const evidenceLabel = EvidenceLabels.fromConfidenceValue(endpoint.confidence)
        return `- endpoint ${endpoint.id} kind=${endpoint.kind} channel=${endpoint.channel} roles=${endpoint.roles.join("|")} target=${endpoint.target.status}:${target} label=${this.line(endpoint.label)} confidence=${endpoint.confidence} evidence-label=${evidenceLabel} evidence=${endpoint.evidence.join(", ") || "none"} unknowns=${this.list(endpoint.unknowns)}`
      }),
      ...crossings.map((crossing) => {
        const owner =
          crossing.owner.component_id ??
          crossing.owner.symbol_id ??
          crossing.owner.interface_id ??
          "unmapped"
        const evidenceLabel = EvidenceLabels.forBoundaryCrossing(
          crossing.basis,
          crossing.confidence,
        )
        return `- crossing ${crossing.id} endpoint=${crossing.endpoint_id} owner=${owner} role=${crossing.role} direction=${crossing.direction} operation=${crossing.operation} resolution=${crossing.resolution} basis=${crossing.basis} confidence=${crossing.confidence} evidence-label=${evidenceLabel} evidence=${crossing.evidence.join(", ") || "none"} unknowns=${this.list(crossing.unknowns)}`
      }),
    ]
  }

  static lineageLines(lineage: GeneratedLineage): string[] {
    const nodes = new Map(lineage.nodes.map((node) => [node.id, node] as const))
    const sortedNodes = [...lineage.nodes].sort((left, right) => left.id.localeCompare(right.id))
    const sortedPaths = [...lineage.paths].sort((left, right) => left.id.localeCompare(right.id))
    const lines = [
      `- nodes: ${sortedNodes.length}`,
      `- paths: ${sortedPaths.length}`,
      ...sortedNodes.map(
        (node) =>
          `- node ${node.id} kind=${node.kind} ref=${node.ref ?? "none"} label=${this.line(node.label)} confidence=${node.confidence} evidence-label=${EvidenceLabels.fromConfidenceValue(node.confidence)} unknowns=${this.list(node.unknowns)}`,
      ),
    ]
    for (const path of sortedPaths) {
      const unknowns = path.unknowns.map((unknown) => `${unknown.kind}: ${unknown.detail}`)
      lines.push(
        `- path ${path.id} entry=${path.entry_point_id} status=${path.status} source=${path.source_crossing_id} sink=${path.sink_crossing_id ?? "none"} confidence=${path.confidence} evidence-label=${EvidenceLabels.fromConfidenceValue(path.confidence)} evidence=${path.evidence.join(", ") || "none"} unknowns=${this.list(unknowns)}`,
      )
      path.steps.forEach((step, index) => {
        const node = nodes.get(step.node_id)
        const branch = step.branch.condition ?? step.branch.case ?? step.branch.edge ?? "none"
        const state = step.state === null ? "none" : `${step.state.operation} ${step.state.target}`
        lines.push(
          `  - step ${index + 1} node=${step.node_id} kind=${node?.kind ?? "unknown"} label=${this.line(node?.label ?? "unknown")} branch=${this.line(branch)} state=${this.line(state)}`,
        )
      })
    }
    return lines
  }

  private static data(value: unknown | null): unknown {
    if (!this.isRecord(value)) return value
    return this.isRecord(value["data"]) ? value["data"] : value
  }

  private static line(value: string): string {
    return value.replaceAll(/\s+/g, " ").trim()
  }

  private static list(values: string[]): string {
    return values.length === 0 ? "none" : values.map((value) => this.line(value)).join("; ")
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
