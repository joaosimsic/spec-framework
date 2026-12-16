import type { RuntimeCaptureFindingEntry } from "./runtime-capture-findings"
import {
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSession,
  type RuntimeCaptureSnapshotRef,
  type RuntimeCaptureSource,
  type RuntimeCaptureStaticIndex,
  type RuntimeObservation,
} from "../runtime"
import { fail, ok, type Result } from "../core/result"

export class RuntimeCaptureFindingArtifacts {
  private readonly store: RuntimeCaptureStore

  constructor(root: string) {
    this.store = new RuntimeCaptureStore(root)
  }

  async read(
    snapshot: RuntimeCaptureSnapshotRef,
    scenarios: Map<string, RuntimeCaptureScenario>,
    index: RuntimeCaptureStaticIndex,
  ): Promise<Result<RuntimeCaptureFindingEntry[], string>> {
    const local = await this.localEntries(snapshot, scenarios, index)
    if (local[1] !== null) return fail(local[1])
    const promoted = await this.promotedEntries(snapshot, index)
    if (promoted[1] !== null) return fail(promoted[1])
    return ok([...local[0], ...promoted[0]])
  }

  private async localEntries(
    snapshot: RuntimeCaptureSnapshotRef,
    scenarios: Map<string, RuntimeCaptureScenario>,
    index: RuntimeCaptureStaticIndex,
  ): Promise<Result<RuntimeCaptureFindingEntry[], string>> {
    const catalog = await this.store.catalogLocal(snapshot)
    if (catalog[1] !== null) return fail(catalog[1])
    const entries: RuntimeCaptureFindingEntry[] = []
    for (const entry of catalog[0]) {
      if (!this.eligible(entry)) continue
      const scenarioId = entry.inspection.scenario_id
      const sessionId = entry.inspection.session_id
      const scenario = scenarios.get(scenarioId)
      const loaded = await this.store.readLocal(scenarioId, sessionId, {
        scenario,
        current: snapshot,
      })
      if (loaded[1] !== null || loaded[0] === null) continue
      if (
        loaded[0].integrity !== "valid" ||
        loaded[0].staleness !== "current" ||
        loaded[0].session.status === "active"
      ) {
        continue
      }
      entries.push(
        ...this.entries(
          "local",
          scenarioId,
          scenario?.name ?? scenarioId,
          loaded[0].session,
          loaded[0].observations,
          index,
        ),
      )
    }
    return ok(entries)
  }

  private async promotedEntries(
    snapshot: RuntimeCaptureSnapshotRef,
    index: RuntimeCaptureStaticIndex,
  ): Promise<Result<RuntimeCaptureFindingEntry[], string>> {
    const catalog = await this.store.catalogPromoted(snapshot)
    if (catalog[1] !== null) return fail(catalog[1])
    const entries = catalog[0].flatMap((entry) => {
      if (!this.eligible(entry) || entry.session === null) return []
      return this.entries(
        "promoted",
        entry.inspection.scenario_id,
        entry.scenario?.name ?? entry.inspection.scenario_id,
        entry.session,
        entry.observations,
        index,
      )
    })
    return ok(entries)
  }

  private eligible(entry: {
    inspection: { integrity: string; staleness: string }
    session: RuntimeCaptureSession | null
  }): boolean {
    return (
      entry.inspection.integrity === "valid" &&
      entry.inspection.staleness === "current" &&
      entry.session !== null &&
      entry.session.status !== "active"
    )
  }

  private entries(
    source: RuntimeCaptureSource,
    scenarioId: string,
    scenarioName: string,
    session: RuntimeCaptureSession,
    observations: RuntimeObservation[],
    index: RuntimeCaptureStaticIndex,
  ): RuntimeCaptureFindingEntry[] {
    return index.reconcile(session, observations).map((finding) => ({
      source,
      scenario_id: scenarioId,
      scenario_name: scenarioName,
      session_id: session.id,
      finding,
    }))
  }
}
