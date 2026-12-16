import { fail, ok, type Result } from "../core/result"
import type { RuntimeReadinessConfig } from "./capture-scenario"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxFailure,
  type RuntimeSandboxProcess,
} from "./sandbox-types"

export class RuntimeSandboxReadiness {
  async wait(
    process: RuntimeSandboxProcess,
    readiness: RuntimeReadinessConfig,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
    if (readiness.kind !== "log") {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          `readiness check ${readiness.kind} is not supported`,
        ),
      )
    }
    const outcome = await process.output.waitForText(readiness.target, readiness.timeout_ms)
    if (outcome === "matched") return ok(true)
    if (outcome === "timeout") {
      return fail(
        RuntimeSandboxFailureFactory.readiness(
          `sandbox readiness timed out after ${readiness.timeout_ms}ms`,
        ),
      )
    }
    return fail(
      RuntimeSandboxFailureFactory.readiness("sandbox output ended before readiness target"),
    )
  }
}
