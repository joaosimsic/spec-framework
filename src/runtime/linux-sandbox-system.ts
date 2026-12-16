import { access, readFile, readlink, realpath } from "node:fs/promises"
import { resolve } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { RuntimeSandboxFailureFactory, type RuntimeSandboxFailure } from "./sandbox-types"

export class LinuxSandboxSystem {
  async cpuNumbers(): Promise<Result<number[], RuntimeSandboxFailure>> {
    const read = await attemptAsync(() => readFile("/proc/self/status", "utf8"))
    if (read[1] !== null) {
      return fail(
        RuntimeSandboxFailureFactory.unavailable("cannot determine allowed CPU set for sandbox"),
      )
    }
    const line = read[0].split("\n").find((entry) => entry.startsWith("Cpus_allowed_list:"))
    if (line === undefined) {
      return fail(
        RuntimeSandboxFailureFactory.unavailable("cannot determine allowed CPU set for sandbox"),
      )
    }
    const numbers: number[] = []
    for (const part of line.replace("Cpus_allowed_list:", "").trim().split(",")) {
      const bounds = part.split("-").map((value) => Number(value))
      const start = bounds[0]
      const end = bounds.length > 1 ? bounds[1] : start
      if (start === undefined || end === undefined || !Number.isInteger(start)) {
        return fail(RuntimeSandboxFailureFactory.unavailable("allowed CPU set is invalid"))
      }
      for (let cpu = start; cpu <= end; cpu++) numbers.push(cpu)
    }
    if (numbers.length === 0) {
      return fail(RuntimeSandboxFailureFactory.unavailable("allowed CPU set is empty"))
    }

    return ok(numbers)
  }

  async mounts(): Promise<Result<string[], RuntimeSandboxFailure>> {
    const mounts: string[] = []
    for (const path of ["/usr", "/bin", "/sbin", "/lib", "/lib64", "/nix"]) {
      const mount = await this.mount(path)
      if (mount[1] !== null) return fail(mount[1])
      if (mount[0] !== null) mounts.push(...mount[0])
    }
    for (const path of [
      "/etc/ld.so.cache",
      "/etc/ld.so.conf",
      "/etc/ld.so.conf.d",
      "/etc/ssl",
      "/etc/ca-certificates",
      "/etc/passwd",
      "/etc/group",
      "/etc/nsswitch.conf",
    ]) {
      if (await this.exists(path)) mounts.push("--ro-bind-try", path, path)
    }

    return ok(mounts)
  }

  private async mount(path: string): Promise<Result<string[] | null, RuntimeSandboxFailure>> {
    if (!(await this.exists(path))) return ok(null)
    const link = await attemptAsync(() => readlink(path))
    if (link[1] === null && link[0] !== null) {
      if (link[0].startsWith("usr/")) return ok(["--symlink", link[0], path])
      const target = await attemptAsync(() => realpath(resolve(path)))
      if (target[1] !== null) {
        return fail(RuntimeSandboxFailureFactory.unavailable(`cannot resolve system path ${path}`))
      }
      return ok(["--ro-bind", target[0], path])
    }
    const canonical = await attemptAsync(() => realpath(path))
    if (canonical[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.unavailable(`cannot resolve system path ${path}`))
    }
    return ok(["--ro-bind", canonical[0], path])
  }

  private async exists(path: string): Promise<boolean> {
    const checked = await attemptAsync(async () => {
      await access(path)
      return true
    })
    return checked[1] === null && checked[0] === true
  }
}
