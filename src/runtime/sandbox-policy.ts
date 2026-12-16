import { fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import { RuntimeNetworkTarget } from "./sandbox-network-target"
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
    const readinessTarget = this.readinessTargetError(scenario)
    if (readinessTarget !== null) {
      return fail(RuntimeSandboxFailureFactory.invalid(readinessTarget))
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

  private static readinessTargetError(scenario: RuntimeCaptureScenario): string | null {
    const target = this.readinessTarget(scenario)
    if (target[1] !== null) return target[1]
    const current = target[0]
    if (current === null || current.loopback) return null
    const allowed = scenario.sandbox.network_allowlist.map((entry) =>
      RuntimeNetworkTarget.parseEndpoint(entry),
    )
    const matches = allowed.some((entry) => entry[1] === null && entry[0].matches(current))
    if (!matches) {
      return "runtime scenario readiness target must be loopback or listed in network_allowlist"
    }
    return null
  }

  private static readinessTarget(
    scenario: RuntimeCaptureScenario,
  ): Result<RuntimeNetworkTarget | null, string> {
    switch (scenario.readiness.kind) {
      case "log":
        return ok(null)
      case "tcp": {
        const parsed = RuntimeNetworkTarget.parseEndpoint(scenario.readiness.target)
        if (parsed[1] !== null) return fail("runtime scenario readiness target is invalid")
        return ok(parsed[0])
      }
      case "http": {
        const parsed = RuntimeNetworkTarget.parseHttpUrl(scenario.readiness.target)
        if (parsed[1] !== null) return fail("runtime scenario readiness target is invalid")
        return ok(parsed[0].target)
      }
      default: {
        const exhaustive: never = scenario.readiness.kind
        return fail(`runtime scenario readiness kind is invalid: ${exhaustive}`)
      }
    }
  }
}
