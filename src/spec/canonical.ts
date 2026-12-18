import type { IrFinding, IrFlow } from "../analysis/ir"
import type { GeneratedBoundaries } from "./boundaries"
import type { GeneratedLineage } from "./lineage"
import type {
  GeneratedArchitecture,
  GeneratedConceptualElement,
  GeneratedCoverage,
  GeneratedDataAccess,
  GeneratedImplementation,
  GeneratedSpec,
} from "./types"

export class GeneratedSpecOrder {
  static apply(spec: GeneratedSpec): GeneratedSpec {
    return {
      ...spec,
      architecture: this.architecture(spec.architecture),
      boundaries: this.boundaries(spec.boundaries),
      lineage: this.lineage(spec.lineage),
      implementation: this.implementation(spec.implementation),
      mappings: this.byId(spec.mappings),
      hypotheses: this.byId(spec.hypotheses).map((hypothesis) => ({
        ...hypothesis,
        evidence: [...hypothesis.evidence].sort((left, right) =>
          this.compare(
            `${left.element_id}\u0000${left.file_path}\u0000${left.line}`,
            `${right.element_id}\u0000${right.file_path}\u0000${right.line}`,
          ),
        ),
        input_hashes: this.strings(hypothesis.input_hashes),
      })),
      requirements: this.byId(spec.requirements).map((record) => ({
        ...record,
        evidence: this.strings(record.evidence),
        unknowns: this.strings(record.unknowns),
      })),
      behaviors: this.behaviors(spec.behaviors),
      contracts: this.byId(spec.contracts).map((record) => ({
        ...record,
        evidence: this.strings(record.evidence),
        surface: this.strings(record.surface),
        ...(record.unknowns === undefined ? {} : { unknowns: this.strings(record.unknowns) }),
      })),
      verification: this.byId(spec.verification).map((record) => ({
        ...record,
        evidence: this.strings(record.evidence),
      })),
      flows: this.byId(spec.flows).map((flow) => this.flow(flow)),
      findings: this.findings(spec.findings),
      evidence: this.byId(spec.evidence),
      unknowns: this.byId(spec.unknowns),
    }
  }

  static findings(values: IrFinding[]): IrFinding[] {
    return this.byId(values).map((finding) => this.finding(finding))
  }

  private static architecture(architecture: GeneratedArchitecture): GeneratedArchitecture {
    return {
      system: this.element(architecture.system),
      subsystems: this.elements(architecture.subsystems),
      components: this.elements(architecture.components),
      interfaces: this.elements(architecture.interfaces),
      data_stores: this.elements(architecture.data_stores),
      external_systems: this.elements(architecture.external_systems),
      relationships: this.relationships(architecture.relationships),
      coverage: this.coverage(architecture.coverage),
    }
  }

  private static relationships(
    values: GeneratedArchitecture["relationships"],
  ): GeneratedArchitecture["relationships"] {
    return this.byId(values).map((relationship) => ({
      ...relationship,
      evidence: [...relationship.evidence].sort((left, right) =>
        this.compare(
          `${left.file}\u0000${left.line}\u0000${left.kind}\u0000${left.reference}`,
          `${right.file}\u0000${right.line}\u0000${right.kind}\u0000${right.reference}`,
        ),
      ),
    }))
  }

  private static boundaries(boundaries: GeneratedBoundaries): GeneratedBoundaries {
    return {
      endpoints: this.byId(boundaries.endpoints).map((endpoint) => ({
        ...endpoint,
        target: { ...endpoint.target },
        roles: this.roles(endpoint.roles),
        evidence: this.strings(endpoint.evidence),
        unknowns: this.strings(endpoint.unknowns),
      })),
      crossings: this.byId(boundaries.crossings).map((crossing) => ({
        ...crossing,
        owner: { ...crossing.owner },
        evidence: this.strings(crossing.evidence),
        unknowns: this.strings(crossing.unknowns),
      })),
    }
  }

