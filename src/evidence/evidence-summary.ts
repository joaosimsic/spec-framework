import { fail, ok, type Result } from "../core/result"
import type { GeneratedSpec } from "../spec/types"
import {
  EvidenceLabels,
  GENERATED_EVIDENCE_LABELS,
  type GeneratedEvidenceLabel,
  type GeneratedEvidenceLabelCounts,
  type GeneratedEvidenceLabelSummary,
} from "./evidence-labels"

export class EvidenceLabelSummaryFactory {
  static emptyCounts(): GeneratedEvidenceLabelCounts {
    return {
      observed: 0,
      "static-inferred": 0,
      unknown: 0,
      "ai-hypothesis": 0,
    }
  }

  static summarize(spec: GeneratedSpec): GeneratedEvidenceLabelSummary {
    const counts = this.emptyCounts()
    const add = (label: GeneratedEvidenceLabel): void => {
      counts[label] += 1
    }
    const elements = [
      spec.architecture.system,
      ...spec.architecture.subsystems,
      ...spec.architecture.components,
      ...spec.architecture.interfaces,
      ...spec.architecture.data_stores,
      ...spec.architecture.external_systems,
    ]
    elements.forEach((element) => add(EvidenceLabels.fromConfidence(element.confidence)))
    spec.architecture.relationships.forEach((relationship) =>
      add(EvidenceLabels.fromConfidence(relationship.confidence)),
    )
    spec.mappings.forEach((mapping) => add(EvidenceLabels.fromConfidence(mapping.confidence)))
    spec.requirements.forEach((record) => add(EvidenceLabels.fromConfidence(record.confidence)))
    spec.behaviors.forEach((behavior) => add(EvidenceLabels.fromConfidence(behavior.confidence)))
    spec.contracts.forEach((record) => add(EvidenceLabels.fromConfidence(record.confidence)))
    spec.verification.forEach((record) => add(EvidenceLabels.fromConfidence(record.confidence)))
    spec.flows.forEach((flow) =>
      add(EvidenceLabels.forFlowEvidence(flow.evidence, flow.confidence)),
    )
    spec.boundaries.endpoints.forEach((endpoint) =>
      add(EvidenceLabels.fromConfidence(endpoint.confidence)),
    )
    spec.boundaries.crossings.forEach((crossing) =>
      add(EvidenceLabels.forBoundaryCrossing(crossing.basis, crossing.confidence)),
    )
    spec.lineage.nodes.forEach((node) => add(EvidenceLabels.fromConfidence(node.confidence)))
    spec.lineage.paths.forEach((path) => add(EvidenceLabels.fromConfidence(path.confidence)))
    spec.findings.forEach((finding) =>
      add(EvidenceLabels.forFinding(finding.family, finding.confidence)),
    )
    spec.hypotheses.forEach(() => add(EvidenceLabels.forHypothesis()))
    spec.unknowns.forEach(() => add(EvidenceLabels.forUnknown()))

    return {
      counts,
      total: GENERATED_EVIDENCE_LABELS.reduce((sum, label) => sum + counts[label], 0),
    }
  }

  static lines(summary: GeneratedEvidenceLabelSummary): string[] {
    return [
      `- observed: ${summary.counts.observed}`,
      `- static-inferred: ${summary.counts["static-inferred"]}`,
      `- unknown: ${summary.counts.unknown}`,
      `- AI hypothesis: ${summary.counts["ai-hypothesis"]}`,
      `- total: ${summary.total}`,
    ]
  }

  static parse(value: unknown): Result<GeneratedEvidenceLabelSummary, string> {
    if (!this.isRecord(value)) return fail("evidence label summary must be an object")
    const countsValue = value["counts"]
    if (!this.isRecord(countsValue)) return fail("evidence label summary has no counts")
    const counts = this.emptyCounts()
    for (const label of GENERATED_EVIDENCE_LABELS) {
      const count = countsValue[label]
      if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
        return fail(`evidence label summary has invalid ${label} count`)
      }
      counts[label] = count
    }
    const total = value["total"]
    if (typeof total !== "number" || !Number.isInteger(total) || total < 0) {
      return fail("evidence label summary has invalid total")
    }
    const sum = GENERATED_EVIDENCE_LABELS.reduce((current, label) => current + counts[label], 0)
    if (sum !== total) return fail("evidence label summary total does not match counts")

    return ok({ counts, total })
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
