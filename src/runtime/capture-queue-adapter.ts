import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureIdentity } from "./capture-hash"
import { RuntimeCaptureOutputStep } from "./capture-output-step"
import { RuntimeQueueEvent } from "./capture-queue-event"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import type { RuntimeObservation, RuntimeObservationStep } from "./capture-types"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxExecution,
  type RuntimeSandboxFailure,
} from "./sandbox-types"

export interface RuntimeCaptureQueueAdapterOptions {
  now?: () => number
  outputWaitMs?: number
}

export interface RuntimeCaptureQueueRequest {
  scenarioId: string
  sessionId: string
  sequence: number
  event: unknown
  execution: RuntimeSandboxExecution
}

const DEFAULT_OUTPUT_WAIT_MS = 100

export class RuntimeCaptureQueueAdapter {
  private readonly now: () => number
  private readonly outputWaitMs: number

  constructor(options: RuntimeCaptureQueueAdapterOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.outputWaitMs = options.outputWaitMs ?? DEFAULT_OUTPUT_WAIT_MS
  }

  async send(
    request: RuntimeCaptureQueueRequest,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    const parsed = RuntimeQueueEvent.parse(request.event)
    if (parsed[1] !== null) return fail(RuntimeSandboxFailureFactory.invalid(parsed[1]))
    const event = parsed[0]
    const mark = request.execution.output.mark()
    const startedAt = this.now()
    const written = await request.execution.writeInput(event.wireLine())
    if (written[1] !== null) return fail(written[1])
    const timing = Math.max(0, this.now() - startedAt)
    const observed = await request.execution.output.waitForOutput(mark, this.outputWaitMs)
    const input = RuntimeCaptureRedactor.input("queue", event.summary(), event.canonicalInput())
    const steps: RuntimeObservationStep[] = [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: "Queue event delivered to sandbox worker input",
        unknown_reason: "sandbox queue event delivery is not linked to a static callable",
        timing_ms: timing,
      },
    ]
    const unknowns = [
      "sandbox queue event delivery is not linked to a static callable",
      "sandbox queue worker handling is not observable",
    ]
    const redactions = event.redactionMarkers()
    RuntimeCaptureOutputStep.append(steps, unknowns, redactions, observed, {
      after: "queue event delivery",
      subject: "queue event",
    })
    return ok({
      id: RuntimeCaptureIdentity.observation(
        request.scenarioId,
        request.sessionId,
        request.sequence,
        input.hash,
      ),
      session_id: request.sessionId,
      sequence: request.sequence,
      basis: "observed",
      input,
      steps,
      result: {
        status: "unknown",
        summary: "Queue event delivered; worker outcome is not observable",
      },
      unknowns,
      redactions,
    })
  }
}
