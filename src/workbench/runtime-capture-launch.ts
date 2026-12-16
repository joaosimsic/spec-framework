import { randomUUID } from "node:crypto"
import type { IrFinding } from "../analysis"
import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureIdentity,
  RuntimeCaptureStaticIndex,
  RuntimeCaptureStore,
  RuntimeSandboxRunner,
  type RuntimeCaptureInput,
  type RuntimeCaptureLoaded,
  type RuntimeCaptureObservationLink,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
} from "../runtime"
import {
  CaptureLaunchFailureFactory,
  type CaptureLaunchFailure,
  type CaptureLaunchGrant,
  type CaptureLaunchReceipt,
  type CaptureScenarioSummary,
  type CaptureSessionDetail,
  type CaptureSessionSummary,
} from "./capture-launch-types"
import type { WorkbenchCaptureLaunchAuthority } from "./capture-launch-authority"
import { WorkbenchCaptureSession } from "./runtime-capture-session"
import { WorkbenchCapturePromotion } from "./workbench-capture-promotion"
import { WorkbenchCaptureScenarios } from "./workbench-capture-scenarios"

export interface WorkbenchRuntimeCaptureLaunchOptions {
  environment?: Record<string, string | undefined>
  now?: () => number
  seed?: () => string
  staticIndex?: (snapshot: RuntimeCaptureSnapshotRef) => RuntimeCaptureStaticIndex | null
}

export class WorkbenchRuntimeCaptureLaunch {
  private readonly active = new Map<string, WorkbenchCaptureSession>()
  private readonly environment: Record<string, string | undefined>
  private readonly now: () => number
  private readonly seed: () => string
  private readonly scenarios: WorkbenchCaptureScenarios
  private readonly promotion: WorkbenchCapturePromotion
  private readonly staticIndexResolver:
    ((snapshot: RuntimeCaptureSnapshotRef) => RuntimeCaptureStaticIndex | null) | null

  constructor(
    private readonly repositoryRoot: string,
    private readonly runner: RuntimeSandboxRunner,
    private readonly authority: WorkbenchCaptureLaunchAuthority,
    private readonly store: RuntimeCaptureStore,
    private readonly snapshot: () => RuntimeCaptureSnapshotRef | null,
    options: WorkbenchRuntimeCaptureLaunchOptions = {},
  ) {
    this.environment = options.environment ?? process.env
    this.now = options.now ?? (() => Date.now())
    this.seed = options.seed ?? (() => randomUUID())
    this.staticIndexResolver = options.staticIndex ?? null
    this.scenarios = new WorkbenchCaptureScenarios(repositoryRoot)
    this.promotion = new WorkbenchCapturePromotion(
      store,
      this.scenarios,
      () => this.snapshot(),
      (sessionId) => this.active.has(sessionId),
      (loaded) => this.linksForLoaded(loaded),
      (loaded) => this.findingsForLoaded(loaded),
    )
  }

  async listScenarios(): Promise<Result<CaptureScenarioSummary[], CaptureLaunchFailure>> {
    return this.scenarios.list()
  }

  async issueToken(scenarioId: string): Promise<Result<CaptureLaunchGrant, CaptureLaunchFailure>> {
    const scenario = await this.scenarios.find(scenarioId)
    if (scenario[1] !== null) return fail(scenario[1])
    const issued = this.authority.issue(scenarioId)
    if (issued[1] !== null) return fail(issued[1])
    return ok({
      scenario_id: scenarioId,
      token: issued[0].token,
      expires_at: new Date(issued[0].expiresAt).toISOString(),
    })
  }