  private static roles(
    values: GeneratedBoundaries["endpoints"][number]["roles"],
  ): GeneratedBoundaries["endpoints"][number]["roles"] {
    const unique = new Set(values)
    return (["source", "sink"] as const).filter((role) => unique.has(role))
  }

  private static lineage(lineage: GeneratedLineage): GeneratedLineage {
    return {
      nodes: this.byId(lineage.nodes).map((node) => ({
        ...node,
        evidence: this.strings(node.evidence),
        unknowns: this.strings(node.unknowns),
      })),
      paths: this.byId(lineage.paths).map((path) => ({
        ...path,
        steps: path.steps.map((step) => ({
          ...step,
          branch: { ...step.branch },
          state: step.state === null ? null : { ...step.state },
        })),
        unknowns: [...path.unknowns].sort((left, right) =>
          this.compare(
            `${left.kind}\u0000${left.node_id ?? ""}\u0000${left.detail}`,
            `${right.kind}\u0000${right.node_id ?? ""}\u0000${right.detail}`,
          ),
        ),
        evidence: this.strings(path.evidence),
      })),
    }
  }

  private static coverage(coverage: GeneratedCoverage): GeneratedCoverage {
    return {
      mapped: this.strings(coverage.mapped),
      partial: this.strings(coverage.partial),
      unmapped: this.strings(coverage.unmapped),
      unassigned: this.strings(coverage.unassigned),
      stale: this.strings(coverage.stale),
      ambiguous: this.strings(coverage.ambiguous),
      entry_points_without_sinks: this.strings(coverage.entry_points_without_sinks),
      behavior_without_implementation: this.strings(coverage.behavior_without_implementation),
      external_systems: this.strings(coverage.external_systems),
    }
  }

  private static elements(values: GeneratedConceptualElement[]): GeneratedConceptualElement[] {
    return this.byId(values).map((element) => this.element(element))
  }

  private static element(element: GeneratedConceptualElement): GeneratedConceptualElement {
    return {
      ...element,
      label_evidence: this.strings(element.label_evidence),
      evidence: this.strings(element.evidence),
      entry_points: this.strings(element.entry_points),
      public_surface: this.strings(element.public_surface),
      data_access: this.dataAccess(element.data_access),
      tests: this.strings(element.tests),
      unknowns: this.strings(element.unknowns),
    }
  }

  private static dataAccess(values: GeneratedDataAccess[]): GeneratedDataAccess[] {
    return [...values]
      .sort((left, right) =>
        this.compare(
          `${left.kind}\u0000${left.channel}\u0000${left.target}\u0000${left.source ?? ""}\u0000${left.line ?? 0}`,
          `${right.kind}\u0000${right.channel}\u0000${right.target}\u0000${right.source ?? ""}\u0000${right.line ?? 0}`,
        ),
      )
      .map((access) => ({
        ...access,
        evidence: this.strings(access.evidence),
      }))
  }

  private static implementation(value: GeneratedImplementation): GeneratedImplementation {
    return {
      files: this.byId(value.files),
      symbols: this.byId(value.symbols),
    }
  }

  private static flow(flow: IrFlow): IrFlow {
    return {
      ...flow,
      steps: flow.steps.map((step) => ({ ...step })),
      ...(flow.paths === undefined
        ? {}
        : {
            paths: [...flow.paths]
              .sort((left, right) => left.id.localeCompare(right.id))
              .map((path) => ({
                ...path,
                steps: path.steps.map((step) => ({ ...step })),
              })),
          }),
      sources: [...flow.sources].sort((left, right) =>
        this.compare(
          `${left.nodeId}\u0000${left.channel}\u0000${left.source}\u0000${left.line}`,
          `${right.nodeId}\u0000${right.channel}\u0000${right.source}\u0000${right.line}`,
        ),
      ),
      sinks: [...flow.sinks].sort((left, right) =>
        this.compare(
          `${left.nodeId}\u0000${left.channel}\u0000${left.source}\u0000${left.line}`,
          `${right.nodeId}\u0000${right.channel}\u0000${right.source}\u0000${right.line}`,
        ),
      ),
      returns: this.strings(flow.returns),
      errors: this.strings(flow.errors),
      unknowns: this.strings(flow.unknowns),
      limitsReached: this.strings(flow.limitsReached),
    }
  }

