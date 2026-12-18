import type {
  GeneratedBoundaries,
  GeneratedFinding,
  GeneratedLineage,
  GeneratedSpec,
  GeneratedUnknown,
} from "../spec"
import { GeneratedSpecIdentity } from "../spec"

export interface GeneratedUnknownInput {
  findings: GeneratedFinding[]
  flows: GeneratedSpec["flows"]
  architecture: GeneratedSpec["architecture"]
  boundaries: GeneratedBoundaries
  lineage: GeneratedLineage
  behaviors: GeneratedSpec["behaviors"]
  requirements: GeneratedSpec["requirements"]
  contracts?: GeneratedSpec["contracts"]
}

export class GeneratedUnknownFactory {
  static build(input: GeneratedUnknownInput): GeneratedUnknown[] {
    const values = new Map<string, GeneratedUnknown>()
    const add = (source: string, reason: string): void => {
      const id = GeneratedSpecIdentity.unknown(`${source}:${reason}`)
      values.set(id, { id, reason, source, confidence: "unknown" })
    }
    input.findings
      .filter((finding) => finding.rule_id === "IR-UNRESOLVED-CALL")
      .forEach((finding) => {
        const source = finding.evidence[0]?.ref ?? finding.affected_ids[0] ?? ""
        add(source, finding.title)
      })
    input.findings.forEach((finding) =>
      finding.unknowns.forEach((reason) => add(finding.id, reason)),
    )
    input.flows.forEach((flow) => {
      flow.unknowns.forEach((reason) => add(flow.id, reason))
      flow.limitsReached.forEach((limit) => add(flow.id, `traversal limit reached: ${limit}`))
    })
    const elements = [
      input.architecture.system,
      ...input.architecture.subsystems,
      ...input.architecture.components,
      ...input.architecture.interfaces,
      ...input.architecture.data_stores,
      ...input.architecture.external_systems,
    ]
    elements.forEach((element) => element.unknowns.forEach((reason) => add(element.id, reason)))
    input.requirements.forEach((record) =>
      record.unknowns.forEach((reason) => add(record.id, reason)),
    )
    input.behaviors.forEach((behavior) =>
      behavior.unknowns.forEach((reason) => add(behavior.id, reason)),
    )
    input.boundaries.endpoints.forEach((endpoint) =>
      endpoint.unknowns.forEach((reason) => add(endpoint.id, reason)),
    )
    input.boundaries.crossings.forEach((crossing) =>
      crossing.unknowns.forEach((reason) => add(crossing.id, reason)),
    )
    input.lineage.nodes.forEach((node) => node.unknowns.forEach((reason) => add(node.id, reason)))
    input.lineage.paths.forEach((path) =>
      path.unknowns.forEach((unknown) => add(path.id, `${unknown.kind}: ${unknown.detail}`)),
    )
    const contracts = input.contracts ?? []
    contracts.forEach((contract) =>
      (contract.unknowns ?? []).forEach((reason) => add(contract.id, reason)),
    )

    return [...values.values()].sort((left, right) => left.id.localeCompare(right.id))
  }
}
