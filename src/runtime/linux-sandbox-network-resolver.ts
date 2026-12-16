import { lookup } from "node:dns/promises"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { isIP } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { LinuxSandboxNetworkTools, LinuxSandboxResolvedTarget } from "./linux-sandbox-network"
import { RuntimeNetworkTarget } from "./sandbox-network-target"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

interface ResolvedAddress {
  address: string
  family: 4 | 6
  hostname: string | null
}

export class LinuxSandboxNetworkResolver {
  constructor(private readonly tools: LinuxSandboxNetworkTools) {}

  async resolve(
    allowlist: RuntimeNetworkTarget[],
  ): Promise<
    Result<
      { rules: LinuxSandboxResolvedTarget[]; hostsPath: string; ephemeralRoot: string },
      RuntimeSandboxFailure
    >
  > {
    const rules = new Map<string, LinuxSandboxResolvedTarget>()
    const hostnames = new Map<string, string[]>()
    for (const target of allowlist) {
      const addresses = await this.resolveTarget(target)
      if (addresses[1] !== null) return fail(addresses[1])
      for (const address of addresses[0]) {
        const key = `${address.address}:${target.port}`
        if (!rules.has(key)) {
          rules.set(key, { address: address.address, family: address.family, port: target.port })
        }
        if (address.hostname !== null) {
          const current = hostnames.get(address.hostname) ?? []
          if (!current.includes(address.address)) current.push(address.address)
          hostnames.set(address.hostname, current)
        }
      }
    }
    const hosts = await this.writeHosts(hostnames)
    if (hosts[1] !== null) return fail(hosts[1])
    return ok({
      rules: [...rules.values()],
      hostsPath: hosts[0].path,
      ephemeralRoot: hosts[0].root,
    })
  }

  private async resolveTarget(
    target: RuntimeNetworkTarget,
  ): Promise<Result<ResolvedAddress[], RuntimeSandboxFailure>> {
    const literalFamily = isIP(target.host)
    if (literalFamily === 4 || literalFamily === 6) {
      if (literalFamily === 6 && !this.tools.ipv6) {
        return fail(
          RuntimeSandboxFailureFactory.unsupported("sandbox network policy does not support IPv6"),
        )
      }
      return ok([{ address: target.host, family: literalFamily, hostname: null }])
    }
    const lookedUp = await attemptAsync(() => lookup(target.host, { all: true, verbatim: false }))
    if (lookedUp[1] !== null || lookedUp[0] === null || lookedUp[0].length === 0) {
      return fail(
        RuntimeSandboxFailureFactory.invalid(
          `runtime scenario network_allowlist host cannot be resolved: ${target.host}`,
        ),
      )
    }
    const addresses: ResolvedAddress[] = []
    for (const entry of lookedUp[0]) {
      if (entry.family === 4) {
        addresses.push({ address: entry.address, family: 4, hostname: target.host })
      } else if (entry.family === 6 && this.tools.ipv6) {
        addresses.push({ address: entry.address, family: 6, hostname: target.host })
      }
    }
    if (addresses.length === 0) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported("sandbox network policy does not support IPv6"),
      )
    }
    return ok(addresses)
  }

  private async writeHosts(
    hostnames: Map<string, string[]>,
  ): Promise<Result<{ path: string; root: string }, RuntimeSandboxFailure>> {
    const created = await attemptAsync(() => mkdtemp(join(tmpdir(), "spec-framework-network-")))
    if (created[1] !== null || created[0] === null) {
      return fail(
        RuntimeSandboxFailureFactory.launch(
          created[1] ?? "network sandbox workspace is unavailable",
        ),
      )
    }
    const root = created[0]
    const lines = ["127.0.0.1 localhost", "::1 localhost"]
    for (const [hostname, addresses] of hostnames) {
      for (const address of addresses) lines.push(`${address} ${hostname}`)
    }
    const path = join(root, "hosts")
    const written = await attemptAsync(() =>
      writeFile(path, `${lines.join("\n")}\n`, { mode: 0o644 }),
    )
    if (written[1] !== null) {
      await attemptAsync(() => rm(root, { recursive: true, force: true }))
      return fail(RuntimeSandboxFailureFactory.launch(written[1]))
    }
    return ok({ path, root })
  }
}
