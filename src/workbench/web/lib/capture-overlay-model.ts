import type {
  WorkbenchCaptureOverlay,
  WorkbenchCaptureOverlayEntryPoint,
  WorkbenchCaptureOverlaySession,
} from "../../types"

export class CaptureOverlayModel {
  static nodeIds(overlay: WorkbenchCaptureOverlay | null): Set<string> {
    return new Set(overlay?.linked_context.component_ids ?? [])
  }

  static nodeEntryPoints(
    overlay: WorkbenchCaptureOverlay | null,
    nodeId: string,
  ): WorkbenchCaptureOverlayEntryPoint[] {
    if (overlay === null) return []

    return overlay.entry_points.filter(
      (entryPoint) =>
        entryPoint.component_ids.includes(nodeId) || entryPoint.entry_point_id === nodeId,
    )
  }

  static flowEntryPoints(
    overlay: WorkbenchCaptureOverlay | null,
    flowId: string,
  ): WorkbenchCaptureOverlayEntryPoint[] {
    if (overlay === null) return []

    return overlay.entry_points.filter((entryPoint) => entryPoint.flow_ids.includes(flowId))
  }

  static sessionLabel(session: WorkbenchCaptureOverlaySession): string {
    const path = session.source === "promoted" ? " · promoted" : ""

    return `${session.scenario_name} · ${session.observation_count} input${session.observation_count === 1 ? "" : "s"}${path}`
  }

  static scopeLabel(overlay: WorkbenchCaptureOverlay): string {
    const sessionCount = overlay.sessions.length
    if (sessionCount === 0) return "No stopped current captures."

    const inputLabel = `${overlay.input_count} input${overlay.input_count === 1 ? "" : "s"}`
    const unmatched =
      overlay.unlinked_input_count === 0 ? "" : ` · ${overlay.unlinked_input_count} unmatched`
    return `${sessionCount} capture${sessionCount === 1 ? "" : "s"} · ${inputLabel} · ${overlay.linked_input_count} linked${unmatched}`
  }

  static nodeInputCount(entryPoints: WorkbenchCaptureOverlayEntryPoint[]): number {
    return new Set(entryPoints.flatMap((entryPoint) => entryPoint.observation_ids)).size
  }
}
