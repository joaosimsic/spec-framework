import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureIdentity, type RuntimeCaptureSnapshotRef } from "../runtime"
import { CaptureLaunchFailureFactory, type CaptureLaunchFailure } from "./capture-launch-types"
import type { WorkbenchCaptureOverlay } from "./capture-overlay-types"
import type { AnalysisRuntime } from "./analysis-runtime"
import { RuntimeCaptureFindingCatalog } from "./runtime-capture-findings"
import { RuntimeCaptureOverlayBuilder } from "./runtime-capture-overlay-builder"

const EMPTY_CONTEXT = {
  component_ids: [],
  flow_ids: [],
  lineage_path_ids: [],
  boundary_crossing_ids: [],
}

export class RuntimeCaptureOverlayService {
  private readonly catalog: RuntimeCaptureFindingCatalog

  constructor(
    root: string,
    private readonly runtime: AnalysisRuntime,
  ) {
    this.catalog = RuntimeCaptureFindingCatalog.forAnalysis(root, runtime)
  }

  async list(sessionId?: string): Promise<Result<WorkbenchCaptureOverlay, CaptureLaunchFailure>> {
    if (sessionId !== undefined && !RuntimeCaptureIdentity.isSession(sessionId)) {
      return fail(CaptureLaunchFailureFactory.invalid("capture session id is invalid"))
    }
    const current = this.currentSnapshot()
    if (current === null) return this.emptyOrMissing(null, sessionId)
    const loaded = await this.catalog.load(current)
    if (loaded[1] !== null) {
      return fail(CaptureLaunchFailureFactory.unavailable(loaded[1]))
    }
    const data = loaded[0]
    if (data === null) return this.emptyOrMissing(current.snapshot_id, sessionId)
    const entries =
      sessionId === undefined
        ? data.entries
        : data.entries.filter((entry) => entry.session.id === sessionId)
    if (sessionId !== undefined && entries.length === 0) {
      return fail(
        CaptureLaunchFailureFactory.notFound(
          "capture session not found in current snapshot captures",
        ),
      )
    }
    return ok(
      new RuntimeCaptureOverlayBuilder(data.index).build(
        entries,
        current.snapshot_id,
        sessionId ?? null,
      ),
    )
  }

  private currentSnapshot(): RuntimeCaptureSnapshotRef | null {
    const project = this.runtime.currentProject()
    if (project === null) return null
    const snapshot = this.runtime.latest(project)
    if (snapshot === null) return null
    return {
      commit: snapshot.commit,
      snapshot_id: snapshot.id,
      analyzer_version: snapshot.analyzerVersion,
    }
  }

  private emptyOrMissing(
    snapshotId: string | null,
    sessionId: string | undefined,
  ): Result<WorkbenchCaptureOverlay, CaptureLaunchFailure> {
    if (sessionId !== undefined) {
      return fail(
        CaptureLaunchFailureFactory.notFound(
          "capture session not found in current snapshot captures",
        ),
      )
    }
    return ok({
      snapshot_id: snapshotId,
      selected_session_id: null,
      sessions: [],
      entry_points: [],
      linked_context: EMPTY_CONTEXT,
      unlinked: [],
      finding_count: 0,
      input_count: 0,
      linked_input_count: 0,
      unlinked_input_count: 0,
      unknowns: [
        "No current generated spec or stopped capture sessions are available for overlay.",
        "Capture evidence links inputs only to static entry surfaces; internal callables, branches, state changes, and sink crossings remain unobserved.",
      ],
    })
  }
}
