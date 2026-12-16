import { fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import type {
  RuntimeSandboxEndpoint,
  RuntimeSandboxExit,
  RuntimeSandboxFailure,
  RuntimeSandboxOutput,
  RuntimeSandboxProcess,
} from "./sandbox-types"

export class RuntimeSandboxExecutionController {
  private stopPromise: Promise<Result<true, RuntimeSandboxFailure>> | null = null
  private timeout: ReturnType<typeof setTimeout> | null = null
  private readonly completion: Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>>
  private backendName = ""

  constructor(
    readonly scenario: RuntimeCaptureScenario,
    private readonly process: RuntimeSandboxProcess,
  ) {
    this.completion = process.exited.then(async (exitCode) => {
      if (this.timeout !== null) clearTimeout(this.timeout)
      const [, cleanupError] = await process.cleanup()
      if (cleanupError !== null) return fail(cleanupError)
      return ok({ exitCode })
    })
    this.timeout = setTimeout(() => {
      void this.stopWithSignal("SIGKILL")
    }, scenario.sandbox.limits.timeout_ms)
  }

  get scenarioId(): string {
    return this.scenario.id
  }

  get pid(): number {
    return this.process.pid
  }

  get output(): RuntimeSandboxOutput {
    return this.process.output
  }

  resolveEndpoint(host: string, port: number): RuntimeSandboxEndpoint {
    return this.process.resolveEndpoint(host, port)
  }

  writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>> {
    return this.process.writeInput(value)
  }

  closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return this.process.closeInput()
  }

  set backend(value: string) {
    this.backendName = value
  }

  get backend(): string {
    return this.backendName
  }

  wait(): Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>> {
    return this.completion
  }

  stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.stopPromise !== null) return this.stopPromise
    this.stopPromise = this.stopProcess()
    return this.stopPromise
  }

  private async stopProcess(): Promise<Result<true, RuntimeSandboxFailure>> {
    const signal = this.scenario.stop.signal
    const signalled = await this.process.stop(signal)
    if (signalled[1] !== null) return fail(signalled[1])
    const exited = await this.waitForExit(this.scenario.stop.timeout_ms)
    if (!exited) {
      const killed = await this.process.stop("SIGKILL")
      if (killed[1] !== null) return fail(killed[1])
      await this.waitForExit(this.scenario.stop.timeout_ms)
    }
    const completion = await this.completion
    if (completion[1] !== null) return fail(completion[1])

    return ok(true)
  }

  private async stopWithSignal(signal: string): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.stopPromise !== null) return this.stopPromise
    this.stopPromise = (async () => {
      const signalled = await this.process.stop(signal)
      if (signalled[1] !== null) return fail(signalled[1])
      const completion = await this.completion
      if (completion[1] !== null) return fail(completion[1])
      return ok(true)
    })()
    return this.stopPromise
  }

  private async waitForExit(timeoutMs: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | null = null
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs)
    })
    const exited = this.process.exited.then(() => true)
    const outcome = await Promise.race([exited, timeout])
    if (timer !== null) clearTimeout(timer)
    return outcome
  }
}
