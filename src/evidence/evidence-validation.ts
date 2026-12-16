import { fail, ok, type Result } from "../core/result"
import type { GeneratedSpec } from "../spec/types"

const CONFIDENCE = new Set(["observed", "inferred", "ambiguous", "unknown"])
const BASES = new Set(["static-inferred", "observed"])
const FLOW_EVIDENCE = new Set(["static", "runtime", "test", "ai_inferred", "human_verified"])
const FAMILIES = new Set(["deterministic", "ai_hypothesis"])

export class EvidenceLabelValidator {
  static spec(spec: GeneratedSpec): Result<true, string> {
    const elements = [
      ["system", spec.architecture.system],
      ...spec.architecture.subsystems.map((element) => ["subsystem", element] as const),
      ...spec.architecture.components.map((element) => ["component", element] as const),
      ...spec.architecture.interfaces.map((element) => ["interface", element] as const),
      ...spec.architecture.data_stores.map((element) => ["data_store", element] as const),
      ...spec.architecture.external_systems.map((element) => ["external_system", element] as const),
    ] as const
    for (const [kind, element] of elements) {
      const error = this.confidenceError(element.confidence, `${kind} ${element.id}`)
      if (error !== null) return fail(error)
    }
    const collections = [
      ["relationship", spec.architecture.relationships],
      ["mapping", spec.mappings],
      ["behavior record", spec.requirements],
      ["behavior contract", spec.behaviors],
      ["contract record", spec.contracts],
      ["verification record", spec.verification],
      ["boundary endpoint", spec.boundaries.endpoints],
      ["lineage node", spec.lineage.nodes],
      ["lineage path", spec.lineage.paths],
      ["finding", spec.findings],
      ["unknown record", spec.unknowns],
    ] as const
    for (const [label, records] of collections) {
      for (const record of records) {
        const error = this.confidenceError(record.confidence, `${label} ${record.id}`)
        if (error !== null) return fail(error)
      }
    }
    for (const crossing of spec.boundaries.crossings) {
      const confidenceError = this.confidenceError(
        crossing.confidence,
        `boundary crossing ${crossing.id}`,
      )
      if (confidenceError !== null) return fail(confidenceError)
      if (!BASES.has(String(crossing.basis))) {
        return fail(`boundary crossing ${crossing.id} has invalid basis`)
      }
    }
    for (const finding of spec.findings) {
      if (!FAMILIES.has(String(finding.family))) {
        return fail(`finding ${finding.id} has invalid family`)
      }
    }
    for (const flow of spec.flows) {
      const flowLabel = typeof flow.id === "string" && flow.id.trim() !== "" ? flow.id : "flow"
      const confidenceError = this.confidenceError(flow.confidence, `flow ${flowLabel}`)
      if (confidenceError !== null) return fail(confidenceError)
      if (!FLOW_EVIDENCE.has(String(flow.evidence))) {
        return fail(`flow ${flowLabel} has invalid evidence basis`)
      }
    }

    return ok(true)
  }

  private static confidenceError(value: unknown, subject: string): string | null {
    if (typeof value !== "string" || !CONFIDENCE.has(value)) {
      return `${subject} has invalid evidence confidence`
    }

    return null
  }
}
