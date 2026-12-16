import { fail, ok, type Result } from "../core/result"
import type { GeneratedConfidence } from "../spec/types"

export const GENERATED_EVIDENCE_LABELS = [
  "observed",
  "static-inferred",
  "unknown",
  "ai-hypothesis",
] as const

export type GeneratedEvidenceLabel = (typeof GENERATED_EVIDENCE_LABELS)[number]

export type GeneratedEvidenceLabelCounts = Record<GeneratedEvidenceLabel, number>

export interface GeneratedEvidenceLabelSummary {
  counts: GeneratedEvidenceLabelCounts
  total: number
}

export class EvidenceLabels {
  static readonly labels = GENERATED_EVIDENCE_LABELS

  static normalize(value: string): Result<GeneratedEvidenceLabel, string> {
    switch (this.token(value)) {
      case "observed":
      case "runtime":
      case "runtime-observed":
      case "observed-in-source":
      case "observed-in-captured-run":
        return ok("observed")
      case "static-inferred":
      case "static":
      case "inferred":
      case "ambiguous":
        return ok("static-inferred")
      case "unknown":
      case "unclear":
      case "unresolved":
        return ok("unknown")
      case "ai-hypothesis":
      case "ai-inferred":
      case "ai-assisted":
      case "hypothesis":
        return ok("ai-hypothesis")
      default:
        return fail(`invalid evidence label: ${value}`)
    }
  }

  static display(label: GeneratedEvidenceLabel): string {
    switch (label) {
      case "observed":
        return "Observed"
      case "static-inferred":
        return "Static-inferred"
      case "unknown":
        return "Unknown"
      case "ai-hypothesis":
        return "AI hypothesis"
    }
  }

  static displayValue(value: string): string {
    const [label, error] = this.normalize(value)
    if (error !== null || label === null) return this.display("unknown")

    return this.display(label)
  }

  static displayConfidence(confidence: string): string {
    return this.display(this.fromConfidenceValue(confidence))
  }

  static fromConfidence(confidence: GeneratedConfidence): GeneratedEvidenceLabel {
    switch (confidence) {
      case "observed":
        return "observed"
      case "inferred":
      case "ambiguous":
        return "static-inferred"
      case "unknown":
        return "unknown"
    }
  }

  static fromConfidenceValue(confidence: string): GeneratedEvidenceLabel {
    switch (confidence.trim().toLowerCase()) {
      case "observed":
        return "observed"
      case "inferred":
      case "ambiguous":
        return "static-inferred"
      case "unknown":
        return "unknown"
      default:
        return "unknown"
    }
  }

  static forFinding(family: string, confidence: string): GeneratedEvidenceLabel {
    if (this.token(family) === "ai-hypothesis") return "ai-hypothesis"

    return this.fromConfidenceValue(confidence)
  }

  static forBoundaryCrossing(basis: string, confidence: string): GeneratedEvidenceLabel {
    const normalizedBasis = this.token(basis)
    if (normalizedBasis === "observed") return "observed"
    if (normalizedBasis === "static-inferred") {
      return this.fromConfidenceValue(confidence) === "unknown" ? "unknown" : "static-inferred"
    }

    return this.fromConfidenceValue(confidence)
  }

  static forFlowEvidence(evidence: string, confidence: string): GeneratedEvidenceLabel {
    switch (this.token(evidence)) {
      case "runtime":
        return "observed"
      case "ai-inferred":
        return "ai-hypothesis"
      case "test":
      case "human-verified":
        return "observed"
      case "static":
        return this.fromConfidenceValue(confidence)
      default:
        return this.fromConfidenceValue(confidence)
    }
  }

  static forUnknown(): GeneratedEvidenceLabel {
    return "unknown"
  }

  static forHypothesis(): GeneratedEvidenceLabel {
    return "ai-hypothesis"
  }

  static forObservation(): GeneratedEvidenceLabel {
    return "observed"
  }

  private static token(value: string): string {
    return value
      .trim()
      .toLowerCase()
      .replaceAll(/[\s_]+/g, "-")
      .replaceAll(/-+/g, "-")
  }
}
