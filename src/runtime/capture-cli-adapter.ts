import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureIdentity } from "./capture-hash"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import type { RuntimeObservation, RuntimeObservationStep } from "./capture-types"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxExecution,
  type RuntimeSandboxFailure,
} from "./sandbox-types"

export interface RuntimeCaptureCliAdapterOptions {
  now?: () => number
  outputWaitMs?: number
}

export interface RuntimeCaptureCliRequest {
  scenarioId: string
  sessionId: string
  sequence: number
  input: string
  execution: RuntimeSandboxExecution
}

const MAX_CLI_INPUT_CHARACTERS = 16384

const DEFAULT_OUTPUT_WAIT_MS = 100

export class RuntimeCaptureCliAdapter {
  private readonly now: () => number
  private readonly outputWaitMs: number

  constructor(options: RuntimeCaptureCliAdapterOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.outputWaitMs = options.outputWaitMs ?? DEFAULT_OUTPUT_WAIT_MS
  }

  async send(
    request: RuntimeCaptureCliRequest,
  ): Promise<Result<RuntimeObservation, RuntimeSandboxFailure>> {
    const invalid = this.validationError(request.input)
    if (invalid !== null) return fail(RuntimeSandboxFailureFactory.invalid(invalid))
    const mark = request.execution.output.mark()
    const startedAt = this.now()
    const payload = request.input.endsWith("\n") ? request.input : `${request.input}\n`
    const written = await request.execution.writeInput(payload)
    if (written[1] !== null) return fail(written[1])
    const timing = Math.max(0, this.now() - startedAt)
    const observed = await request.execution.output.waitForOutput(mark, this.outputWaitMs)
    const input = RuntimeCaptureRedactor.input("cli", "CLI input", request.input)
    const steps: RuntimeObservationStep[] = [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: `CLI input delivered to sandbox stdin (${request.input.length} chars)`,
        unknown_reason: "sandbox CLI stdin is not linked to a static callable",
        timing_ms: timing,
      },
    ]
    const unknowns = ["sandbox CLI execution is not linked to static callables"]
    const redactions = ["cli-input"]
    this.outputStep(steps, observed, unknowns, redactions)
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
        summary: "CLI input delivered; callable-level outcome is not observable",
      },
      unknowns,
      redactions,
    })
  }

  private outputStep(
    steps: RuntimeObservationStep[],
    observed: { stdoutCharacters: number; stderrCharacters: number; truncated: boolean },
    unknowns: string[],
    redactions: string[],
  ): void {
    if (observed.stdoutCharacters + observed.stderrCharacters === 0 && !observed.truncated) return
    steps.push({
      kind: "unknown",
      ref: null,
      linked: false,
      summary: `Observed sandbox output after CLI input: ${observed.stdoutCharacters} stdout characters, ${observed.stderrCharacters} stderr characters`,
      unknown_reason: "sandbox CLI output is not linked to static callables",
      timing_ms: 0,
    })
    unknowns.push("sandbox CLI output is not attributed to a specific callable")
    redactions.push("sandbox-output")
    if (observed.truncated) unknowns.push("sandbox output buffer was truncated after this input")
  }

  private validationError(input: string): string | null {
    if (input.trim() === "") return "CLI input must be non-empty"
    if (input.length > MAX_CLI_INPUT_CHARACTERS) {
      return `CLI input exceeds ${MAX_CLI_INPUT_CHARACTERS} characters`
    }
    return null
  }
}
