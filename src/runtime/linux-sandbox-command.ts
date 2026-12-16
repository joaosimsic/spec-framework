import { realpath } from "node:fs/promises"
import { isAbsolute, relative, resolve } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import type { LinuxSandboxNetworkPlan, LinuxSandboxNetworkTools } from "./linux-sandbox-network"
import type { LinuxSandboxToolchain } from "./linux-sandbox-toolchain"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

export interface LinuxSandboxCommand {
  command: string[]
  environment: Record<string, string>
}

export class LinuxSandboxCommandFactory {
  constructor(
    private readonly toolchain: LinuxSandboxToolchain,
    private readonly repositoryRoot: string,
  ) {}

  async build(
    scenario: RuntimeCaptureScenario,
    workspacePath: string,
    environment: Record<string, string>,
    network: LinuxSandboxNetworkPlan | null,
  ): Promise<Result<LinuxSandboxCommand, RuntimeSandboxFailure>> {
    if (network !== null && this.toolchain.network === null) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          "sandbox backend cannot enforce network policy or network readiness",
        ),
      )
    }
    const executable = await this.executable(scenario.command)
    if (executable[1] !== null) return fail(executable[1])
    const cpuList = this.cpuList(scenario.sandbox.limits.cpu)
    if (cpuList[1] !== null) return fail(cpuList[1])
    const limits = scenario.sandbox.limits
    const bwrap = [
      "--unshare-all",
      ...(network === null ? [] : ["--share-net"]),
      "--die-with-parent",
      "--new-session",
      "--unshare-user",
      "--cap-drop",
      "ALL",
      "--disable-userns",
      ...this.toolchain.systemMounts,
      ...(network === null ? [] : ["--ro-bind", network.hostsPath, "/etc/hosts"]),
      scenario.sandbox.filesystem === "copy" ? "--bind" : "--ro-bind",
      workspacePath,
      "/workspace",
      "--tmpfs",
      "/tmp",
      "--proc",
      "/proc",
      "--dev",
      "/dev",
      "--chdir",
      this.sandboxWorkingDirectory(scenario.cwd),
      "--",
      executable[0],
      ...scenario.args,
    ]
    const sandboxCommand = [this.toolchain.bubblewrap, ...bwrap]
    const sandboxed =
      network === null || this.toolchain.network === null
        ? sandboxCommand
        : this.pastaCommand(network, this.toolchain.network, sandboxCommand)
    const command = [
      this.toolchain.prlimit,
      `--as=${limits.memory_mb * 1024 * 1024}`,
      `--cpu=${Math.max(1, Math.ceil(limits.timeout_ms / 1000))}`,
      "--",
      this.toolchain.taskset,
      "-c",
      cpuList[0],
      ...sandboxed,
    ]

    return ok({ command, environment })
  }

  private pastaCommand(
    plan: LinuxSandboxNetworkPlan,
    tools: LinuxSandboxNetworkTools,
    sandboxCommand: string[],
  ): string[] {
    const script = [
      "set -eu",
      'nft_bin="$1"',
      'bwrap_bin="$2"',
      "shift 2",
      '"$nft_bin" add table inet spec_capture',
      `"$nft_bin" 'add chain inet spec_capture output { type filter hook output priority 0; policy drop; }'`,
      ...plan.nftRules().map((rule) => `"$nft_bin" '${rule}'`),
      'exec "$bwrap_bin" "$@"',
    ].join("\n")
    const bubblewrap = sandboxCommand[0]
    if (bubblewrap === undefined) return sandboxCommand
    return [
      tools.pasta,
      ...(tools.ipv6 ? [] : ["-4"]),
      "--config-net",
      "--tcp-ports",
      plan.tcpPortsSpec(),
      "--udp-ports",
      "none",
      "--",
      tools.shell,
      "-c",
      script,
      "sh",
      tools.nft,
      bubblewrap,
      ...sandboxCommand.slice(1),
    ]
  }

  private async executable(command: string): Promise<Result<string, RuntimeSandboxFailure>> {
    if (command.startsWith("/")) {
      return fail(
        RuntimeSandboxFailureFactory.invalid(
          "runtime scenario command must not be an absolute path",
        ),
      )
    }
    if (command.includes("/")) {
      const target = resolve(this.repositoryRoot, command)
      const relativePath = relative(this.repositoryRoot, target)
      if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
        return fail(
          RuntimeSandboxFailureFactory.invalid("runtime scenario command escapes the repository"),
        )
      }
      return ok(`/workspace/${relativePath.split("\\").join("/")}`)
    }
    const located = Bun.which(command)
    if (located === null) {
      return fail(
        RuntimeSandboxFailureFactory.invalid(`runtime scenario command not found: ${command}`),
      )
    }
    const canonical = await attemptAsync(() => realpath(located))
    if (canonical[1] !== null || canonical[0] === null) {
      return fail(
        RuntimeSandboxFailureFactory.invalid(`cannot resolve runtime scenario command: ${command}`),
      )
    }
    if (this.isInsideRepository(canonical[0])) {
      const relativePath = relative(this.repositoryRoot, canonical[0])
      return ok(`/workspace/${relativePath.split("\\").join("/")}`)
    }
    if (this.isSystemExecutable(canonical[0])) return ok(canonical[0])

    return fail(
      RuntimeSandboxFailureFactory.unsupported(
        `runtime scenario command is outside approved system paths: ${command}`,
      ),
    )
  }

  private isInsideRepository(path: string): boolean {
    const relativePath = relative(this.repositoryRoot, path)
    return !relativePath.startsWith("..") && !isAbsolute(relativePath)
  }

  private isSystemExecutable(path: string): boolean {
    return ["/usr/", "/nix/store/", "/bin/", "/sbin/", "/lib/", "/lib64/"].some((prefix) =>
      path.startsWith(prefix),
    )
  }

  private cpuList(cpu: number): Result<string, RuntimeSandboxFailure> {
    const count = Math.max(1, Math.floor(cpu))
    const selected = this.toolchain.cpuNumbers.slice(0, count)
    if (selected.length === 0) {
      return fail(
        RuntimeSandboxFailureFactory.unavailable("sandbox has no allowed CPUs to schedule on"),
      )
    }
    return ok(selected.join(","))
  }

  private sandboxWorkingDirectory(workingDirectory: string): string {
    if (workingDirectory === ".") return "/workspace"
    return `/workspace/${workingDirectory.split("\\").join("/")}`
  }
}
