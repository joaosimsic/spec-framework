import { SpecFrameworkConfigLoader } from "../config"
import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureStore,
  type RuntimeCaptureLoaded,
  type RuntimeCaptureSnapshotRef,
  type RuntimeSessionStatus,
} from "../runtime"
import type { AnalysisRuntime } from "../workbench/analysis-runtime"
import type {
  PluginFailure,
  PluginRuntimeCaptureDetailView,
  PluginRuntimeCaptureListView,
  PluginRuntimeCaptureSummary,
} from "./types"

export class PluginRuntimeCaptureReader {
  constructor(
    private readonly target: string,
    private readonly runtime: () => Promise<Result<AnalysisRuntime, string>>,
  ) {}

  async list(): Promise<Result<PluginRuntimeCaptureListView, PluginFailure>> {
    const current = await this.currentSnapshot()
    const store = new RuntimeCaptureStore(this.target)
    const [local, localError] = await store.catalogLocal(current)
    if (localError !== null) return this.fail(localError)
    const [promoted, promotedError] = await store.catalogPromoted(current)
    if (promotedError !== null) return this.fail(promotedError)

    return ok({
      snapshot_id: current?.snapshot_id ?? null,
      local: local.map((entry) => this.summary(entry)),
      promoted: promoted.map((entry) => this.summary(entry)),
    })
  }

  async show(
    scenarioId: string,
    sessionId: string,
    source: "local" | "promoted",
  ): Promise<Result<PluginRuntimeCaptureDetailView, PluginFailure>> {
    const current = await this.currentSnapshot()
    const store = new RuntimeCaptureStore(this.target)
    const loaded =
      source === "promoted"
        ? await store.readPromoted(scenarioId, { current })
        : await this.readLocal(store, scenarioId, sessionId, current)
    if (loaded[1] !== null || loaded[0] === null) {
      return this.fail(loaded[1] ?? "capture unavailable")
    }
    return ok({ snapshot_id: current?.snapshot_id ?? null, source, capture: loaded[0] })
  }

  private async readLocal(
    store: RuntimeCaptureStore,
    scenarioId: string,
    sessionId: string,
    current: RuntimeCaptureSnapshotRef | undefined,
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    const [config, configError] = await new SpecFrameworkConfigLoader(this.target).load()
    if (configError !== null || config === null) {
      return fail(`configuration unavailable: ${configError ?? "missing"}`)
    }
    const entry = config.runtime.scenarios.find(
      (scenario) => scenario.id === scenarioId && !("coverage" in scenario),
    )
    const scenario = entry === undefined || "coverage" in entry ? undefined : entry
    return store.readLocal(scenarioId, sessionId, { scenario, current })
  }

  private summary(entry: {
    inspection: {
      source: "local" | "promoted"
      scenario_id: string
      session_id: string
      integrity: string
      staleness: string
      reasons: string[]
    }
    session: { status: RuntimeSessionStatus } | null
    observations: unknown[]
  }): PluginRuntimeCaptureSummary {
    return {
      source: entry.inspection.source,
      scenario_id: entry.inspection.scenario_id,
      session_id: entry.inspection.session_id,
      integrity: entry.inspection.integrity,
      staleness: entry.inspection.staleness,
      status: entry.session?.status ?? null,
      observation_count: entry.observations.length,
      reasons: entry.inspection.reasons,
    }
  }

  private async currentSnapshot(): Promise<RuntimeCaptureSnapshotRef | undefined> {
    const [runtime, runtimeError] = await this.runtime()
    if (runtimeError !== null || runtime === null) return undefined
    const project = runtime.currentProject()
    const snapshot = project === null ? null : runtime.latest(project)
    if (snapshot === null) return undefined
    return {
      commit: snapshot.commit,
      snapshot_id: snapshot.id,
      analyzer_version: snapshot.analyzerVersion,
    }
  }

  private fail(message: string): Result<never, PluginFailure> {
    return fail({ code: "SPEC-PLUGIN-RUNTIME-CAPTURE", message })
  }
}
