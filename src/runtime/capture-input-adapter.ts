import { fail, type Result } from "../core/result"
import { RuntimeCaptureCliAdapter } from "./capture-cli-adapter"
import { RuntimeCaptureHttpAdapter } from "./capture-http-adapter"
import { RuntimeHttpRequest } from "./capture-http-request"
import { RuntimeCaptureQueueAdapter } from "./capture-queue-adapter"
import { RuntimeQueueEvent } from "./capture-queue-event"
import type { RuntimeCaptureAdapterKind, RuntimeCaptureScenario } from "./capture-scenario"
import type { RuntimeCaptureLinkRequest } from "./capture-static-types"
import type { RuntimeCaptureInput, RuntimeObservation } from "./capture-types"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxExecution,
  type RuntimeSandboxFailure,
} from "./sandbox-types"

export interface RuntimeCaptureInputAdapterContext {
  scenario: RuntimeCaptureScenario
  sessionId: string
  sequence: number
  input: RuntimeCaptureInput
  execution: RuntimeSandboxExecution
}

export interface RuntimeCaptureInputAdapter {
  readonly adapter: string
  send(
    context: RuntimeCaptureInputAdapterContext,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>>
  linkRequest?(
    input: RuntimeCaptureInput,
    scenario: RuntimeCaptureScenario,
  ): RuntimeCaptureLinkRequest | null
}

export type RuntimeCaptureInputAdapterRegistry = Readonly<
  Record<string, RuntimeCaptureInputAdapter>
>

export class RuntimeCaptureCliInputAdapter implements RuntimeCaptureInputAdapter {
  readonly adapter = "cli"
  private readonly captureAdapter = new RuntimeCaptureCliAdapter()

  async send(
    context: RuntimeCaptureInputAdapterContext,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    if (context.input.adapter !== "cli") {
      return fail(
        RuntimeSandboxFailureFactory.invalid("CLI capture input adapter received a non-CLI input"),
      )
    }
    return this.captureAdapter.send({
      scenarioId: context.scenario.id,
      sessionId: context.sessionId,
      sequence: context.sequence,
      input: context.input.input,
      execution: context.execution,
    })
  }

  linkRequest(
    input: RuntimeCaptureInput,
    scenario: RuntimeCaptureScenario,
  ): RuntimeCaptureLinkRequest | null {
    if (input.adapter !== "cli") return null
    return { adapter: "cli", command: scenario.command, args: scenario.args }
  }
}

export class RuntimeCaptureHttpInputAdapter implements RuntimeCaptureInputAdapter {
  readonly adapter = "http"
  private readonly captureAdapter = new RuntimeCaptureHttpAdapter()

  async send(
    context: RuntimeCaptureInputAdapterContext,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    if (context.input.adapter !== "http") {
      return fail(
        RuntimeSandboxFailureFactory.invalid(
          "HTTP capture input adapter received a non-HTTP input",
        ),
      )
    }
    return this.captureAdapter.send({
      scenarioId: context.scenario.id,
      sessionId: context.sessionId,
      sequence: context.sequence,
      request: context.input.request,
      scenario: context.scenario,
      execution: context.execution,
    })
  }

  linkRequest(input: RuntimeCaptureInput): RuntimeCaptureLinkRequest | null {
    if (input.adapter !== "http") return null
    const parsedRequest = RuntimeHttpRequest.parse(input.request)
    if (parsedRequest[1] !== null || parsedRequest[0] === null) return null
    return {
      adapter: "http",
      method: parsedRequest[0].method,
      path: parsedRequest[0].url.pathname,
    }
  }
}

export class RuntimeCaptureQueueInputAdapter implements RuntimeCaptureInputAdapter {
  readonly adapter = "queue"
  private readonly captureAdapter = new RuntimeCaptureQueueAdapter()

  async send(
    context: RuntimeCaptureInputAdapterContext,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    if (context.input.adapter !== "queue") {
      return fail(
        RuntimeSandboxFailureFactory.invalid(
          "queue capture input adapter received a non-queue input",
        ),
      )
    }
    return this.captureAdapter.send({
      scenarioId: context.scenario.id,
      sessionId: context.sessionId,
      sequence: context.sequence,
      event: context.input.event,
      execution: context.execution,
    })
  }

  linkRequest(input: RuntimeCaptureInput): RuntimeCaptureLinkRequest | null {
    if (input.adapter !== "queue") return null
    const parsedEvent = RuntimeQueueEvent.parse(input.event)
    if (parsedEvent[1] !== null || parsedEvent[0] === null) return null
    return { adapter: "queue", topic: parsedEvent[0].topic }
  }
}

export const RUNTIME_CAPTURE_DEFAULT_INPUT_ADAPTERS: RuntimeCaptureInputAdapterRegistry = {
  cli: new RuntimeCaptureCliInputAdapter(),
  http: new RuntimeCaptureHttpInputAdapter(),
  queue: new RuntimeCaptureQueueInputAdapter(),
} satisfies Record<RuntimeCaptureAdapterKind, RuntimeCaptureInputAdapter>
