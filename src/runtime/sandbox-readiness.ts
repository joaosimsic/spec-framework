import { fail, ok, type Result } from "../core/result"
import type { RuntimeReadinessConfig } from "./capture-scenario"
import { RuntimeSandboxNetworkProbe } from "./sandbox-network-probe"
import { RuntimeNetworkTarget } from "./sandbox-network-target"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxFailure,
  type RuntimeSandboxProcess,
} from "./sandbox-types"

export class RuntimeSandboxReadiness {
  private readonly probe = new RuntimeSandboxNetworkProbe()

  async wait(
    process: RuntimeSandboxProcess,
    readiness: RuntimeReadinessConfig,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
    switch (readiness.kind) {
      case "log":
        return this.waitForLog(process, readiness)
      case "tcp":
        return this.waitForTcp(process, readiness)
      case "http":
        return this.waitForHttp(process, readiness)
      default: {
        const exhaustive: never = readiness.kind
        return fail(
          RuntimeSandboxFailureFactory.unsupported(
            `readiness check ${exhaustive} is not supported`,
          ),
        )
      }
    }
  }

  private async waitForLog(
    process: RuntimeSandboxProcess,
    readiness: RuntimeReadinessConfig,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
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

  private async waitForTcp(
    process: RuntimeSandboxProcess,
    readiness: RuntimeReadinessConfig,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
    const parsed = RuntimeNetworkTarget.parseEndpoint(readiness.target)
    if (parsed[1] !== null) {
      return fail(
        RuntimeSandboxFailureFactory.invalid("runtime scenario readiness target is invalid"),
      )
    }
    const endpoint = process.resolveEndpoint(parsed[0].host, parsed[0].port)
    return this.waitForNetwork(process, readiness.timeout_ms, (timeoutMs) =>
      this.probe.tcp(endpoint, timeoutMs),
    )
  }

  private async waitForHttp(
    process: RuntimeSandboxProcess,
    readiness: RuntimeReadinessConfig,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
    const parsed = RuntimeNetworkTarget.parseHttpUrl(readiness.target)
    if (parsed[1] !== null) {
      return fail(
        RuntimeSandboxFailureFactory.invalid("runtime scenario readiness target is invalid"),
      )
    }
    const original = parsed[0].target
    const endpoint = process.resolveEndpoint(original.host, original.port)
    const probeUrl = new URL(parsed[0].url.toString())
    probeUrl.hostname = endpoint.host
    probeUrl.port = String(endpoint.port)
    return this.waitForNetwork(process, readiness.timeout_ms, (timeoutMs) =>
      this.probe.http(probeUrl, original, endpoint, timeoutMs),
    )
  }

  private async waitForNetwork(
    process: RuntimeSandboxProcess,
    timeoutMs: number,
    check: (attemptTimeoutMs: number) => Promise<boolean>,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
    const deadline = Date.now() + timeoutMs
    let exited = false
    void process.exited.then(() => {
      exited = true
    })
    while (true) {
      if (exited) {
        return fail(
          RuntimeSandboxFailureFactory.readiness("sandbox process exited before readiness"),
        )
      }
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        return fail(
          RuntimeSandboxFailureFactory.readiness(
            `sandbox readiness timed out after ${timeoutMs}ms`,
          ),
        )
      }
      const ready = await check(Math.min(500, remaining))
      if (exited) {
        return fail(
          RuntimeSandboxFailureFactory.readiness("sandbox process exited before readiness"),
        )
      }
      if (ready) return ok(true)
      const wait = Math.min(50, Math.max(0, deadline - Date.now()))
      if (wait > 0) await Bun.sleep(wait)
    }
  }
}
