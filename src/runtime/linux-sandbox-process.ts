import type { Subprocess } from "bun"
import { attempt, fail, ok, type Result } from "../core/result"
import type { LinuxSandboxWorkspace } from "./linux-sandbox-workspace"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxFailure,
  type RuntimeSandboxProcess,
} from "./sandbox-types"

export class LinuxSandboxProcess implements RuntimeSandboxProcess {
  private finished = false
  private cleanupPromise: Promise<Result<true, RuntimeSandboxFailure>> | null = null
  readonly stdout: ReadableStream<Uint8Array> | null
  readonly stderr: ReadableStream<Uint8Array> | null
  readonly exited: Promise<number>

  constructor(
    private readonly child: Subprocess,
    private readonly workspace: LinuxSandboxWorkspace,
  ) {
    this.stdout = child.stdout instanceof ReadableStream ? child.stdout : null
    this.stderr = child.stderr instanceof ReadableStream ? child.stderr : null
    this.exited = child.exited.then((exitCode) => {
      this.finished = true
      return exitCode
    })
  }

  get pid(): number {
    return this.child.pid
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