  private static behaviors(values: GeneratedSpec["behaviors"]): GeneratedSpec["behaviors"] {
    return this.byId(values).map((behavior) => ({
      ...behavior,
      entry_points: this.strings(behavior.entry_points),
      parameters: behavior.parameters.map((parameter) => ({ ...parameter })),
      returns: behavior.returns.map((expression) => this.expression(expression)),
      throws: behavior.throws.map((expression) => this.expression(expression)),
      side_effects: behavior.side_effects.map((expression) => this.expression(expression)),
      data_access: this.dataAccess(behavior.data_access),
      external_calls: this.strings(behavior.external_calls),
      nodes: [...behavior.nodes]
        .sort((left, right) => left.id.localeCompare(right.id))
        .map((node) => ({
          ...node,
          anchor: { ...node.anchor },
          text: node.text === null ? null : this.expression(node.text),
        })),
      edges: [...behavior.edges].sort(
        (left, right) =>
          left.source_id.localeCompare(right.source_id) ||
          left.target_id.localeCompare(right.target_id) ||
          (left.label ?? "").localeCompare(right.label ?? ""),
      ),
      tests: this.strings(behavior.tests),
      unknowns: this.strings(behavior.unknowns),
      evidence: this.strings(behavior.evidence),
    }))
  }

  private static expression(expression: GeneratedSpec["behaviors"][number]["returns"][number]) {
    return { ...expression, anchor: { ...expression.anchor } }
  }

  private static finding(finding: IrFinding): IrFinding {
    const evidence = (values: IrFinding["evidence"]) =>
      [...values]
        .sort((left, right) =>
          this.compare(
            `${left.ref ?? ""}\u0000${left.anchor?.file ?? ""}\u0000${String(left.anchor?.line ?? 0).padStart(8, "0")}\u0000${left.note}`,
            `${right.ref ?? ""}\u0000${right.anchor?.file ?? ""}\u0000${String(right.anchor?.line ?? 0).padStart(8, "0")}\u0000${right.note}`,
          ),
        )
        .map((item) => ({
          ...item,
          anchor: item.anchor === null ? null : { ...item.anchor },
        }))
    return {
      ...finding,
      scope: { ...finding.scope },
      affected_ids: this.strings(finding.affected_ids),
      evidence: evidence(finding.evidence),
      unknowns: this.strings(finding.unknowns),
      comparative:
        finding.comparative === null
          ? null
          : {
              ...finding.comparative,
              evidence_delta: finding.comparative.evidence_delta
                .map((delta) => ({
                  ...delta,
                  evidence: {
                    ...delta.evidence,
                    anchor: delta.evidence.anchor === null ? null : { ...delta.evidence.anchor },
                  },
                }))
                .sort((left, right) =>
                  this.compare(
                    `${left.change}\u0000${left.evidence.ref ?? ""}\u0000${left.evidence.anchor?.file ?? ""}\u0000${String(left.evidence.anchor?.line ?? 0).padStart(8, "0")}\u0000${left.evidence.note}`,
                    `${right.change}\u0000${right.evidence.ref ?? ""}\u0000${right.evidence.anchor?.file ?? ""}\u0000${String(right.evidence.anchor?.line ?? 0).padStart(8, "0")}\u0000${right.evidence.note}`,
                  ),
                ),
            },
      ...(finding.input_hashes === undefined
        ? {}
        : { input_hashes: this.strings(finding.input_hashes) }),
    }
  }

  private static byId<T extends { id: string }>(values: T[]): T[] {
    return [...values].sort((left, right) => this.compare(left.id, right.id))
  }

  private static strings(values: string[]): string[] {
    return [...values].sort((left, right) => this.compare(left, right))
  }

  private static compare(left: string, right: string): number {
    if (left < right) return -1
    if (left > right) return 1

    return 0
  }
}
