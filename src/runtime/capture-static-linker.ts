import type { RuntimeCaptureLinkResolution } from "./capture-static-types"
import type { RuntimeObservation, RuntimeObservationStep } from "./capture-types"

const GENERIC_UNKNOWNS = {
  http: [
    "sandbox HTTP request is not linked to static callables",
    "sandbox HTTP response is not attributed to a static callable",
  ],
  cli: ["sandbox CLI execution is not linked to static callables"],
  queue: ["sandbox queue event delivery is not linked to a static callable"],
} as const

const LINKAGE_SCOPE_UNKNOWN =
  "static entry-point linkage does not prove internal callable execution was observed"

export class RuntimeCaptureStaticLinker {
  static apply(
    observation: RuntimeObservation,
    adapter: "http" | "cli" | "queue",
    resolution: RuntimeCaptureLinkResolution,
  ): RuntimeObservation {
    if (observation.input.adapter !== adapter) return observation
    const linked = resolution.linked
    const primaryReason = linked ? null : resolution.reason
    const steps = observation.steps.map((step) =>
      this.primaryStep(adapter, step)
        ? this.linkedStep(
            step,
            linked ? resolution.entry_point.nodeId : null,
            linked,
            primaryReason,
          )
        : step,
    )
    const generic = new Set<string>(GENERIC_UNKNOWNS[adapter])
    const retained = observation.unknowns.filter((unknown) => !generic.has(unknown))
    const extra = linked ? LINKAGE_SCOPE_UNKNOWN : resolution.reason
    const unknowns = [...new Set([...retained, extra])]

    return { ...observation, steps, unknowns }
  }

  private static primaryStep(
    adapter: "http" | "cli" | "queue",
    step: RuntimeObservationStep,
  ): boolean {
    if (adapter === "http") {
      return step.kind === "call" || step.kind === "result" || step.kind === "error"
    }
    return step.kind === "call"
  }

  private static linkedStep(
    step: RuntimeObservationStep,
    ref: string | null,
    linked: boolean,
    unknownReason: string | null,
  ): RuntimeObservationStep {
    if (linked && ref !== null) {
      return { ...step, ref, linked: true, unknown_reason: null }
    }
    return { ...step, ref: null, linked: false, unknown_reason: unknownReason }
  }
}
