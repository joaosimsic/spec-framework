import { GeneratedSpecOrder } from "./canonical"
import { GENERATED_SPEC_VERSION, type GeneratedSpec } from "./types"
import { GeneratedSpecValidator } from "./validator"

export type GeneratedSpecState = "current" | "stale" | "invalid" | "missing"

export interface GeneratedSpecInspection {
  state: GeneratedSpecState
  spec: GeneratedSpec | null
  reason: string | null
}

export class GeneratedSpecFreshness {
  private readonly validator = new GeneratedSpecValidator()

  inspect(value: unknown): GeneratedSpecInspection {
    if (value === null || value === undefined) {
      return this.missing()
    }
    if (!this.isRecord(value)) {
      return this.failure("invalid", "generated spec must be an object")
    }
    if (value["version"] !== GENERATED_SPEC_VERSION) {
      return this.failure(
        "stale",
        `generated spec version ${String(value["version"])} is stale; expected ${GENERATED_SPEC_VERSION}`,
      )
    }
    const [validated, validationError] = this.validator.check(value)
    if (validationError !== null || validated === null) {
      return this.failure("invalid", validationError ?? "generated spec is invalid")
    }
    const [, referenceError] = this.validator.checkReferences(validated)
    if (referenceError !== null) {
      return this.failure("invalid", referenceError)
    }

    return { state: "current", spec: GeneratedSpecOrder.apply(validated), reason: null }
  }

  private missing(): GeneratedSpecInspection {
    return { state: "missing", spec: null, reason: "generated spec is missing" }
  }

  private failure(state: "stale" | "invalid", reason: string): GeneratedSpecInspection {
    return { state, spec: null, reason }
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
