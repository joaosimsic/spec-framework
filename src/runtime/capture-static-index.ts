import type { IrEntryPoint } from "../analysis/ir"
import type { IrFinding } from "../analysis"
import type { GeneratedSpec } from "../spec"
import { RuntimeCaptureReconciliationEngine } from "./capture-reconciliation"
import { RuntimeCaptureStaticLinker } from "./capture-static-linker"
import { RuntimeCaptureStaticMatcher } from "./capture-static-matcher"
import type {
  RuntimeCaptureLinkRequest,
  RuntimeCaptureLinkedObservation,
  RuntimeCaptureObservationLink,
  RuntimeCaptureStaticIndexInput,
} from "./capture-static-types"
import type { RuntimeCaptureSession, RuntimeObservation } from "./capture-types"

export class RuntimeCaptureStaticIndex {
  private constructor(
    readonly snapshotId: string,
    private readonly entryPoints: IrEntryPoint[],
    private readonly matcher: RuntimeCaptureStaticMatcher,
    private readonly spec: GeneratedSpec,
  ) {}

  static build(input: RuntimeCaptureStaticIndexInput): RuntimeCaptureStaticIndex {
    const entryPoints = [...input.entry_points].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    return new RuntimeCaptureStaticIndex(
      input.snapshot_id,
      entryPoints,
      new RuntimeCaptureStaticMatcher(entryPoints),
      input.spec,
    )
  }

  matchesSnapshot(snapshotId: string): boolean {
    return this.snapshotId === snapshotId
  }

  linkObservation(
    observation: RuntimeObservation,
    request: RuntimeCaptureLinkRequest,
  ): RuntimeCaptureLinkedObservation {
    const resolution = this.matcher.resolve(request)
    const linked = RuntimeCaptureStaticLinker.apply(observation, request.adapter, resolution)
    if (!resolution.linked) return { observation: linked, link: null }
    return {
      observation: linked,
      link: this.linkFor(observation.id, resolution.entry_point.nodeId),
    }
  }

  reconcile(session: RuntimeCaptureSession, observations: RuntimeObservation[]): IrFinding[] {
    if (!this.matchesSnapshot(session.binding.snapshot_id)) return []
    return new RuntimeCaptureReconciliationEngine().run({
      scenario_id: session.scenario_id,
      session_id: session.id,
      observations,
    })
  }

  observationLinks(observations: RuntimeObservation[]): RuntimeCaptureObservationLink[] {
    return observations.flatMap((observation) => {
      const refs = [
        ...new Set(
          observation.steps.flatMap((step) => (step.linked && step.ref !== null ? [step.ref] : [])),
        ),
      ].sort()
      return refs.map((ref) => this.linkFor(observation.id, ref))
    })
  }

  private linkFor(observationId: string, ref: string): RuntimeCaptureObservationLink {
    const entryPoints = this.entryPoints.filter((entryPoint) => entryPoint.nodeId === ref)
    const entryPointIds = entryPoints.map((entryPoint) => entryPoint.id).sort()
    const components = this.componentIds()
    const componentIds = [
      ...new Set(
        this.spec.mappings
          .filter(
            (mapping) => mapping.implementation_id === ref && components.has(mapping.conceptual_id),
          )
          .map((mapping) => mapping.conceptual_id),
      ),
    ].sort()
    return {
      observation_id: observationId,
      ref,
      entry_point_ids: entryPointIds,
      entry_point_labels: entryPointIds.map(
        (id) => entryPoints.find((entryPoint) => entryPoint.id === id)?.label ?? id,
      ),
      component_ids: componentIds,
      component_labels: componentIds.map((id) => this.componentLabels().get(id) ?? id),
      flow_ids: this.spec.flows
        .filter((flow) => entryPointIds.includes(flow.entryPointId))
        .map((flow) => flow.id)
        .sort(),
      lineage_path_ids: this.spec.lineage.paths
        .filter((path) => entryPointIds.includes(path.entry_point_id))
        .map((path) => path.id)
        .sort(),
      boundary_crossing_ids: this.spec.boundaries.crossings
        .filter(
          (crossing) => crossing.owner.symbol_id === ref || crossing.owner.component_id === ref,
        )
        .map((crossing) => crossing.id)
        .sort(),
    }
  }

  private componentIds(): Set<string> {
    return new Set(
      [...this.spec.architecture.subsystems, ...this.spec.architecture.components].map(
        (element) => element.id,
      ),
    )
  }

  private componentLabels(): Map<string, string> {
    const elements = [...this.spec.architecture.subsystems, ...this.spec.architecture.components]
    return new Map(elements.map((element) => [element.id, element.label]))
  }
}
