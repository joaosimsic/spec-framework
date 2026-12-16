import type {
  IrBehaviorContract,
  IrBoundaries,
  IrCallable,
  IrElement,
  IrFinding,
  IrFlow,
  IrLineage,
  IrRelationship,
} from "../analysis"
import { GeneratedSpecOrder } from "../spec"
import type { AnnotationRecord } from "./repositories/annotation-repository"
import type { SnapshotCoverage } from "./types"

export class AnalysisExportOrder {
  static coverage(coverage: SnapshotCoverage): SnapshotCoverage {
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

  static elements(values: IrElement[]): IrElement[] {
    return this.byId(values).map((element) => ({
      ...element,
      references: this.strings(element.references),
    }))
  }

  static edges(values: IrRelationship[]): IrRelationship[] {
    return this.byId(values).map((relationship) => ({ ...relationship }))
  }

  static flows(values: IrFlow[]): IrFlow[] {
    return this.byId(values).map((flow) => ({
      ...flow,
      steps: flow.steps.map((step) => ({ ...step })),
      ...(flow.paths === undefined
        ? {}
        : {
            paths: [...flow.paths]
              .sort((left, right) => this.compare(left.id, right.id))
              .map((path) => ({
                ...path,
                steps: path.steps.map((step) => ({ ...step })),
              })),
          }),
      returns: this.strings(flow.returns),
      errors: this.strings(flow.errors),
      unknowns: this.strings(flow.unknowns),
      limitsReached: this.strings(flow.limitsReached),
    }))
  }

  static callables(values: IrCallable[]): IrCallable[] {
    return this.byId(values).map((callable) => ({ ...callable }))
  }

  static behaviors(values: IrBehaviorContract[]): IrBehaviorContract[] {
    return this.byId(values).map((behavior) => ({
      ...behavior,
      entryPointIds: this.strings(behavior.entryPointIds),
      externalCalls: this.strings(behavior.externalCalls),
      tests: this.strings(behavior.tests),
      unknowns: this.strings(behavior.unknowns),
    }))
  }

  static findings(values: IrFinding[]): IrFinding[] {
    return GeneratedSpecOrder.findings(values)
  }

  static boundaries(boundaries: IrBoundaries): IrBoundaries {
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

  static lineage(lineage: IrLineage): IrLineage {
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

  static annotations(values: AnnotationRecord[]): AnnotationRecord[] {
    return this.byId(values).map((annotation) => ({ ...annotation }))
  }

  private static roles(
    values: IrBoundaries["endpoints"][number]["roles"],
  ): IrBoundaries["endpoints"][number]["roles"] {
    const unique = new Set(values)
    return (["source", "sink"] as const).filter((role) => unique.has(role))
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
