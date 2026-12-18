import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureIdentity } from "./capture-hash"
import { RuntimeHttpRequest } from "./capture-http-request"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import { RuntimeHttpTargetPolicy } from "./capture-http-target-policy"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import type { RuntimeObservation, RuntimeObservationStep } from "./capture-types"
import { RuntimeSandboxHttpClient } from "./sandbox-http-client"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxExecution,
  type RuntimeSandboxFailure,
} from "./sandbox-types"

export interface RuntimeCaptureHttpAdapterOptions {
  now?: () => number
  timeoutMs?: number
}

export interface RuntimeCaptureHttpRequest {
  scenarioId: string
  sessionId: string
  sequence: number
  request: unknown
  scenario: RuntimeCaptureScenario
  execution: RuntimeSandboxExecution
}

const DEFAULT_REQUEST_TIMEOUT_MS = 5000

export class RuntimeCaptureHttpAdapter {
  private readonly now: () => number
  private readonly timeoutMs: number
  private readonly client = new RuntimeSandboxHttpClient()

  constructor(options: RuntimeCaptureHttpAdapterOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  }

  async send(
    context: RuntimeCaptureHttpRequest,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    const parsed = RuntimeHttpRequest.parse(context.request)
    if (parsed[1] !== null) return fail(RuntimeSandboxFailureFactory.invalid(parsed[1]))
    const request = parsed[0]
    const accessError = RuntimeHttpTargetPolicy.error(context.scenario, request.target)
    if (accessError !== null) return fail(RuntimeSandboxFailureFactory.invalid(accessError))
    return this.observe(context, request)
  }

  private async observe(
    context: RuntimeCaptureHttpRequest,
    request: RuntimeHttpRequest,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    const endpoint = context.execution.resolveEndpoint(request.target.host, request.target.port)
    const startedAt = this.now()
    const response = await this.client.request(request, endpoint, this.timeoutMs)
    const timing = Math.max(0, this.now() - startedAt)
    const input = RuntimeCaptureRedactor.input("http", request.summary(), request.canonicalInput())
    const steps: RuntimeObservationStep[] = [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: `HTTP ${RuntimeCaptureRedactor.summary(request.summary())}`,
        unknown_reason: "sandbox HTTP request is not linked to a static callable",
        timing_ms: timing,
      },
    ]
    if (response[1] !== null) {
      steps.push({
        kind: "error",
        ref: null,
        linked: false,
        summary: "HTTP request failed before a response was received",
        unknown_reason: "sandbox HTTP failure is not linked to a static callable",
        timing_ms: 0,
      })
      return ok(
        this.observation(
          context,
          input,
          steps,
          "error",
          "HTTP request failed before a response",
          request.redactionMarkers(),
        ),
      )
    }
    const status = response[0].status
    const sinkPayloadSummary = response[0].sinkPayloadSummary
    const payloadSummary = sinkPayloadSummary === null ? "" : `: ${sinkPayloadSummary}`
    steps.push({
      kind: "result",
      ref: null,
      linked: false,
      summary: `HTTP response status ${status}${payloadSummary}`,
      unknown_reason: "sandbox HTTP response is not linked to a static callable",
      timing_ms: 0,
    })
    const redactions = request.redactionMarkers()
    if (sinkPayloadSummary !== null) redactions.push("sink-payload")
    const resultStatus = status >= 200 && status < 400 ? "ok" : "error"
    return ok(this.observation(context, input, steps, resultStatus, `HTTP ${status}`, redactions))
  }

  private observation(
    context: RuntimeCaptureHttpRequest,
    input: RuntimeObservation["input"],
    steps: RuntimeObservationStep[],
    status: RuntimeObservation["result"]["status"],
    summary: string,
    redactions: string[],
  ): RuntimeObservation {
    return {
      id: RuntimeCaptureIdentity.observation(
        context.scenarioId,
        context.sessionId,
        context.sequence,
        input.hash,
      ),
      session_id: context.sessionId,
      sequence: context.sequence,
      basis: "observed",
      input,
      steps,
      result: { status, summary },
      unknowns: [
        "sandbox HTTP request is not linked to static callables",
        "sandbox HTTP response is not attributed to a static callable",
      ],
      redactions,
    }
  }
}
