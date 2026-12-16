import { randomUUID } from "node:crypto"
import { SpecFrameworkConfigLoader } from "../config"
import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureIdentity,
  RuntimeSandboxRunner,
  type RuntimeCaptureScenario,
  type RuntimeSandboxExecution,
  type RuntimeSandboxFailure,
} from "../runtime"
import {
  CaptureLaunchFailureFactory,
  type CaptureLaunchFailure,
  type CaptureLaunchGrant,
  type CaptureLaunchReceipt,
} from "./capture-launch-types"
import type { WorkbenchCaptureLaunchAuthority } from "./capture-launch-authority"

export interface WorkbenchRuntimeCaptureLaunchOptions {
  environment?: Record<string, string | undefined>
  now?: () => number
  seed?: () => string
}

interface ActiveCaptureSession {
  receipt: CaptureLaunchReceipt
  execution: RuntimeSandboxExecution
}

export class WorkbenchRuntimeCaptureLaunch {
  private readonly active = new Map<string, ActiveCaptureSession>()
  private readonly environment: Record<string, string | undefined>
  private readonly now: () => number
  private readonly seed: () => string

  constructor(
    private readonly repositoryRoot: string,
    private readonly runner: RuntimeSandboxRunner,
    private readonly authority: WorkbenchCaptureLaunchAuthority,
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
    const consumed = this.authority.consume(scenarioId, token)
    if (consumed[1] !== null) return fail(consumed[1])
    const sessionId = RuntimeCaptureIdentity.session(scenarioId, this.seed())
    const acquired = this.authority.acquire(scenarioId, sessionId)
    if (acquired[1] !== null) return fail(acquired[1])
    const startedAt = new Date(this.now()).toISOString()
    const started = await this.runner.start({
      scenario: scenario[0],
      repositoryRoot: this.repositoryRoot,
      environment: this.environment,
    })
    if (started[1] !== null) {
      this.authority.release(sessionId)
      return fail(this.failureFromSandbox(started[1]))
    }
    const receipt: CaptureLaunchReceipt = {
      id: sessionId,
      scenario_id: scenarioId,
      status: "active",
      backend: started[0].backend,
      started_at: startedAt,
      stopped_at: null,
    }
    const execution = started[0]
    this.active.set(sessionId, { receipt, execution })
    void execution.wait().then(() => {
      if (!this.active.has(sessionId)) return
      this.active.delete(sessionId)
      this.authority.release(sessionId)
    })
    return ok(receipt)
  }

  async stop(sessionId: string): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    const active = this.active.get(sessionId)
    if (active === undefined) {
      return fail(CaptureLaunchFailureFactory.notFound("capture session is not active"))
    }
    const stopped = await active.execution.stop()
    this.active.delete(sessionId)
    this.authority.release(sessionId)
    if (stopped[1] !== null) return fail(this.failureFromSandbox(stopped[1]))
    return ok({
      ...active.receipt,
      status: "stopped",
      stopped_at: new Date(this.now()).toISOString(),
    })
  }

  activeSessions(): CaptureLaunchReceipt[] {
    return [...this.active.values()].map((session) => session.receipt)
  }

  async close(): Promise<void> {
    const sessions = [...this.active.keys()]
    await Promise.all(sessions.map((sessionId) => this.stop(sessionId)))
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

  private failureFromSandbox(failure: RuntimeSandboxFailure): CaptureLaunchFailure {
    if (failure.code === "unavailable") {
      return CaptureLaunchFailureFactory.unavailable(failure.message)
    }
    if (failure.code === "invalid") {
      return CaptureLaunchFailureFactory.invalid(failure.message)
    }
    return CaptureLaunchFailureFactory.conflict(failure.message)
  }
}
