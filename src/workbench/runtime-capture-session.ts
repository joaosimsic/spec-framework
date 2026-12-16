import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureCliAdapter,
  RuntimeCaptureHttpAdapter,
  RuntimeCaptureQueueAdapter,
  RuntimeCaptureStaticIndex,
  RuntimeCaptureStore,
  RuntimeHttpRequest,
  RuntimeQueueEvent,
  type RuntimeCaptureInput,
  type RuntimeCaptureLinkRequest,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
  type RuntimeSandboxExecution,
  type RuntimeSandboxExit,
  type RuntimeSandboxFailure,
  type RuntimeSessionStatus,
} from "../runtime"
import {
  CaptureLaunchFailureFactory,
  type CaptureLaunchFailure,
  type CaptureLaunchReceipt,
} from "./capture-launch-types"

export interface WorkbenchCaptureSessionOptions {
  scenario: RuntimeCaptureScenario
  snapshot: RuntimeCaptureSnapshotRef
  sessionId: string
  execution: RuntimeSandboxExecution
  store: RuntimeCaptureStore
  now: () => number
  staticIndex?: RuntimeCaptureStaticIndex | null
}

export class WorkbenchCaptureSession {
  private readonly observations: RuntimeObservation[] = []
  private readonly cliAdapter = new RuntimeCaptureCliAdapter()
  private readonly httpAdapter = new RuntimeCaptureHttpAdapter()
  private readonly queueAdapter = new RuntimeCaptureQueueAdapter()
  private sequence = 1
  private stopRequested = false
  private terminal: CaptureLaunchReceipt | null = null
  private queue: Promise<void> = Promise.resolve()
  private currentReceipt: CaptureLaunchReceipt

  private constructor(private readonly options: WorkbenchCaptureSessionOptions) {
    this.currentReceipt = {
      id: options.sessionId,
      scenario_id: options.scenario.id,
      status: "active",
      backend: options.execution.backend,
      started_at: new Date(options.now()).toISOString(),
      stopped_at: null,
    }
  }

  static async create(
    options: WorkbenchCaptureSessionOptions,
  ): Promise<Result<WorkbenchCaptureSession, CaptureLaunchFailure>> {
    const session = new WorkbenchCaptureSession(options)
    const saved = await session.persist("active", session.observations)
    if (saved[1] !== null) return fail(saved[1])
    return ok(session)
  }

  get receipt(): CaptureLaunchReceipt {
    return this.currentReceipt
  }

  recordInput(
    input: RuntimeCaptureInput,
  ): Promise<Result<RuntimeObservation, CaptureLaunchFailure>> {
    return this.serialize(() => this.performInput(input))
  }

