import { fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
} from "./sandbox-types"

export class RuntimeSandboxPolicyChecker {
  static check(
    scenario: RuntimeCaptureScenario,
    capabilities: RuntimeSandboxCapabilities,
  ): Result<true, RuntimeSandboxFailure> {
    if (!capabilities.filesystems.includes(scenario.sandbox.filesystem)) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          `sandbox backend ${capabilities.backend} does not support ${scenario.sandbox.filesystem} filesystem policy`,
        ),
      )
    }
    if (scenario.sandbox.network_allowlist.length > 0 && !capabilities.network_allowlist) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          `sandbox backend ${capabilities.backend} cannot enforce a network allowlist`,
        ),
      )
    }
    if (!capabilities.readiness.includes(scenario.readiness.kind)) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          `sandbox backend ${capabilities.backend} does not support ${scenario.readiness.kind} readiness checks`,
        ),
      )
    }
    if (!capabilities.limits.wall_clock) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          "sandbox backend cannot enforce wall-clock limits",
        ),
      )
    }
    if (!capabilities.limits.memory) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported("sandbox backend cannot enforce memory limits"),
      )
    }
    if (!capabilities.limits.cpu) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported("sandbox backend cannot enforce CPU limits"),
      )
    }

    return ok(true)
  }

  static environment(
    allowlist: string[],
    environment: Record<string, string | undefined>,
  ): Record<string, string> {
    const selected: Record<string, string> = {}
    for (const name of allowlist) {
      const value = environment[name]
      if (value !== undefined) selected[name] = value
    }

    return selected
  }
}
