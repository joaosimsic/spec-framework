import type { RuntimeCaptureScenario, RuntimeReadinessConfig } from "./capture-scenario"
import { RuntimeNetworkTarget } from "./sandbox-network-target"

export class RuntimeHttpTargetPolicy {
  static error(scenario: RuntimeCaptureScenario, target: RuntimeNetworkTarget): string | null {
    if (!target.loopback) return this.allowlistError(scenario, target)
    const readiness = this.readinessTarget(scenario.readiness)
    if (readiness === null) {
      return "HTTP loopback target requires tcp or http readiness for the same port"
    }
    if (!readiness.loopback || readiness.port !== target.port) {
      return "HTTP loopback target requires tcp or http readiness for the same port"
    }
    return null
  }

  private static allowlistError(
    scenario: RuntimeCaptureScenario,
    target: RuntimeNetworkTarget,
  ): string | null {
    const allowed = scenario.sandbox.network_allowlist.some((entry) => {
      const parsed = RuntimeNetworkTarget.parseEndpoint(entry)
      return parsed[1] === null && parsed[0].matches(target)
    })
    return allowed ? null : "HTTP target must be loopback or listed in network_allowlist"
  }

  private static readinessTarget(readiness: RuntimeReadinessConfig): RuntimeNetworkTarget | null {
    switch (readiness.kind) {
      case "log":
        return null
      case "tcp": {
        const parsed = RuntimeNetworkTarget.parseEndpoint(readiness.target)
        return parsed[1] === null ? parsed[0] : null
      }
      case "http": {
        const parsed = RuntimeNetworkTarget.parseHttpUrl(readiness.target)
        return parsed[1] === null ? parsed[0].target : null
      }
      default: {
        const exhaustive: never = readiness.kind
        return exhaustive
      }
    }
  }
}
