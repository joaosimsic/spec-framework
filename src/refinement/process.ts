import { attempt, fail, ok, type Result } from "../core/result"

export interface ProcessOptions {
  cwd: string
  environment?: Record<string, string | undefined>
  timeoutMs: number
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
    const [child, spawnError] = attempt(() =>
      Bun.spawn(command, {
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
      child.kill()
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
