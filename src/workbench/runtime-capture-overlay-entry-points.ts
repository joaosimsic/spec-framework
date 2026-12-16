import type { RuntimeCaptureObservationLink, RuntimeObservation } from "../runtime"
import type {
  WorkbenchCaptureOverlayContext,
  WorkbenchCaptureOverlayEntryPoint,
} from "./capture-overlay-types"

interface EntryPointState {
  entryPointId: string
  label: string
  symbolRef: string
  componentIds: Set<string>
  flowIds: Set<string>
  lineagePathIds: Set<string>
  boundaryCrossingIds: Set<string>
  observationIds: Set<string>
  observationSummaries: Set<string>
  sessionIds: Set<string>
  scenarioNames: Set<string>
}

export class RuntimeCaptureOverlayEntryPoints {
  private readonly entryPoints = new Map<string, EntryPointState>()
  private readonly componentIds = new Set<string>()
  private readonly flowIds = new Set<string>()
  private readonly lineagePathIds = new Set<string>()
  private readonly boundaryCrossingIds = new Set<string>()

  record(
    link: RuntimeCaptureObservationLink,
    observation: RuntimeObservation | undefined,
    sessionId: string,
    scenarioName: string,
  ): void {
    link.component_ids.forEach((id) => this.componentIds.add(id))
    link.flow_ids.forEach((id) => this.flowIds.add(id))
    link.lineage_path_ids.forEach((id) => this.lineagePathIds.add(id))
    link.boundary_crossing_ids.forEach((id) => this.boundaryCrossingIds.add(id))
    link.entry_point_ids.forEach((entryPointId, position) => {
      const existing = this.entryPoints.get(entryPointId) ?? this.state(link, position)
      link.component_ids.forEach((id) => existing.componentIds.add(id))
      link.flow_ids.forEach((id) => existing.flowIds.add(id))
      link.lineage_path_ids.forEach((id) => existing.lineagePathIds.add(id))
      link.boundary_crossing_ids.forEach((id) => existing.boundaryCrossingIds.add(id))
      existing.observationIds.add(link.observation_id)
      if (observation !== undefined) {
        existing.observationSummaries.add(observation.input.summary)
      }
      existing.sessionIds.add(sessionId)
      existing.scenarioNames.add(scenarioName)
      this.entryPoints.set(entryPointId, existing)
    })
  }

  entryPointsResolved(): WorkbenchCaptureOverlayEntryPoint[] {
    return [...this.entryPoints.values()]
      .map((state) => this.entryPoint(state))
      .sort(
        (left, right) =>
          left.label.localeCompare(right.label) ||
          left.entry_point_id.localeCompare(right.entry_point_id),
      )
  }

  context(): WorkbenchCaptureOverlayContext {
    return {
      component_ids: [...this.componentIds].sort(),
      flow_ids: [...this.flowIds].sort(),
      lineage_path_ids: [...this.lineagePathIds].sort(),
      boundary_crossing_ids: [...this.boundaryCrossingIds].sort(),
    }
  }

  hasUnmappedEntryPoint(): boolean {
    return [...this.entryPoints.values()].some((state) => state.componentIds.size === 0)
  }

  private state(link: RuntimeCaptureObservationLink, position: number): EntryPointState {
    return {
      entryPointId: link.entry_point_ids[position] ?? "",
      label: link.entry_point_labels[position] ?? link.entry_point_ids[position] ?? "",
      symbolRef: link.ref,
      componentIds: new Set<string>(),
      flowIds: new Set<string>(),
      lineagePathIds: new Set<string>(),
      boundaryCrossingIds: new Set<string>(),
      observationIds: new Set<string>(),
      observationSummaries: new Set<string>(),
      sessionIds: new Set<string>(),
      scenarioNames: new Set<string>(),
    }
  }

  private entryPoint(state: EntryPointState): WorkbenchCaptureOverlayEntryPoint {
    return {
      entry_point_id: state.entryPointId,
      label: state.label,
      symbol_ref: state.symbolRef,
      component_ids: [...state.componentIds].sort(),
      flow_ids: [...state.flowIds].sort(),
      lineage_path_ids: [...state.lineagePathIds].sort(),
      boundary_crossing_ids: [...state.boundaryCrossingIds].sort(),
      observation_ids: [...state.observationIds].sort(),
      observation_summaries: [...state.observationSummaries].sort(),
      session_ids: [...state.sessionIds].sort(),
      scenario_names: [...state.scenarioNames].sort(),
    }
  }
}
