import type { IrFinding } from "../analysis"
import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureIdentity,
  type RuntimeCaptureLoaded,
  type RuntimeCaptureObservationLink,
  type RuntimeCaptureSnapshotRef,
  type RuntimeCaptureStore,
} from "../runtime"
import {
  CaptureLaunchFailureFactory,
  type CaptureLaunchFailure,
  type CaptureSessionDetail,
} from "./capture-launch-types"
import type { WorkbenchCaptureScenarios } from "./workbench-capture-scenarios"

export class WorkbenchCapturePromotion {
  constructor(
    private readonly store: RuntimeCaptureStore,
    private readonly scenarios: WorkbenchCaptureScenarios,
    private readonly snapshot: () => RuntimeCaptureSnapshotRef | null,
    private readonly isActive: (sessionId: string) => boolean,
    private readonly links: (loaded: RuntimeCaptureLoaded) => RuntimeCaptureObservationLink[],
    private readonly findings: (loaded: RuntimeCaptureLoaded) => IrFinding[],
  ) {}

  async promote(sessionId: string): Promise<Result<CaptureSessionDetail, CaptureLaunchFailure>> {
    if (!RuntimeCaptureIdentity.isSession(sessionId)) {
      return fail(CaptureLaunchFailureFactory.invalid("capture session id is invalid"))
    }
    if (this.isActive(sessionId)) {
      return fail(
        CaptureLaunchFailureFactory.conflict("capture session must be stopped before promotion"),
      )
    }
    const current = this.snapshot() ?? undefined
    const catalog = await this.store.catalogLocal(current)
    if (catalog[1] !== null) return fail(CaptureLaunchFailureFactory.unavailable(catalog[1]))
    const entry = catalog[0].find((item) => item.inspection.session_id === sessionId)
    if (entry === undefined) {
      return fail(CaptureLaunchFailureFactory.notFound("capture session not found"))
    }
    const scenario = await this.scenarios.find(entry.inspection.scenario_id)
    if (scenario[1] !== null) return fail(scenario[1])
    const promoted = await this.store.promote(
      entry.inspection.scenario_id,
      sessionId,
      scenario[0],
      { current },
    )
    if (promoted[1] !== null) return fail(this.promotionFailure(promoted[1]))
    const loaded = promoted[0]
    return ok({
      id: loaded.session.id,
      scenario_id: loaded.scenario_id,
      integrity: loaded.integrity,
      staleness: loaded.staleness,
      reasons: [],
      session: loaded.session,
      observations: loaded.observations,
      manifest: loaded.manifest,
      links: this.links(loaded),
      findings: this.findings(loaded),
    })
  }

  private promotionFailure(message: string): CaptureLaunchFailure {
    if (message.includes("already exists")) return CaptureLaunchFailureFactory.conflict(message)
    return CaptureLaunchFailureFactory.unavailable(message)
  }
}
