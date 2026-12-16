import { attempt, fail, ok, type Result } from "../core/result"
import { LinuxSandboxSystem } from "./linux-sandbox-system"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

export interface LinuxSandboxToolchain {
  bubblewrap: string
  prlimit: string
  taskset: string
  cpuNumbers: number[]
  systemMounts: string[]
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

    return ok({
      bubblewrap,
      prlimit,
      taskset,
      cpuNumbers: cpuNumbers[0],
      systemMounts: systemMounts[0],
    })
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
