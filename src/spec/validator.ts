import { fail, ok, type Result } from "../core/result"
import { EvidenceLabelValidator } from "../evidence"
import { GeneratedBoundaryValidator } from "./boundary-validator"
import { GeneratedFindingValidator } from "./finding-validator"
import { GeneratedLineageValidator } from "./lineage-validator"
import { GeneratedSpecReferences } from "./references"
import {
  GENERATED_SPEC_VERSION,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "./types"

const CONCEPTUAL_TYPES = new Set([
  "system",
  "subsystem",
  "component",
  "interface",
  "data_store",
  "external_system",
])

export class GeneratedSpecValidator {
  private readonly references = new GeneratedSpecReferences()
  private readonly boundaries = new GeneratedBoundaryValidator()
  private readonly lineage = new GeneratedLineageValidator()
  private readonly findings = new GeneratedFindingValidator()

  check(value: unknown): Result<GeneratedSpec, string> {
    if (!this.isRecord(value)) return fail("generated spec must be an object")
    if (value["version"] !== GENERATED_SPEC_VERSION) {
      return fail(`unsupported generated spec version: ${String(value["version"])}`)
    }
    const spec = value as unknown as GeneratedSpec
    const structure = this.structure(spec)
    if (structure[1] !== null) return fail(structure[1])
    const labels = EvidenceLabelValidator.spec(spec)
    if (labels[1] !== null) return fail(labels[1])
    const approved = this.approved(value)
    if (approved !== null) return fail(`generated spec contains an approved status: ${approved}`)
    const identities = this.identities(spec)
    if (identities[1] !== null) return fail(identities[1])

    return ok(spec)
  }

  checkReferences(spec: GeneratedSpec): Result<GeneratedSpec, string> {
    return this.references.check(spec)
  }

  private structure(spec: GeneratedSpec): Result<true, string> {
    if (!this.isRecord(spec.snapshot)) return fail("generated spec has no snapshot")
    const snapshotError = this.snapshotFields(spec.snapshot)
    if (snapshotError !== null) return fail(snapshotError)
    if (!this.isRecord(spec.project)) return fail("generated spec has no project")
    const projectError = this.projectFields(spec.project)
    if (projectError !== null) return fail(projectError)
    if (!this.isRecord(spec.architecture)) return fail("generated spec has no architecture")
    if (!this.isRecord(spec.implementation)) return fail("generated spec has no implementation")
    if (!this.conceptual(spec.architecture.system, "system")) {
      return fail("generated spec has an invalid system")
    }
    const groups = [
      ["subsystems", "subsystem"],
      ["components", "component"],
      ["interfaces", "interface"],
      ["data_stores", "data_store"],
      ["external_systems", "external_system"],
    ] as const
    for (const [name, type] of groups) {
      if (!Array.isArray(spec.architecture[name])) {
        return fail(`generated architecture has no ${name}`)
      }
      for (const element of spec.architecture[name]) {
        if (!this.conceptual(element, type)) {
          return fail(`generated architecture has an invalid ${name} element`)
        }
      }
    }
    if (!Array.isArray(spec.architecture.relationships)) {
      return fail("generated architecture has no relationships")
    }
    for (const name of [
      "mappings",
      "hypotheses",
      "requirements",
      "behaviors",
      "contracts",
      "verification",
      "flows",
      "findings",
      "evidence",
      "unknowns",
    ] as const) {
      if (!Array.isArray(spec[name])) return fail(`generated spec has no ${name}`)
    }
    if (!Array.isArray(spec.implementation.files)) {
      return fail("generated spec has no implementation files")
    }
    if (!Array.isArray(spec.implementation.symbols)) {
      return fail("generated spec has no implementation symbols")
    }
    const boundaries = this.boundaries.structure(spec.boundaries)
    if (boundaries[1] !== null) return fail(boundaries[1])
    const lineage = this.lineage.structure(spec.lineage)
    if (lineage[1] !== null) return fail(lineage[1])
    const findings = this.findings.structure(spec.findings)
    if (findings[1] !== null) return fail(findings[1])

    return ok(true)
  }

  private snapshotFields(value: GeneratedSpec["snapshot"]): string | null {
    for (const field of ["id", "project_id", "commit", "analyzer", "analyzer_version"] as const) {
      if (!this.nonEmptyString(value[field])) return `generated snapshot has invalid ${field}`
    }
    if (typeof value.dirty !== "boolean") return "generated snapshot has invalid dirty flag"
    if (!Number.isInteger(value.schema_version) || value.schema_version < 1) {
      return "generated snapshot has invalid schema_version"
    }

    return null
  }

  private projectFields(value: GeneratedSpec["project"]): string | null {
    for (const field of ["id", "name", "root", "language"] as const) {
      if (!this.nonEmptyString(value[field])) return `generated project has invalid ${field}`
    }

    return null
  }

  private nonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== ""
  }

  private conceptual(value: GeneratedConceptualElement, expected: string): boolean {
    if (!this.isRecord(value)) return false
    if (value.type !== expected) return false
    if (!CONCEPTUAL_TYPES.has(value.type)) return false
    if (typeof value.label !== "string" || value.label.trim() === "") return false
    if (typeof value.label_role !== "string" || value.label_role.trim() === "") return false
    if (typeof value.label_anchor !== "string" || value.label_anchor.trim() === "") return false
    if (!this.stringArray(value.label_evidence) || value.label_evidence.length === 0) return false

    return true
  }

  private identities(spec: GeneratedSpec): Result<true, string> {
    const ids = [
      spec.architecture.system.id,
      ...spec.architecture.subsystems.map((element) => element.id),
      ...spec.architecture.components.map((element) => element.id),
      ...spec.architecture.interfaces.map((element) => element.id),
      ...spec.architecture.data_stores.map((element) => element.id),
      ...spec.architecture.external_systems.map((element) => element.id),
      ...spec.implementation.files.map((file) => file.id),
      ...spec.implementation.symbols.map((symbol) => symbol.id),
      ...spec.mappings.map((mapping) => mapping.id),
      ...spec.requirements.map((record) => record.id),
      ...spec.behaviors.map((record) => record.id),
      ...spec.behaviors.flatMap((record) => record.nodes.map((node) => node.id)),
      ...spec.contracts.map((record) => record.id),
      ...spec.verification.map((record) => record.id),
      ...spec.boundaries.endpoints.map((endpoint) => endpoint.id),
      ...spec.boundaries.crossings.map((crossing) => crossing.id),
      ...spec.lineage.nodes.map((node) => node.id),
      ...spec.lineage.paths.map((path) => path.id),
      ...spec.hypotheses.map((hypothesis) => hypothesis.id),
      ...spec.findings.map((finding) => finding.id),
      ...spec.evidence.map((item) => item.id),
      ...spec.unknowns.map((unknown) => unknown.id),
    ]
    if (ids.some((id) => typeof id !== "string" || id.trim() === "")) {
      return fail("generated spec has an empty identity")
    }
    if (new Set(ids).size !== ids.length) return fail("generated spec has duplicate identities")

    return ok(true)
  }

  private approved(value: unknown): string | null {
    const pending: unknown[] = [value]
    for (let index = 0; index < pending.length; index++) {
      const current = pending[index]
      if (Array.isArray(current)) {
        pending.push(...current)
        continue
      }
      if (!this.isRecord(current)) continue
      if (current["status"] === "approved") {
        return typeof current["id"] === "string" ? current["id"] : "record"
      }
      pending.push(...Object.values(current))
    }

    return null
  }

  private stringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string")
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
