import type { IrFinding, IrFlow } from "../analysis/ir"
import type {
  GeneratedArchitecture,
  GeneratedConceptualElement,
  GeneratedCoverage,
  GeneratedDataAccess,
  GeneratedImplementation,
  GeneratedSpec,
} from "../spec"

export class GeneratedSpecOrder {
  static apply(spec: GeneratedSpec): GeneratedSpec {
    return {
      ...spec,
      architecture: this.architecture(spec.architecture),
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
      contracts: this.byId(spec.contracts).map((record) => ({
        ...record,
        evidence: this.strings(record.evidence),
        surface: this.strings(record.surface),
      })),
      verification: this.byId(spec.verification).map((record) => ({
        ...record,
        evidence: this.strings(record.evidence),
      })),
      flows: this.byId(spec.flows).map((flow) => this.flow(flow)),
      findings: this.byId(spec.findings).map((finding) => this.finding(finding)),
      evidence: this.byId(spec.evidence),
      unknowns: this.byId(spec.unknowns),
    }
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
          `${left.kind}\u0000${left.channel}\u0000${left.target}`,
          `${right.kind}\u0000${right.channel}\u0000${right.target}`,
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

  private static finding(finding: IrFinding): IrFinding {
    return {
      ...finding,
      affectedElements: this.strings(finding.affectedElements),
      evidence: [...finding.evidence].sort((left, right) =>
        this.compare(
          `${left.kind}\u0000${left.reference}\u0000${left.file}\u0000${left.line}`,
          `${right.kind}\u0000${right.reference}\u0000${right.file}\u0000${right.line}`,
        ),
      ),
      ...(finding.inputHashes === undefined
        ? {}
        : { inputHashes: this.strings(finding.inputHashes) }),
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