  async launch(
    scenarioId: string,
    token: string,
  ): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    const scenario = await this.scenarios.find(scenarioId)
    if (scenario[1] !== null) return fail(scenario[1])
    const snapshot = this.snapshot()
    if (snapshot === null) {
      return fail(
        CaptureLaunchFailureFactory.conflict(
          "analysis snapshot is unavailable; analyze the repository before capture",
        ),
      )
    }
    const consumed = this.authority.consume(scenarioId, token)
    if (consumed[1] !== null) return fail(consumed[1])
    const sessionId = RuntimeCaptureIdentity.session(scenarioId, this.seed())
    const acquired = this.authority.acquire(scenarioId, sessionId)
    if (acquired[1] !== null) return fail(acquired[1])
    const started = await this.runner.start({
      scenario: scenario[0],
      repositoryRoot: this.repositoryRoot,
      environment: this.environment,
    })
    if (started[1] !== null) {
      this.authority.release(sessionId)
      return fail(CaptureLaunchFailureFactory.fromSandbox(started[1]))
    }
    const execution = started[0]
    const created = await WorkbenchCaptureSession.create({
      scenario: scenario[0],
      snapshot,
      sessionId,
      execution,
      store: this.store,
      now: this.now,
      staticIndex: this.staticIndexFor(snapshot),
    })
    if (created[1] !== null) {
      await execution.stop()
      this.authority.release(sessionId)
      return fail(created[1])
    }
    const session = created[0]
    this.active.set(sessionId, session)
    void execution.wait().then((completion) => {
      void session.handleExit(completion).then(() => this.detach(sessionId, session))
    })
    return ok(session.receipt)
  }

  async sendInput(
    sessionId: string,
    input: RuntimeCaptureInput,
  ): Promise<Result<RuntimeObservation, CaptureLaunchFailure>> {
    const session = this.active.get(sessionId)
    if (session === undefined) {
      return fail(CaptureLaunchFailureFactory.notFound("capture session is not active"))
    }
    return session.recordInput(input)
  }

  async stop(sessionId: string): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    const session = this.active.get(sessionId)
    if (session === undefined) {
      return fail(CaptureLaunchFailureFactory.notFound("capture session is not active"))
    }
    const stopped = await session.stop()
    this.detach(sessionId, session)
    if (stopped[1] !== null) return fail(stopped[1])
    return ok(stopped[0])
  }

  promote(sessionId: string): Promise<Result<CaptureSessionDetail, CaptureLaunchFailure>> {
    return this.promotion.promote(sessionId)
  }

  async listSessions(): Promise<Result<CaptureSessionSummary[], CaptureLaunchFailure>> {
    const catalog = await this.store.catalogLocal(this.currentSnapshot())
    if (catalog[1] !== null) return fail(CaptureLaunchFailureFactory.unavailable(catalog[1]))
    return ok(
      catalog[0].map((entry) => ({
        id: entry.inspection.session_id,
        scenario_id: entry.inspection.scenario_id,
        status: entry.session?.status ?? null,
        integrity: entry.inspection.integrity,
        staleness: entry.inspection.staleness,
        observation_count: entry.observations.length,
        reasons: entry.inspection.reasons,
      })),
    )
  }

  async readSession(
    sessionId: string,
  ): Promise<Result<CaptureSessionDetail, CaptureLaunchFailure>> {
    if (!RuntimeCaptureIdentity.isSession(sessionId)) {
      return fail(CaptureLaunchFailureFactory.invalid("capture session id is invalid"))
    }
    const current = this.currentSnapshot()
    const catalog = await this.store.catalogLocal(current)
    if (catalog[1] !== null) return fail(CaptureLaunchFailureFactory.unavailable(catalog[1]))
    const entry = catalog[0].find((item) => item.inspection.session_id === sessionId)
    if (entry === undefined) {
      return fail(CaptureLaunchFailureFactory.notFound("capture session not found"))
    }
    const base = {
      id: sessionId,
      scenario_id: entry.inspection.scenario_id,
      integrity: entry.inspection.integrity,
      staleness: entry.inspection.staleness,
      reasons: entry.inspection.reasons,
    }
    if (entry.inspection.integrity !== "valid") {
      return ok({
        ...base,
        session: null,
        observations: [],
        manifest: null,
        links: [],
        findings: [],
      })
    }
    const scenario = await this.scenarios.optional(entry.inspection.scenario_id)
    const loaded = await this.store.readLocal(entry.inspection.scenario_id, sessionId, {
      scenario: scenario ?? undefined,
      current,
    })
    if (loaded[1] !== null) return fail(CaptureLaunchFailureFactory.unavailable(loaded[1]))
    return ok({
      ...base,
      integrity: loaded[0].integrity,
      staleness: loaded[0].staleness,
      reasons: [],
      session: loaded[0].session,
      observations: loaded[0].observations,
      manifest: loaded[0].manifest,
      links: this.linksForLoaded(loaded[0]),
      findings: this.findingsForLoaded(loaded[0]),
    })
  }

  activeSessions(): CaptureLaunchReceipt[] {
    return [...this.active.values()].map((session) => session.receipt)
  }

  async close(): Promise<void> {
    const sessions = [...this.active.keys()]
    await Promise.all(sessions.map((sessionId) => this.stop(sessionId)))
  }

  private detach(sessionId: string, session: WorkbenchCaptureSession): void {
    if (this.active.get(sessionId) === session) this.active.delete(sessionId)
    this.authority.release(sessionId)
  }

  private currentSnapshot(): RuntimeCaptureSnapshotRef | undefined {
    return this.snapshot() ?? undefined
  }

  private staticIndexFor(snapshot: RuntimeCaptureSnapshotRef): RuntimeCaptureStaticIndex | null {
    const index = this.staticIndexResolver?.(snapshot) ?? null
    if (index === null || !index.matchesSnapshot(snapshot.snapshot_id)) return null
    return index
  }

  private indexForLoaded(loaded: RuntimeCaptureLoaded): RuntimeCaptureStaticIndex | null {
    const binding = loaded.session.binding
    return this.staticIndexFor({
      commit: binding.commit,
      snapshot_id: binding.snapshot_id,
      analyzer_version: binding.analyzer_version,
    })
  }

  private linksForLoaded(loaded: RuntimeCaptureLoaded): RuntimeCaptureObservationLink[] {
    const index = this.indexForLoaded(loaded)
    if (index === null) return []
    return index.observationLinks(loaded.observations)
  }

  private findingsForLoaded(loaded: RuntimeCaptureLoaded): IrFinding[] {
    const index = this.indexForLoaded(loaded)
    if (index === null) return []
    return index.reconcile(loaded.session, loaded.observations)
  }
}
