import { fail, ok, type Result } from "../core/result"
import type { GeneratedSpec } from "./types"

export class GeneratedSpecReferences {
  check(spec: GeneratedSpec): Result<GeneratedSpec, string> {
    const conceptual = new Set([
      spec.architecture.system.id,
      ...spec.architecture.subsystems.map((element) => element.id),
      ...spec.architecture.components.map((element) => element.id),
      ...spec.architecture.interfaces.map((element) => element.id),
      ...spec.architecture.data_stores.map((element) => element.id),
      ...spec.architecture.external_systems.map((element) => element.id),
    ])
    const implementation = new Set([
      ...spec.implementation.files.map((file) => file.id),
      ...spec.implementation.symbols.map((symbol) => symbol.id),
    ])
    const evidence = new Set(spec.evidence.map((item) => item.id))
    const files = new Set(spec.implementation.files.map((file) => file.id))
    const symbolError = spec.implementation.symbols.find((symbol) => !files.has(symbol.file_id))
    if (symbolError !== undefined) {
      return fail(`symbol ${symbolError.id} references missing file ${symbolError.file_id}`)
    }
    const mappingError = spec.mappings.find(
      (mapping) =>
        !conceptual.has(mapping.conceptual_id) || !implementation.has(mapping.implementation_id),
    )
    if (mappingError !== undefined) {
      return fail(`mapping ${mappingError.id} references a missing identity`)
    }
    const relationshipError = spec.architecture.relationships.find(
      (relationship) =>
        !conceptual.has(relationship.source_id) || !conceptual.has(relationship.target_id),
    )
    if (relationshipError !== undefined) {
      return fail(`relationship ${relationshipError.id} references a missing identity`)
    }
    const requirementError = spec.requirements.find(
      (record) =>
        (record.component !== null && !conceptual.has(record.component)) ||
        record.evidence.some((id) => !evidence.has(id)),
    )
    if (requirementError !== undefined) {
      return fail(`behavior record ${requirementError.id} references a missing identity`)
    }
    const entryPoints = new Set([
      ...spec.requirements.flatMap((record) =>
        record.entry_point === null ? [] : [record.entry_point],
      ),
      ...spec.flows.map((flow) => flow.entryPointId),
    ])
    const behaviorError = spec.behaviors.find(
      (record) =>
        !implementation.has(record.symbol_id) ||
        (record.owner !== null && !conceptual.has(record.owner)) ||
        record.entry_points.some((id) => !entryPoints.has(id)) ||
        record.evidence.some((id) => !evidence.has(id)) ||
        record.nodes.some(
          (node) =>
            !behaviorNodeIds(record).has(node.id) ||
            (node.text !== null &&
              (node.text.anchor.file.trim() === "" || node.text.fingerprint.trim() === "")),
        ) ||
        record.edges.some(
          (edge) =>
            !behaviorNodeIds(record).has(edge.source_id) ||
            !behaviorNodeIds(record).has(edge.target_id),
        ),
    )
    if (behaviorError !== undefined) {
      return fail(`behavior record ${behaviorError.id} references a missing identity`)
    }
    const contractError = spec.contracts.find((record) =>
      record.evidence.some((id) => !evidence.has(id)),
    )
    if (contractError !== undefined) {
      return fail(`contract record ${contractError.id} references missing evidence`)
    }
    const verificationError = spec.verification.find((record) =>
      record.evidence.some((id) => !evidence.has(id)),
    )
    if (verificationError !== undefined) {
      return fail(`verification record ${verificationError.id} references missing evidence`)
    }
    const hypothesisError = spec.hypotheses.find(
      (hypothesis) => !conceptual.has(hypothesis.conceptual_id),
    )
    if (hypothesisError !== undefined) {
      return fail(`hypothesis ${hypothesisError.id} references a missing identity`)
    }
    const findingError = spec.findings.find((finding) =>
      finding.affectedElements.some((id) => !conceptual.has(id) && !implementation.has(id)),
    )
    if (findingError !== undefined) {
      return fail(`finding ${findingError.id} references a missing identity`)
    }

    return ok(spec)
  }
}

function behaviorNodeIds(record: GeneratedSpec["behaviors"][number]): Set<string> {
  return new Set(record.nodes.map((node) => node.id))
}
