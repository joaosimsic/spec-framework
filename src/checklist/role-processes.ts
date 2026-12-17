import { basename } from "node:path"
import { attempt, type Result } from "../core/result"
import type { ChecklistRunStore } from "./store"

export class ChecklistRoleProcesses {
  constructor(
    private readonly store: ChecklistRunStore,
    private readonly runId: string,
  ) {}

  record(processId: number, agent: string, logFile?: string): Promise<Result<true, string>> {
    return this.store.writeActiveRole(this.runId, {
      pid: processId,
      pgid: processId,
      agent,
      started_at: new Date().toISOString(),
      ...(logFile === undefined ? {} : { log_file: basename(logFile) }),
    })
  }

  async clear(processId: number): Promise<void> {
    await this.store.clearActiveRole(this.runId, processId)
  }

  async stopActive(): Promise<boolean> {
    const active = await this.store.readActiveRole(this.runId)
    if (active[1] !== null || active[0] === null) return false
    const pgid = active[0].pgid
    const pid = active[0].pid
    if (pgid <= 0) {
      await this.store.clearActiveRole(this.runId)
      return false
    }
    const killed = attempt(() => {
      process.kill(-pgid, "SIGKILL")
      return true
    })
    attempt(() => {
      process.kill(pid, "SIGKILL")
      return true
    })
    await this.store.clearActiveRole(this.runId)
    return killed[1] === null
  }

  async stopStale(): Promise<void> {
    await this.stopActive()
  }
}
