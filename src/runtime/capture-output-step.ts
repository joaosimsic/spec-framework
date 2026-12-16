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
    observed: { stdoutCharacters: number; stderrCharacters: number; truncated: boolean },
    context: RuntimeSandboxOutputContext,
  ): void {
    if (observed.stdoutCharacters + observed.stderrCharacters === 0 && !observed.truncated) return
    steps.push({
      kind: "unknown",
      ref: null,
      linked: false,
      summary: `Observed sandbox output after ${context.after}: ${observed.stdoutCharacters} stdout characters, ${observed.stderrCharacters} stderr characters`,
      unknown_reason: `sandbox ${context.subject} output is not linked to static callables`,
      timing_ms: 0,
    })
    unknowns.push(`sandbox ${context.subject} output is not attributed to a specific callable`)
    redactions.push("sandbox-output")
    if (observed.truncated) unknowns.push("sandbox output buffer was truncated after this input")
  }
}