  stop(): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    this.stopRequested = true
    return this.serialize(() => this.performStop())
  }

  handleExit(
    completion: Result<RuntimeSandboxExit, RuntimeSandboxFailure>,
  ): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    return this.serialize(async () => {
      if (this.terminal !== null) return ok(this.terminal)
      const status = this.exitStatus(completion)
      return this.finalize(status)
    })
  }

  private async performInput(
    input: RuntimeCaptureInput,
  ): Promise<Result<RuntimeObservation, CaptureLaunchFailure>> {
    if (this.stopRequested || this.terminal !== null) {
      return fail(CaptureLaunchFailureFactory.conflict("capture session is not active"))
    }
    if (!this.options.scenario.adapters.includes(input.adapter)) {
      return fail(
        CaptureLaunchFailureFactory.invalid(`scenario does not declare ${input.adapter} adapter`),
      )
    }
    const generated = await this.generateObservation(input)
    if (generated[1] !== null) return fail(generated[1])
    const observation = this.linkObservation(generated[0], input)
    const observations = [...this.observations, observation]
    const persisted = await this.persist("active", observations)
    if (persisted[1] !== null) return fail(persisted[1])
    this.observations.push(observation)
    this.sequence += 1
    return ok(observation)
  }

  private linkObservation(
    observation: RuntimeObservation,
    input: RuntimeCaptureInput,
  ): RuntimeObservation {
    const index = this.options.staticIndex ?? null
    if (index === null || !index.matchesSnapshot(this.options.snapshot.snapshot_id)) {
      return observation
    }
    const request = this.linkRequest(input)
    if (request === null) return observation
    return index.linkObservation(observation, request).observation
  }

  private linkRequest(input: RuntimeCaptureInput): RuntimeCaptureLinkRequest | null {
    switch (input.adapter) {
      case "http": {
        const parsed = RuntimeHttpRequest.parse(input.request)
        if (parsed[1] !== null || parsed[0] === null) return null
        return { adapter: "http", method: parsed[0].method, path: parsed[0].url.pathname }
      }
      case "queue": {
        const parsed = RuntimeQueueEvent.parse(input.event)
        if (parsed[1] !== null || parsed[0] === null) return null
        return { adapter: "queue", topic: parsed[0].topic }
      }
      case "cli":
        return {
          adapter: "cli",
          command: this.options.scenario.command,
          args: this.options.scenario.args,
        }
      default: {
        const exhaustive: never = input
        return exhaustive
      }
    }
  }

  private async generateObservation(
    input: RuntimeCaptureInput,
  ): Promise<Result<RuntimeObservation, CaptureLaunchFailure>> {
    switch (input.adapter) {
      case "cli": {
        const sent = await this.cliAdapter.send({
          scenarioId: this.options.scenario.id,
          sessionId: this.options.sessionId,
          sequence: this.sequence,
          input: input.input,
          execution: this.options.execution,
        })
        if (sent[1] !== null) return fail(CaptureLaunchFailureFactory.fromSandbox(sent[1]))
        return ok(sent[0])
      }
      case "http": {
        const sent = await this.httpAdapter.send({
          scenarioId: this.options.scenario.id,
          sessionId: this.options.sessionId,
          sequence: this.sequence,
          request: input.request,
          scenario: this.options.scenario,
          execution: this.options.execution,
        })
        if (sent[1] !== null) return fail(CaptureLaunchFailureFactory.fromSandbox(sent[1]))
        return ok(sent[0])
      }
      case "queue": {
        const sent = await this.queueAdapter.send({
          scenarioId: this.options.scenario.id,
          sessionId: this.options.sessionId,
          sequence: this.sequence,
          event: input.event,
          execution: this.options.execution,
        })
        if (sent[1] !== null) return fail(CaptureLaunchFailureFactory.fromSandbox(sent[1]))
        return ok(sent[0])
      }
      default: {
        const exhaustive: never = input
        return fail(CaptureLaunchFailureFactory.invalid(String(exhaustive)))
      }
    }
  }

  private async performStop(): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    if (this.terminal !== null) return ok(this.terminal)
    const stopped = await this.options.execution.stop()
    const status: RuntimeSessionStatus = stopped[1] === null ? "stopped" : "failed"
    const finalized = await this.finalize(status)
    if (stopped[1] !== null) return fail(CaptureLaunchFailureFactory.fromSandbox(stopped[1]))
    return finalized
  }

  private async finalize(
    status: RuntimeSessionStatus,
  ): Promise<Result<CaptureLaunchReceipt, CaptureLaunchFailure>> {
    if (this.terminal !== null) return ok(this.terminal)
    const persisted = await this.persist(status, this.observations)
    if (persisted[1] !== null) return fail(persisted[1])
    this.terminal = {
      ...this.currentReceipt,
      status,
      stopped_at: new Date(this.options.now()).toISOString(),
    }
    this.currentReceipt = this.terminal
    return ok(this.terminal)
  }

  private async persist(
    status: RuntimeSessionStatus,
    observations: RuntimeObservation[],
  ): Promise<Result<true, CaptureLaunchFailure>> {
    const saved = await this.options.store.saveLocal({
      scenario: this.options.scenario,
      session_id: this.options.sessionId,
      status,
      snapshot: this.options.snapshot,
      observations,
    })
    if (saved[1] !== null) {
      return fail(
        CaptureLaunchFailureFactory.unavailable(
          `capture artifacts could not be saved: ${saved[1]}`,
        ),
      )
    }
    return ok(true)
  }

  private exitStatus(
    completion: Result<RuntimeSandboxExit, RuntimeSandboxFailure>,
  ): RuntimeSessionStatus {
    if (this.stopRequested) return "stopped"
    if (completion[1] !== null) return "failed"
    return completion[0]?.exitCode === 0 ? "completed" : "failed"
  }

  private serialize<Value>(
    operation: () => Promise<Result<Value, CaptureLaunchFailure>>,
  ): Promise<Result<Value, CaptureLaunchFailure>> {
    const run = this.queue.then(operation)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }
}
