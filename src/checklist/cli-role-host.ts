import { appendFile, mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { ChecklistRoleProcesses } from "./role-processes"
import type { ChecklistRoleHost, ChecklistRoleRequest, ChecklistRoleResult } from "./role-host"
import { ChecklistProcessGuard } from "./process-guard"

export const CHECKLIST_ROLE_MODEL = "opencode-go/deepseek-v4.1-flash#max"

export interface CliRoleHostOptions {
  executable?: string
  model?: string
  processes?: ChecklistRoleProcesses
  guard?: ChecklistProcessGuard
}

interface OutputSink {
  text: string
}

export class CliRoleHost implements ChecklistRoleHost {
  private readonly executable: string
  private readonly model: string
  private readonly processes: ChecklistRoleProcesses | null
  private readonly guard: ChecklistProcessGuard
  private active: { processId: number; child: Bun.Subprocess } | null = null

  constructor(options: CliRoleHostOptions = {}) {
    this.executable = options.executable ?? "opencode"
    this.model = options.model ?? CHECKLIST_ROLE_MODEL
    this.processes = options.processes ?? null
    this.guard = options.guard ?? new ChecklistProcessGuard()
  }

  async run(request: ChecklistRoleRequest): Promise<Result<ChecklistRoleResult, string>> {
    const command = this.guard.wrapRole([
      "setsid",
      this.executable,
      "run",
      "--standalone",
      "--auto",
      "--model",
      this.model,
      "--agent",
      request.agent,
      "--title",
      request.title,
      request.prompt,
    ])
    const spawned = attempt(() =>
      Bun.spawn(command, {
        cwd: request.worktree,
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
        env: { ...process.env },
      }),
    )
    if (spawned[1] !== null || spawned[0] === null) {
      return fail(`infra: cannot start opencode: ${spawned[1] ?? "spawn failed"}`)
    }
    const child = spawned[0]
    this.active = { processId: child.pid, child }
    const logFile = request.logFile ?? null
    if (logFile !== null) {
      await attemptAsync(() => mkdir(dirname(logFile), { recursive: true }))
    }
    if (this.processes !== null) {
      const recorded = await this.processes.record(child.pid, request.agent, request.logFile)
      if (recorded[1] !== null) {
        this.kill(child.pid)
        this.active = null
        return fail(`infra: ${recorded[1]}`)
      }
    }
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      this.kill(child.pid)
    }, request.timeoutMs)
    const stdout: OutputSink = { text: "" }
    const stderr: OutputSink = { text: "" }
    const [exitCode] = await Promise.all([
      child.exited,
      this.collect(child.stdout, logFile, stdout),
      this.collect(child.stderr, logFile, stderr),
    ])
    clearTimeout(timer)
    this.active = null
    if (this.processes !== null) await this.processes.clear(child.pid)
    const output = `${stdout.text}${stderr.text}`.slice(-8000)
    if (timedOut) {
      return ok({ exitCode, timedOut: true, output })
    }
    if (exitCode !== 0) {
      const reason =
        exitCode === 137 || output.includes("MemoryError") || output.includes("out of memory")
          ? "memory limit or forced kill"
          : "process failure"
      return fail(`infra: opencode exited ${exitCode} (${reason}): ${output.slice(-1000)}`)
    }
    return ok({ exitCode, timedOut: false, output })
  }

  stopActive(): void {
    if (this.active === null) return
    this.kill(this.active.processId)
  }

  private async collect(
    stream: ReadableStream<Uint8Array>,
    logFile: string | null,
    sink: OutputSink,
  ): Promise<void> {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (chunk.value === undefined) continue
      const text = decoder.decode(chunk.value, { stream: true })
      sink.text = `${sink.text}${text}`.slice(-8000)
      if (logFile !== null) {
        await attemptAsync(() => appendFile(logFile, chunk.value))
      }
    }
    sink.text = `${sink.text}${decoder.decode()}`.slice(-8000)
  }

  private kill(processId: number): void {
    attempt(() => {
      process.kill(-processId, "SIGKILL")
      return true
    })
    attempt(() => {
      process.kill(processId, "SIGKILL")
      return true
    })
  }
}
