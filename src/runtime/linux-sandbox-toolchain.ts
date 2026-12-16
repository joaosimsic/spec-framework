import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { LinuxSandboxNetworkTools } from "./linux-sandbox-network"
import { LinuxSandboxSystem } from "./linux-sandbox-system"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

export interface LinuxSandboxToolchain {
  bubblewrap: string
  prlimit: string
  taskset: string
  cpuNumbers: number[]
  systemMounts: string[]
  network: LinuxSandboxNetworkTools | null
}

export class LinuxSandboxToolchainLoader {
  private readonly system = new LinuxSandboxSystem()

  async load(): Promise<Result<LinuxSandboxToolchain, RuntimeSandboxFailure>> {
    if (process.platform !== "linux") {
      return fail(
        RuntimeSandboxFailureFactory.unavailable(
          `OS sandbox backend is unavailable on ${process.platform}`,
        ),
      )
    }
    const bubblewrap = Bun.which("bwrap")
    const prlimit = Bun.which("prlimit")
    const taskset = Bun.which("taskset")
    if (bubblewrap === null || prlimit === null || taskset === null) {
      return fail(
        RuntimeSandboxFailureFactory.unavailable(
          "OS sandbox backend requires bwrap, prlimit, and taskset",
        ),
      )
    }
    const cpuNumbers = await this.system.cpuNumbers()
    if (cpuNumbers[1] !== null) return fail(cpuNumbers[1])
    const systemMounts = await this.system.mounts()
    if (systemMounts[1] !== null) return fail(systemMounts[1])
    const probe = await this.probeBubblewrap(bubblewrap)
    if (probe[1] !== null) return fail(probe[1])
    const network = await this.networkTools()

    return ok({
      bubblewrap,
      prlimit,
      taskset,
      cpuNumbers: cpuNumbers[0],
      systemMounts: systemMounts[0],
      network,
    })
  }

  private async networkTools(): Promise<LinuxSandboxNetworkTools | null> {
    const pasta = Bun.which("pasta")
    const nft = Bun.which("nft")
    const shell = Bun.which("sh")
    if (pasta === null || nft === null || shell === null) return null
    const detected = await this.probeNetwork(pasta, nft, [])
    if (detected[1] !== null || detected[0] === null) return null
    const ipv6 = !detected[0].stderr.includes("IPv6 is disabled")
    if (!ipv6) {
      const ipv4Only = await this.probeNetwork(pasta, nft, ["-4"])
      if (ipv4Only[1] !== null) return null
    }
    return { pasta, nft, shell, ipv6 }
  }

  private async probeNetwork(
    pasta: string,
    nft: string,
    flags: string[],
  ): Promise<Result<{ stderr: string }, string>> {
    const spawned = attempt(() =>
      Bun.spawn(
        [
          pasta,
          ...flags,
          "--config-net",
          "--tcp-ports",
          "none",
          "--udp-ports",
          "none",
          "--",
          nft,
          "add",
          "table",
          "inet",
          "spec_probe",
        ],
        { env: {}, stdin: "ignore", stdout: "ignore", stderr: "pipe" },
      ),
    )
    if (spawned[1] !== null || spawned[0] === null) {
      return fail(spawned[1] ?? "network sandbox probe did not start")
    }
    const child = spawned[0]
    let timer: ReturnType<typeof setTimeout> | null = null
    const timeout = new Promise<"timeout">((resolveTimeout) => {
      timer = setTimeout(() => resolveTimeout("timeout"), 5000)
    })
    const outcome = await Promise.race([child.exited.then((code) => code), timeout])
    if (timer !== null) clearTimeout(timer)
    if (outcome === "timeout") {
      child.kill("SIGKILL")
      return fail("network sandbox probe timed out")
    }
    const stderr =
      child.stderr instanceof ReadableStream
        ? await attemptAsync(() => new Response(child.stderr).text())
        : ok("")
    if (outcome !== 0) return fail(`network sandbox probe failed with exit code ${outcome}`)
    return ok({ stderr: stderr[0] ?? "" })
  }

  private async probeBubblewrap(bubblewrap: string): Promise<Result<true, RuntimeSandboxFailure>> {
    const truePath = Bun.which("true")
    if (truePath === null) {
      return fail(RuntimeSandboxFailureFactory.unavailable("system true command is unavailable"))
    }
    const spawned = attempt(() =>
      Bun.spawn(
        [
          bubblewrap,
          "--unshare-all",
          "--unshare-user",
          "--die-with-parent",
          "--new-session",
          "--cap-drop",
          "ALL",
          "--disable-userns",
          "--ro-bind",
          "/",
          "/",
          "--proc",
          "/proc",
          "--dev",
          "/dev",
          "--",
          truePath,
        ],
        { env: {}, stdin: "ignore", stdout: "ignore", stderr: "ignore" },
      ),
    )
    if (spawned[1] !== null || spawned[0] === null) {
      return fail(
        RuntimeSandboxFailureFactory.unavailable(
          spawned[1] ?? "OS sandbox backend probe did not start",
        ),
      )
    }
    const child = spawned[0]
    let timer: ReturnType<typeof setTimeout> | null = null
    const timeout = new Promise<"timeout">((resolveTimeout) => {
      timer = setTimeout(() => resolveTimeout("timeout"), 5000)
    })
    const outcome = await Promise.race([child.exited.then((code) => code), timeout])
    if (timer !== null) clearTimeout(timer)
    if (outcome === "timeout") {
      child.kill("SIGKILL")
      return fail(RuntimeSandboxFailureFactory.unavailable("OS sandbox backend probe timed out"))
    }
    if (outcome !== 0) {
      return fail(
        RuntimeSandboxFailureFactory.unavailable(
          `OS sandbox backend probe failed with exit code ${outcome}`,
        ),
      )
    }

    return ok(true)
  }
}
