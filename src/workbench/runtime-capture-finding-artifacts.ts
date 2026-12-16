import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSession,
  type RuntimeCaptureSnapshotRef,
  type RuntimeCaptureSource,
  type RuntimeObservation,
} from "../runtime"

export interface RuntimeCaptureLoadedEntry {
  source: RuntimeCaptureSource
  scenario_id: string
  scenario_name: string
  session: RuntimeCaptureSession
  observations: RuntimeObservation[]
}

export class RuntimeCaptureFindingArtifacts {
  private readonly store: RuntimeCaptureStore

  constructor(root: string) {
    this.store = new RuntimeCaptureStore(root)
  }

  async loaded(
    snapshot: RuntimeCaptureSnapshotRef,
    scenarios: Map<string, RuntimeCaptureScenario>,
  ): Promise<Result<RuntimeCaptureLoadedEntry[], string>> {
    const local = await this.localEntries(snapshot, scenarios)
    if (local[1] !== null) return fail(local[1])
    const promoted = await this.promotedEntries(snapshot)
    if (promoted[1] !== null) return fail(promoted[1])
    return ok([...local[0], ...promoted[0]])
  }

  private async localEntries(
    snapshot: RuntimeCaptureSnapshotRef,
    scenarios: Map<string, RuntimeCaptureScenario>,
  ): Promise<Result<RuntimeCaptureLoadedEntry[], string>> {
    const catalog = await this.store.catalogLocal(snapshot)
    if (catalog[1] !== null) return fail(catalog[1])
    const entries: RuntimeCaptureLoadedEntry[] = []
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
      entries.push({
        source: "local",
        scenario_id: scenarioId,
        scenario_name: scenario?.name ?? scenarioId,
        session: loaded[0].session,
        observations: loaded[0].observations,
      })
    }
    return ok(entries)
  }

  private async promotedEntries(
    snapshot: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureLoadedEntry[], string>> {
    const catalog = await this.store.catalogPromoted(snapshot)
    if (catalog[1] !== null) return fail(catalog[1])
    const entries = catalog[0].flatMap((entry) => {
      if (!this.eligible(entry) || entry.session === null) return []
      return [
        {
          source: "promoted" as const,
          scenario_id: entry.inspection.scenario_id,
          scenario_name: entry.scenario?.name ?? entry.inspection.scenario_id,
          session: entry.session,
          observations: entry.observations,
        },
      ]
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
}
