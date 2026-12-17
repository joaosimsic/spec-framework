import { attempt, fail, ok, type Result } from "../core/result"

export interface ProcessOptions {
  cwd: string
  environment?: Record<string, string | undefined>
  timeoutMs: number
  killProcessGroup?: boolean
  wrapCommand?: (command: string[]) => string[]
}

export interface ProcessResult {
  exitCode: number
  stdout: string
  stderr: string
}

export class ChildProcess {
  static async run(
    command: string[],
    options: ProcessOptions,
  ): Promise<Result<ProcessResult, string>> {
    const groupedCommand = options.killProcessGroup === true ? ["setsid", ...command] : command
    const spawnedCommand =
      options.wrapCommand === undefined ? groupedCommand : options.wrapCommand(groupedCommand)
    const [child, spawnError] = attempt(() =>
      Bun.spawn(spawnedCommand, {
        cwd: options.cwd,
        env: { ...process.env, ...options.environment },
        stdout: "pipe",
        stderr: "pipe",
      }),
    )
    if (spawnError !== null || child === null) return fail(spawnError ?? "process did not start")
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      if (options.killProcessGroup === true) {
        attempt(() => {
          process.kill(-child.pid, "SIGKILL")
          return true
        })
      }
      attempt(() => {
        child.kill()
        return true
      })
    }, options.timeoutMs)
    const [exitCode, output] = await Promise.all([
      child.exited,
      Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]),
    ])
    clearTimeout(timer)
    if (timedOut) {
      return fail(`process timed out after ${options.timeoutMs}ms: ${command.join(" ")}`)
    }

    return ok({
      exitCode,
      stdout: output[0],
      stderr: output[1],
    })
  }
}
