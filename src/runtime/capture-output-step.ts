import type { RuntimeObservationStep } from "./capture-types"

export interface RuntimeSandboxOutputContext {
  after: string
  subject: string
}

export class RuntimeCaptureOutputStep {
  static append(
    steps: RuntimeObservationStep[],
    unknowns: string[],
    redactions: string[],
    observed: {
      stdoutCharacters: number
      stderrCharacters: number
      truncated: boolean
      sinkPayloadSummary: string | null
    },
    context: RuntimeSandboxOutputContext,
  ): void {
    if (observed.stdoutCharacters + observed.stderrCharacters === 0 && !observed.truncated) return
    const payloadSummary =
      observed.sinkPayloadSummary === null ? "" : `: ${observed.sinkPayloadSummary}`
    steps.push({
      kind: "unknown",
      ref: null,
      linked: false,
      summary: `Observed sandbox output after ${context.after}: ${observed.stdoutCharacters} stdout characters, ${observed.stderrCharacters} stderr characters${payloadSummary}`,
      unknown_reason: `sandbox ${context.subject} output is not linked to static callables`,
      timing_ms: 0,
    })
    unknowns.push(`sandbox ${context.subject} output is not attributed to a specific callable`)
    redactions.push("sandbox-output")
    if (observed.sinkPayloadSummary !== null) redactions.push("sink-payload")
    if (observed.truncated) unknowns.push("sandbox output buffer was truncated after this input")
  }
}
