import type { FileSink, Subprocess } from "bun"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { LinuxSandboxWorkspace } from "./linux-sandbox-workspace"
import { RuntimeSandboxOutputBuffer } from "./sandbox-output"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxFailure,
  type RuntimeSandboxProcess,
} from "./sandbox-types"

export class LinuxSandboxProcess implements RuntimeSandboxProcess {
  private finished = false
  private cleanupPromise: Promise<Result<true, RuntimeSandboxFailure>> | null = null
  readonly output: RuntimeSandboxOutputBuffer
  readonly exited: Promise<number>
  private readonly input: FileSink | null

  constructor(
    private readonly child: Subprocess,
    private readonly workspace: LinuxSandboxWorkspace,
  ) {
    const stdout = child.stdout instanceof ReadableStream ? child.stdout : null
    const stderr = child.stderr instanceof ReadableStream ? child.stderr : null
    this.output = new RuntimeSandboxOutputBuffer(stdout, stderr)
    this.input = child.stdin instanceof Object ? (child.stdin as FileSink) : null
    this.exited = child.exited.then((exitCode) => {
      this.finished = true
      return exitCode
    })
  }

  get pid(): number {
    return this.child.pid
  }

  async writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.finished) {
      return fail(RuntimeSandboxFailureFactory.launch("sandbox process has exited"))
    }
    if (this.input === null) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported("sandbox process has no CLI input channel"),
      )
    }
    const written = await attemptAsync(async () => {
      this.input?.write(value)
      await this.input?.flush()
      return true as const
    })
    if (written[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.launch(written[1]))
    }
    return ok(true)
  }

  async closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.input === null) return ok(true)
    const closed = await attemptAsync(async () => {
      await this.input?.end()
      return true as const
    })
    if (closed[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.launch(closed[1]))
    }
    return ok(true)
  }

  async stop(signal: string): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.finished) return ok(true)
    const killed = attempt(() => this.child.kill(signal as NodeJS.Signals))
    if (killed[1] !== null) {
      if (/ESRCH|exited|not running/i.test(killed[1])) return ok(true)
      return fail(RuntimeSandboxFailureFactory.launch(killed[1]))
    }
    return ok(true)
  }

  cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.cleanupPromise !== null) return this.cleanupPromise
    this.cleanupPromise = this.workspace.cleanup()
    return this.cleanupPromise
  }
}
