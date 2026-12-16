import { rm } from "node:fs/promises"
import { createServer } from "node:net"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import { LinuxSandboxNetworkResolver } from "./linux-sandbox-network-resolver"
import { RuntimeNetworkTarget, type RuntimeNetworkEndpoint } from "./sandbox-network-target"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

export interface LinuxSandboxNetworkTools {
  pasta: string
  nft: string
  shell: string
  ipv6: boolean
}

export interface LinuxSandboxResolvedTarget {
  address: string
  family: 4 | 6
  port: number
}

export interface LinuxSandboxPortForward {
  hostPort: number
  guestPort: number
}

export class LinuxSandboxNetworkPlan {
  private cleaned = false

  private constructor(
    readonly hostsPath: string,
    readonly rules: LinuxSandboxResolvedTarget[],
    readonly portForward: LinuxSandboxPortForward | null,
    private readonly ephemeralRoot: string,
  ) {}

  static async prepare(
    scenario: RuntimeCaptureScenario,
    tools: LinuxSandboxNetworkTools,
  ): Promise<Result<LinuxSandboxNetworkPlan, RuntimeSandboxFailure>> {
    const allowlist: RuntimeNetworkTarget[] = []
    for (const entry of scenario.sandbox.network_allowlist) {
      const parsed = RuntimeNetworkTarget.parseEndpoint(entry)
      if (parsed[1] !== null) {
        return fail(
          RuntimeSandboxFailureFactory.invalid(
            `runtime scenario network_allowlist entry is invalid: ${parsed[1]}`,
          ),
        )
      }
      allowlist.push(parsed[0])
    }
    const forward = await this.portForward(scenario)
    if (forward[1] !== null) return fail(forward[1])
    const resolved = await new LinuxSandboxNetworkResolver(tools).resolve(allowlist)
    if (resolved[1] !== null) return fail(resolved[1])
    return ok(
      new LinuxSandboxNetworkPlan(
        resolved[0].hostsPath,
        resolved[0].rules,
        forward[0],
        resolved[0].ephemeralRoot,
      ),
    )
  }

  nftRules(): string[] {
    return [
      'add rule inet spec_capture output oifname "lo" accept',
      "add rule inet spec_capture output ct state established,related accept",
      ...this.rules.map((rule) =>
        rule.family === 4
          ? `add rule inet spec_capture output ip daddr ${rule.address} tcp dport ${rule.port} accept`
          : `add rule inet spec_capture output ip6 daddr ${rule.address} tcp dport ${rule.port} accept`,
      ),
    ]
  }

  tcpPortsSpec(): string {
    if (this.portForward === null) return "none"
    return `127.0.0.1/${this.portForward.hostPort}:${this.portForward.guestPort}`
  }

  resolveEndpoint(host: string, port: number): RuntimeNetworkEndpoint {
    if (
      this.portForward !== null &&
      RuntimeNetworkTarget.isLoopback(host) &&
      port === this.portForward.guestPort
    ) {
      return { host: "127.0.0.1", port: this.portForward.hostPort }
    }
    return { host, port }
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.cleaned) return ok(true)
    this.cleaned = true
    const removed = await attemptAsync(() =>
      rm(this.ephemeralRoot, { recursive: true, force: true }),
    )
    if (removed[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.launch(removed[1]))
    }
    return ok(true)
  }

  private static async portForward(
    scenario: RuntimeCaptureScenario,
  ): Promise<Result<LinuxSandboxPortForward | null, RuntimeSandboxFailure>> {
    if (scenario.readiness.kind === "log") return ok(null)
    const endpoint = await this.readinessEndpoint(scenario)
    if (endpoint[1] !== null) return fail(endpoint[1])
    if (!endpoint[0].loopback) return ok(null)
    const hostPort = await this.freePort()
    if (hostPort[1] !== null) return fail(hostPort[1])
    return ok({ hostPort: hostPort[0], guestPort: endpoint[0].port })
  }

  private static async readinessEndpoint(
    scenario: RuntimeCaptureScenario,
  ): Promise<Result<RuntimeNetworkTarget, RuntimeSandboxFailure>> {
    if (scenario.readiness.kind === "tcp") {
      const parsed = RuntimeNetworkTarget.parseEndpoint(scenario.readiness.target)
      if (parsed[1] !== null) {
        return fail(RuntimeSandboxFailureFactory.invalid(parsed[1]))
      }
      return ok(parsed[0])
    }
    const parsed = RuntimeNetworkTarget.parseHttpUrl(scenario.readiness.target)
    if (parsed[1] !== null) return fail(RuntimeSandboxFailureFactory.invalid(parsed[1]))
    return ok(parsed[0].target)
  }

  private static async freePort(): Promise<Result<number, RuntimeSandboxFailure>> {
    const allocated = await attemptAsync(
      () =>
        new Promise<number>((resolve, reject) => {
          const server = createServer()
          server.once("error", reject)
          server.listen(0, "127.0.0.1", () => {
            const address = server.address()
            if (address === null || typeof address === "string") {
              server.close()
              reject(new Error("cannot allocate sandbox host port"))
              return
            }
            const port = address.port
            server.close(() => resolve(port))
          })
        }),
    )
    if (allocated[1] !== null || allocated[0] === null) {
      return fail(
        RuntimeSandboxFailureFactory.launch(allocated[1] ?? "cannot allocate sandbox host port"),
      )
    }
    return ok(allocated[0])
  }
}
