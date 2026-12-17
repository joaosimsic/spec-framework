import { join } from "node:path"
import { fail, ok, type Result } from "../core/result"
import type { ChecklistArtifactKind, ChecklistRunStore } from "./store"
import type { ChecklistRoleHost, ChecklistRoleResult } from "./role-host"

const ROLE_ATTEMPTS = 2

export class ChecklistRoleInvocations {
  private logSequence = 0

  constructor(
    private readonly runId: string,
    private readonly store: ChecklistRunStore,
    private readonly host: ChecklistRoleHost,
    private readonly worktree: string,
  ) {}

  async read<Value>(
    kind: ChecklistArtifactKind,
    parse: (value: unknown) => Result<Value, string>,
  ): Promise<Value | null> {
    const artifact = await this.store.artifact(this.runId, kind)
    if (artifact[1] !== null || artifact[0] === null) return null
    const parsed = parse(artifact[0])
    if (parsed[1] !== null || parsed[0] === null) return null
    return parsed[0]
  }

  async clear(kind: ChecklistArtifactKind): Promise<void> {
    await this.store.clearArtifact(this.runId, kind)
  }

  async run<Value>(
    agent: string,
    kind: ChecklistArtifactKind,
    prompt: string,
    parse: (value: unknown) => Result<Value, string>,
    timeoutMs: number,
  ): Promise<Result<Value, string>> {
    let lastError = "role did not record an artifact"
    for (let attempt = 1; attempt <= ROLE_ATTEMPTS; attempt++) {
      await this.clear(kind)
      const executed = await this.invoke(agent, kind, prompt, timeoutMs)
      if (executed[1] !== null || executed[0] === null) {
        return fail(executed[1] ?? "role invocation failed")
      }
      if (executed[0].timedOut) {
        return fail(`infra: ${agent} timed out after ${timeoutMs}ms`)
      }
      const artifact = await this.store.artifact(this.runId, kind)
      if (artifact[1] !== null || artifact[0] === null) {
        lastError = artifact[1] ?? lastError
        continue
      }
      const parsed = parse(artifact[0])
      if (parsed[1] !== null || parsed[0] === null) {
        lastError = parsed[1] ?? "artifact invalid"
        continue
      }
      return ok(parsed[0])
    }
    return fail(lastError)
  }

  async runWindow(
    agent: string,
    kind: ChecklistArtifactKind,
    prompt: string,
    timeoutMs: number,
  ): Promise<Result<ChecklistRoleResult, string>> {
    await this.clear(kind)
    return this.invoke(agent, kind, prompt, timeoutMs)
  }

  private invoke(
    agent: string,
    kind: ChecklistArtifactKind,
    prompt: string,
    timeoutMs: number,
  ): Promise<Result<ChecklistRoleResult, string>> {
    this.logSequence++
    const runDirectory = this.store.runDirectory(this.runId)
    const logFile = join(
      this.store.logDirectory(this.runId),
      `${kind}-${Date.now()}-${this.logSequence}-${agent.replace("spec-checklist-", "")}.log`,
    )
    const instruction = `Call spec_checklist_record with run_id ${this.runId}, run_directory ${runDirectory}, kind ${kind}, and the payload.`
    return this.host.run({
      agent,
      prompt: `${prompt}\n\n${instruction}`,
      worktree: this.worktree,
      title: `checklist ${this.runId} ${agent}`,
      timeoutMs,
      logFile,
    })
  }
}
