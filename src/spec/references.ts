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
    const boundaryError = this.boundaryError(spec, conceptual, implementation, evidence)
    if (boundaryError !== null) return fail(boundaryError)
    const lineageError = this.lineageError(spec, implementation, evidence)
    if (lineageError !== null) return fail(lineageError)
    const findingError = this.findingError(spec, conceptual, implementation, evidence)
    if (findingError !== null) return fail(findingError)

    return ok(spec)
  }

  private findingError(
    spec: GeneratedSpec,
    conceptual: Set<string>,
    implementation: Set<string>,
    evidence: Set<string>,
  ): string | null {
    const entryPoints = new Set([
      ...spec.requirements.flatMap((record) =>
        record.entry_point === null ? [] : [record.entry_point],
      ),
      ...spec.flows.map((flow) => flow.entryPointId),
    ])
    const lineagePaths = new Set(spec.lineage.paths.map((path) => path.id))
    const deterministicFindings = new Set(
      spec.findings
        .filter((finding) => finding.family === "deterministic")
        .map((finding) => finding.id),
    )
    const known = new Set([
      ...conceptual,
      ...implementation,
      ...entryPoints,
      ...evidence,
      ...lineagePaths,
      ...deterministicFindings,
      ...spec.architecture.relationships.map((relationship) => relationship.id),
      ...spec.mappings.map((mapping) => mapping.id),
      ...spec.hypotheses.map((hypothesis) => hypothesis.id),
      ...spec.requirements.map((record) => record.id),
      ...spec.behaviors.map((behavior) => behavior.id),
      ...spec.behaviors.flatMap((behavior) => behavior.nodes.map((node) => node.id)),
      ...spec.contracts.map((record) => record.id),
      ...spec.verification.map((record) => record.id),
      ...spec.flows.map((flow) => flow.id),
      ...spec.boundaries.endpoints.map((endpoint) => endpoint.id),
      ...spec.boundaries.crossings.map((crossing) => crossing.id),
      ...spec.lineage.nodes.map((node) => node.id),
      ...spec.unknowns.map((unknown) => unknown.id),
    ])
    for (const finding of spec.findings) {
      const scope = finding.scope
      if (scope.entry_point_id !== null && !entryPoints.has(scope.entry_point_id)) {
        return `finding ${finding.id} references missing entry point ${scope.entry_point_id}`
      }
      if (scope.component_id !== null && !conceptual.has(scope.component_id)) {
        return `finding ${finding.id} references missing component ${scope.component_id}`
      }
      if (scope.symbol_id !== null && !implementation.has(scope.symbol_id)) {
        return `finding ${finding.id} references missing symbol ${scope.symbol_id}`
      }
      if (scope.lineage_path_id !== null && !lineagePaths.has(scope.lineage_path_id)) {
        return `finding ${finding.id} references missing lineage path ${scope.lineage_path_id}`
      }
      for (const id of finding.affected_ids) {
        if (!known.has(id)) return `finding ${finding.id} references missing identity ${id}`
      }
      for (const item of finding.evidence) {
        if (item.ref !== null && !known.has(item.ref)) {
          return `finding ${finding.id} references missing evidence identity ${item.ref}`
        }
        if (item.anchor !== null && item.anchor.file.trim() === "") {
          return `finding ${finding.id} has an empty evidence anchor`
        }
      }
    }

    return null
  }

  private lineageError(
    spec: GeneratedSpec,
    implementation: Set<string>,
    evidence: Set<string>,
  ): string | null {
    const crossings = new Map(spec.boundaries.crossings.map((crossing) => [crossing.id, crossing]))
    const nodes = new Map(spec.lineage.nodes.map((node) => [node.id, node]))
    const entryPoints = new Set([
      ...spec.requirements.flatMap((record) =>
        record.entry_point === null ? [] : [record.entry_point],
      ),
      ...spec.flows.map((flow) => flow.entryPointId),
    ])
    const knownRefs = new Set([
      ...spec.boundaries.endpoints.map((endpoint) => endpoint.id),
      ...spec.boundaries.crossings.map((crossing) => crossing.id),
      ...spec.behaviors.map((behavior) => behavior.id),
      ...spec.behaviors.flatMap((behavior) => behavior.nodes.map((node) => node.id)),
      ...implementation,
      ...entryPoints,
    ])
    for (const node of spec.lineage.nodes) {
      if (node.ref !== null && !knownRefs.has(node.ref)) {
        return `lineage node ${node.id} references missing identity ${node.ref}`
      }
      if (node.evidence.some((reference) => !evidence.has(reference))) {
        return `lineage node ${node.id} references missing evidence`
      }
    }
    for (const path of spec.lineage.paths) {
      if (!entryPoints.has(path.entry_point_id)) {
        return `lineage path ${path.id} references missing entry point ${path.entry_point_id}`
      }
      const source = crossings.get(path.source_crossing_id)
      if (source === undefined || source.role !== "source") {
        return `lineage path ${path.id} references missing source crossing`
      }
      if (path.sink_crossing_id !== null) {
        const sink = crossings.get(path.sink_crossing_id)
        if (sink === undefined || sink.role !== "sink") {
          return `lineage path ${path.id} references missing sink crossing`
        }
      }
      for (const step of path.steps) {
        if (!nodes.has(step.node_id)) {
          return `lineage path ${path.id} references missing node ${step.node_id}`
        }
        if (step.state?.ref !== null && step.state?.ref !== undefined) {
          if (!implementation.has(step.state.ref)) {
            return `lineage path ${path.id} references missing state identity`
          }
        }
      }
      for (const unknown of path.unknowns) {
        if (unknown.node_id !== null && !nodes.has(unknown.node_id)) {
          return `lineage path ${path.id} references missing unknown node`
        }
      }
      if (
        path.evidence.some((reference) => !knownRefs.has(reference) && !evidence.has(reference))
      ) {
        return `lineage path ${path.id} references missing evidence`
      }
    }

    return null
  }

  private boundaryError(
    spec: GeneratedSpec,
    conceptual: Set<string>,
    implementation: Set<string>,
    evidence: Set<string>,
  ): string | null {
    const endpoints = new Map(spec.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint]))
    const known = new Set([
      ...conceptual,
      ...implementation,
      ...evidence,
      ...endpoints.keys(),
      ...spec.boundaries.crossings.map((crossing) => crossing.id),
      ...spec.requirements.flatMap((record) =>
        record.entry_point === null ? [] : [record.entry_point],
      ),
      ...spec.flows.map((flow) => flow.entryPointId),
    ])
    for (const endpoint of spec.boundaries.endpoints) {
      if (endpoint.evidence.some((reference) => !this.referenceExists(reference, known))) {
        return `boundary endpoint ${endpoint.id} references missing evidence`
      }
    }
    for (const crossing of spec.boundaries.crossings) {
      const endpoint = endpoints.get(crossing.endpoint_id)
      if (endpoint === undefined) {
        return `boundary crossing ${crossing.id} references missing endpoint ${crossing.endpoint_id}`
      }
      if (!endpoint.roles.includes(crossing.role)) {
        return `boundary crossing ${crossing.id} role is missing on endpoint ${endpoint.id}`
      }
      if (crossing.owner.component_id !== null && !conceptual.has(crossing.owner.component_id)) {
        return `boundary crossing ${crossing.id} references missing component ${crossing.owner.component_id}`
      }
      if (crossing.owner.symbol_id !== null && !implementation.has(crossing.owner.symbol_id)) {
        return `boundary crossing ${crossing.id} references missing symbol ${crossing.owner.symbol_id}`
      }
      if (crossing.owner.interface_id !== null && !conceptual.has(crossing.owner.interface_id)) {
        return `boundary crossing ${crossing.id} references missing interface ${crossing.owner.interface_id}`
      }
      if (crossing.evidence.some((reference) => !this.referenceExists(reference, known))) {
        return `boundary crossing ${crossing.id} references missing evidence`
      }
    }

    return null
  }

  private referenceExists(reference: string, known: Set<string>): boolean {
    if (known.has(reference)) return true
    const anchor = reference.split("#")[0] ?? ""

    return known.has(anchor)
  }
}

function behaviorNodeIds(record: GeneratedSpec["behaviors"][number]): Set<string> {
  return new Set(record.nodes.map((node) => node.id))
}
