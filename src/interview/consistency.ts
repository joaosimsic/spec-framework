import { GENERATED_RELATIONSHIP_TYPES, type GeneratedSpec } from "../spec"
import { fail, ok, type Result } from "../core/result"
import type { InterviewAnswer } from "./types"

export const INTERVIEW_CLAIM_KEYS = [
  "system.label",
  "system.confidence",
  "elements.total",
  "subsystems.count",
  "components.count",
  "interfaces.count",
  "data_stores.count",
  "external_systems.count",
  "relationships.total",
  ...GENERATED_RELATIONSHIP_TYPES.map((type) => `relationships.${type}`),
  "flows.total",
  "flows.steps",
  "flows.with_reads",
  "flows.with_writes",
  "contracts.total",
  "behaviors.total",
  "findings.total",
  "findings.open",
  "findings.warning",
  "unknowns.total",
  "coverage.mapped",
  "coverage.partial",
  "coverage.unmapped",
  "coverage.unassigned",
  "coverage.stale",
  "coverage.ambiguous",
  "coverage.entry_points_without_sinks",
  "coverage.behavior_without_implementation",
  "coverage.external_systems",
  "implementation.files",
  "implementation.symbols",
  "mappings.total",
] as const

export const INTERVIEW_REQUIRED_CLAIMS: Record<string, readonly string[]> = {
  purpose: ["system.label", "system.confidence", "elements.total"],
  composition: ["subsystems.count", "components.count", "interfaces.count"],
  responsibilities: ["components.count", "interfaces.count"],
  interactions: ["relationships.total"],
  boundaries: ["data_stores.count", "external_systems.count", "unknowns.total"],
}

const KNOWN_CLAIMS = new Set(INTERVIEW_CLAIM_KEYS)

export class InterviewConsistency {
  static verify(answers: InterviewAnswer[], spec: GeneratedSpec): Result<true, string> {
    const expected = this.expected(spec)
    const firstValue = new Map<string, { value: string; question: string }>()
    const errors: string[] = []
    for (const answer of answers) {
      const cited = new Set(answer.evidence_sections ?? [])
      const claims = answer.claims ?? []
      for (const claim of claims) {
        if (!KNOWN_CLAIMS.has(claim.key)) {
          errors.push(`${answer.question_id} uses unknown claim key ${claim.key}`)
          continue
        }
        if (!cited.has(claim.section_id)) {
          errors.push(`${answer.question_id} claim ${claim.key} cites an uncited section`)
        }
        const canonical = expected.get(claim.key)
        if (canonical !== claim.value) {
          errors.push(
            `${answer.question_id} claim ${claim.key} is ${claim.value}, expected ${canonical ?? "unknown"}`,
          )
        }
        const previous = firstValue.get(claim.key)
        if (previous !== undefined && previous.value !== claim.value) {
          errors.push(
            `${answer.question_id} claim ${claim.key} conflicts with ${previous.question}`,
          )
        } else if (previous === undefined) {
          firstValue.set(claim.key, { value: claim.value, question: answer.question_id })
        }
      }
      if (answer.answerable_from_output) {
        for (const key of INTERVIEW_REQUIRED_CLAIMS[answer.question_id] ?? []) {
          if (!claims.some((claim) => claim.key === key)) {
            errors.push(`${answer.question_id} is missing required claim ${key}`)
          }
        }
      }
    }
    return errors.length === 0 ? ok(true) : fail(errors.join("; "))
  }

  static expected(spec: GeneratedSpec): Map<string, string> {
    const architecture = spec.architecture
    const relationships = new Map<string, number>(
      GENERATED_RELATIONSHIP_TYPES.map((type) => [type, 0]),
    )
    for (const relationship of architecture.relationships) {
      relationships.set(relationship.type, (relationships.get(relationship.type) ?? 0) + 1)
    }
    const totalElements =
      1 +
      architecture.subsystems.length +
      architecture.components.length +
      architecture.interfaces.length +
      architecture.data_stores.length +
      architecture.external_systems.length
    const values = new Map<string, string>([
      ["system.label", architecture.system.label],
      ["system.confidence", architecture.system.confidence],
      ["elements.total", String(totalElements)],
      ["subsystems.count", String(architecture.subsystems.length)],
      ["components.count", String(architecture.components.length)],
      ["interfaces.count", String(architecture.interfaces.length)],
      ["data_stores.count", String(architecture.data_stores.length)],
      ["external_systems.count", String(architecture.external_systems.length)],
      ["relationships.total", String(architecture.relationships.length)],
      ["flows.total", String(spec.flows.length)],
      ["flows.steps", String(spec.flows.reduce((total, flow) => total + flow.steps.length, 0))],
      ["flows.with_reads", String(spec.flows.filter((flow) => flow.sources.length > 0).length)],
      ["flows.with_writes", String(spec.flows.filter((flow) => flow.sinks.length > 0).length)],
      ["contracts.total", String(spec.contracts.length)],
      ["behaviors.total", String(spec.behaviors.length)],
      ["findings.total", String(spec.findings.length)],
      ["findings.open", String(spec.findings.filter((item) => item.status === "open").length)],
      [
        "findings.warning",
        String(spec.findings.filter((item) => item.severity === "warning").length),
      ],
      ["unknowns.total", String(spec.unknowns.length)],
      ["coverage.mapped", String(architecture.coverage.mapped.length)],
      ["coverage.partial", String(architecture.coverage.partial.length)],
      ["coverage.unmapped", String(architecture.coverage.unmapped.length)],
      ["coverage.unassigned", String(architecture.coverage.unassigned.length)],
      ["coverage.stale", String(architecture.coverage.stale.length)],
      ["coverage.ambiguous", String(architecture.coverage.ambiguous.length)],
      [
        "coverage.entry_points_without_sinks",
        String(architecture.coverage.entry_points_without_sinks.length),
      ],
      [
        "coverage.behavior_without_implementation",
        String(architecture.coverage.behavior_without_implementation.length),
      ],
      ["coverage.external_systems", String(architecture.coverage.external_systems.length)],
      ["implementation.files", String(spec.implementation.files.length)],
      ["implementation.symbols", String(spec.implementation.symbols.length)],
      ["mappings.total", String(spec.mappings.length)],
    ])
    for (const [type, count] of relationships) values.set(`relationships.${type}`, String(count))
    return values
  }
}
