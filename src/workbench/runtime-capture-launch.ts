import { randomUUID } from "node:crypto"
import { SpecFrameworkConfigLoader } from "../config"
import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureIdentity,
  RuntimeCaptureStore,
  RuntimeSandboxRunner,
  type RuntimeCaptureAdapterKind,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
} from "../runtime"
import {
  CaptureLaunchFailureFactory,
  type CaptureLaunchFailure,
  type CaptureLaunchGrant,
  type CaptureLaunchReceipt,
  type CaptureSessionDetail,
  type CaptureSessionSummary,
} from "./capture-launch-types"
import type { WorkbenchCaptureLaunchAuthority } from "./capture-launch-authority"
import { WorkbenchCaptureSession } from "./runtime-capture-session"

export interface WorkbenchRuntimeCaptureLaunchOptions {
  environment?: Record<string, string | undefined>
  now?: () => number
  seed?: () => string
}

export class WorkbenchRuntimeCaptureLaunch {
  private readonly active = new Map<string, WorkbenchCaptureSession>()
  private readonly environment: Record<string, string | undefined>
  private readonly now: () => number
  private readonly seed: () => string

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
  }

  async issueToken(scenarioId: string): Promise<Result<CaptureLaunchGrant, CaptureLaunchFailure>> {
    const scenario = await this.scenario(scenarioId)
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
    const scenario = await this.scenario(scenarioId)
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
    adapter: RuntimeCaptureAdapterKind,
    input: string,
  ): Promise<Result<RuntimeObservation, CaptureLaunchFailure>> {
    const session = this.active.get(sessionId)
    if (session === undefined) {
      return fail(CaptureLaunchFailureFactory.notFound("capture session is not active"))
    }
    return session.recordInput(adapter, input)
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
      return ok({ ...base, session: null, observations: [], manifest: null })
    }
    const scenario = await this.scenarioOptional(entry.inspection.scenario_id)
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

  private async scenario(
    scenarioId: string,
  ): Promise<Result<RuntimeCaptureScenario, CaptureLaunchFailure>> {
    const loaded = await new SpecFrameworkConfigLoader(this.repositoryRoot).load()
    if (loaded[1] !== null || loaded[0] === null) {
      return fail(
        CaptureLaunchFailureFactory.invalid(
          loaded[1] ?? "spec-framework.json configuration is unavailable",
        ),
      )
    }
    const found = loaded[0].runtime.scenarios.find(
      (scenario) => scenario.id === scenarioId && "kind" in scenario,
    )
    if (found === undefined || !("kind" in found)) {
      return fail(
        CaptureLaunchFailureFactory.notFound(`runtime capture scenario not found: ${scenarioId}`),
      )
    }
    return ok(found)
  }

  private async scenarioOptional(scenarioId: string): Promise<RuntimeCaptureScenario | null> {
    const scenario = await this.scenario(scenarioId)
    if (scenario[1] !== null) return null
    return scenario[0]
  }
}
