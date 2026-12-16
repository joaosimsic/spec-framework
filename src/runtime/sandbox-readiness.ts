import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { RuntimeReadinessConfig } from "./capture-scenario"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxFailure,
  type RuntimeSandboxProcess,
} from "./sandbox-types"

export class RuntimeSandboxReadiness {
  async wait(
    process: RuntimeSandboxProcess,
    readiness: RuntimeReadinessConfig,
  ): Promise<Result<true, RuntimeSandboxFailure>> {
    if (readiness.kind !== "log") {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          `readiness check ${readiness.kind} is not supported`,
        ),
      )
    }
    const streams = [process.stdout, process.stderr].filter(
      (stream): stream is ReadableStream<Uint8Array> => stream !== null,
    )
    if (streams.length === 0) {
      return fail(RuntimeSandboxFailureFactory.readiness("sandbox process has no readable output"))
    }
    let settled = false
    let resolveMatch: (value: boolean) => void = () => undefined
    const matched = new Promise<boolean>((resolve) => {
      resolveMatch = resolve
    })
    const markMatch = (): void => {
      if (settled) return
      settled = true
      resolveMatch(true)
    }
    const drains = streams.map((stream) => this.drain(stream, readiness.target, markMatch))
    const ended = Promise.all(drains).then(() => "ended" as const)
    let timer: ReturnType<typeof setTimeout> | null = null
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), readiness.timeout_ms)
    })
    const outcome = await Promise.race([matched, ended, timeout])
    if (timer !== null) clearTimeout(timer)
    if (outcome === "timeout") {
      return fail(
        RuntimeSandboxFailureFactory.readiness(
          `sandbox readiness timed out after ${readiness.timeout_ms}ms`,
        ),
      )
    }
    if (outcome === "ended") {
      return fail(
        RuntimeSandboxFailureFactory.readiness("sandbox output ended before readiness target"),
      )
    }

    return ok(true)
  }

  private async drain(
    stream: ReadableStream<Uint8Array>,
    target: string,
    onMatch: () => void,
  ): Promise<void> {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    let buffer = ""
    while (true) {
      const [chunk, readError] = await attemptAsync(() => reader.read())
      if (readError !== null || chunk === null || chunk.done) return
      buffer = `${buffer}${decoder.decode(chunk.value, { stream: true })}`.slice(-65536)
      if (buffer.includes(target)) onMatch()
    }
  }
}
