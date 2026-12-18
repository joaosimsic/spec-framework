import { join } from "node:path"
import { fail, ok, type Result } from "../core/result"
import { ChecklistCatalog } from "./catalog"
import { ChecklistItemRunner } from "./item-runner"
import { ChecklistJournal } from "./journal"
import { CHECKLIST_INFRA_PREFIX, type ChecklistRoleHost } from "./role-host"
import type { ChecklistArtifactKind, ChecklistRunStore } from "./store"
import type { ChecklistCurrentItem, ChecklistItem, ChecklistRunState } from "./types"
import type { ChecklistWorkspace } from "./workspace"

export interface ChecklistDriverOptions {
  pollIntervalMs?: number
  infraRetryMs?: number
  maxInfraRetryMs?: number
  triageTimeoutMs?: number
  workerTimeoutMs?: number
  reviewTimeoutMs?: number
  sleep?: (milliseconds: number) => Promise<void>
}

const ARTIFACT_KINDS: ChecklistArtifactKind[] = ["triage", "implementation", "review", "gate"]

export class ChecklistDriver {
  private readonly pollIntervalMs: number
  private readonly infraRetryMs: number
  private readonly maxInfraRetryMs: number
  private readonly sleep: (milliseconds: number) => Promise<void>
  private readonly journal: ChecklistJournal
  private readonly runner: ChecklistItemRunner

  constructor(
    private readonly runId: string,
    private readonly store: ChecklistRunStore,
    private readonly workspace: ChecklistWorkspace,
    roles: ChecklistRoleHost,
    options: ChecklistDriverOptions = {},
  ) {
    this.pollIntervalMs = options.pollIntervalMs ?? 15000
    this.infraRetryMs = options.infraRetryMs ?? 5000
    this.maxInfraRetryMs = options.maxInfraRetryMs ?? 60000
    this.sleep = options.sleep ?? ((milliseconds) => Bun.sleep(milliseconds))
    this.journal = new ChecklistJournal(runId, store)
    this.runner = new ChecklistItemRunner(runId, store, workspace, roles, this.journal, {
      triageTimeoutMs: options.triageTimeoutMs ?? 600000,
      workerTimeoutMs: options.workerTimeoutMs ?? 1200000,
      reviewTimeoutMs: options.reviewTimeoutMs ?? 600000,
    })
  }

  async run(initial: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    const recovered = await this.recover(initial)
    if (recovered[1] !== null || recovered[0] === null) {
      return this.failRun(initial, recovered[1] ?? "checklist recovery failed")
    }
    const carried = await this.carryBlocked(recovered[0])
    if (carried[1] !== null || carried[0] === null) {
      return this.failRun(recovered[0], carried[1] ?? "blocked ledger failed")
    }
    let state = carried[0]
    let infrastructureFailures = 0
    while (state.status === "running" || state.status === "waiting") {
      const current = await this.store.read(this.runId)
      if (current[1] !== null || current[0] === null) {
        return this.failRun(state, current[1] ?? "run state is unavailable")
      }
      state = current[0]
      if (state.status !== "running" && state.status !== "waiting") {
        if (state.status === "cancelled" || state.status === "failed") await this.workspace.close()
        return ok(state)
      }
      const cancelled = await this.store.cancelled(this.runId)
      if (cancelled[1] !== null) return this.failRun(state, cancelled[1])
      if (cancelled[0] === true) return this.stopRun(state, "cancelled", "cancelled by human")
      const stepped = await this.step(state)
      if (stepped[1] !== null || stepped[0] === null) {
        const error = stepped[1] ?? "checklist step failed"
        if (!error.startsWith(CHECKLIST_INFRA_PREFIX)) return this.failRun(state, error)
        const cancelCheck = await this.store.cancelled(this.runId)
        if (cancelCheck[1] !== null) return this.failRun(state, cancelCheck[1])
        if (cancelCheck[0] === true) return this.stopRun(state, "cancelled", "cancelled by human")
        infrastructureFailures++
        const delay = this.retryDelay(infrastructureFailures)
        const clean = error.slice(CHECKLIST_INFRA_PREFIX.length).trim()
        if (
          infrastructureFailures >= 3 &&
          clean.includes("memory limit") &&
          state.current !== null
        ) {
          const blocked = await this.runner.blockCurrent(
            state,
            `repeated resource-limit failure: ${clean}`,
          )
          if (blocked[1] === null && blocked[0] !== null) {
            infrastructureFailures = 0
            state = blocked[0]
            await this.sleep(this.infraRetryMs)
            continue
          }
        }
        await this.journal.record(
          "infrastructure.failure",
          `retry #${infrastructureFailures} in ${delay}ms: ${clean}`,
          {
            ...(state.current === null ? {} : { itemId: state.current.id }),
            ...(state.current === null ? {} : { phase: state.current.phase }),
            data: { failures: infrastructureFailures, delay_ms: delay },
          },
        )
        const persisted = await this.persist(state, {
          message: `infrastructure failure #${infrastructureFailures}: ${clean}; retrying`,
        })
        if (persisted[1] !== null || persisted[0] === null) {
          return this.failRun(state, persisted[1] ?? "state failed")
        }
        state = persisted[0]
        await this.sleep(delay)
        continue
      }
      infrastructureFailures = 0
      state = stepped[0]
      if (state.status !== "running" && state.status !== "waiting") return ok(state)
    }
    return ok(state)
  }

  private async step(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    if (state.current !== null) return this.runner.advance(state)
    const next = await this.nextItem(state)
    if (next[1] !== null) return fail(next[1])
    if (next[0] === null) return this.idle(state)
    let ready = state
    if (ready.status === "waiting") {
      const resumed = await this.persist(ready, { status: "running", message: "resumed" })
      if (resumed[1] !== null || resumed[0] === null) return fail(resumed[1] ?? "state failed")
      await this.journal.record("run.resumed", "run resumed from waiting")
      ready = resumed[0]
    }
    return this.startItem(ready, next[0])
  }

  private async startItem(
    state: ChecklistRunState,
    item: ChecklistItem,
  ): Promise<Result<ChecklistRunState, string>> {
    const reset = await this.workspace.reset()
    if (reset[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} reset failed: ${reset[1]}`)
    for (const kind of ARTIFACT_KINDS) await this.store.clearArtifact(this.runId, kind)
    const current: ChecklistCurrentItem = {
      id: item.id,
      title: item.text,
      hash: item.hash,
      attempt: 1,
      phase: "triage",
      defects: [],
      worker_windows: 0,
      worker_stalls: 0,
      progress_signature: null,
    }
    const persisted = await this.persist(state, { current })
    if (persisted[1] === null) {
      await this.journal.record("item.started", `${item.id} ${item.text}`, {
        itemId: item.id,
        phase: "triage",
      })
    }
    return persisted
  }

  private async recover(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    if (state.status !== "running" && state.status !== "waiting") return ok(state)
    if (state.current === null) {
      const reset = await this.workspace.reset()
      if (reset[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} reset failed: ${reset[1]}`)
      return ok(state)
    }
    switch (state.current.phase) {
      case "triage":
        return this.resetForTriage(state)
      case "implement":
        return this.ensureProgressBaseline(state, state.current)
      case "retry":
      case "gate":
      case "review":
      case "commit":
        return ok(state)
    }
  }

  private async resetForTriage(
    state: ChecklistRunState,
  ): Promise<Result<ChecklistRunState, string>> {
    const reset = await this.workspace.reset()
    if (reset[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} reset failed: ${reset[1]}`)
    return ok(state)
  }

  private async ensureProgressBaseline(
    state: ChecklistRunState,
    current: ChecklistCurrentItem,
  ): Promise<Result<ChecklistRunState, string>> {
    if (current.progress_signature !== null) return ok(state)
    const signature = await this.workspace.progressSignature()
    if (signature[1] !== null || signature[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} progress signature failed: ${signature[1]}`)
    }
    return this.persist(state, {
      current: { ...current, progress_signature: signature[0] },
    })
  }

  private async carryBlocked(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    const ledger = await this.store.blockedLedger()
    if (ledger[1] !== null || ledger[0] === null) {
      return fail(ledger[1] ?? "blocked ledger unavailable")
    }
    if (ledger[0].length === 0) return ok(state)
    const catalog = new ChecklistCatalog(join(this.workspace.worktree, state.checklist_path))
    const items = await catalog.items()
    if (items[1] !== null || items[0] === null) return fail(items[1] ?? "checklist unavailable")
    const present = new Set(items[0].map((item) => item.hash))
    const existing = new Set(state.blocked.map((item) => item.hash))
    const carried = ledger[0]
      .filter(
        (entry) =>
          entry.checklist_path === state.checklist_path &&
          present.has(entry.hash) &&
          !existing.has(entry.hash),
      )
      .map((entry) => ({
        id: entry.id,
        title: entry.title,
        hash: entry.hash,
        reason: entry.reason,
        attempts: entry.attempts,
        needs_human: entry.needs_human,
      }))
    if (carried.length === 0) return ok(state)
    return this.persist(state, { blocked: [...state.blocked, ...carried] })
  }

  private async nextItem(state: ChecklistRunState): Promise<Result<ChecklistItem | null, string>> {
    const catalog = new ChecklistCatalog(join(this.workspace.worktree, "CHECKLIST.md"))
    const items = await catalog.items()
    if (items[1] !== null || items[0] === null) return fail(items[1] ?? "checklist unavailable")
    const blocked = new Set(state.blocked.map((item) => item.hash))
    const next = items[0].find((item) => !item.checked && !blocked.has(item.hash))
    return ok(next ?? null)
  }

  private async idle(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    const catalog = new ChecklistCatalog(join(this.workspace.worktree, "CHECKLIST.md"))
    const items = await catalog.items()
    if (items[1] !== null || items[0] === null) return fail(items[1] ?? "checklist unavailable")
    if (items[0].every((item) => item.checked)) return this.finish(state)
    const waiting = await this.persist(state, {
      status: "waiting",
      current: null,
      message: "waiting for checklist changes or an explicit unblock",
    })
    if (waiting[1] !== null || waiting[0] === null) return fail(waiting[1] ?? "state failed")
    if (state.status !== "waiting") {
      await this.journal.record(
        "run.waiting",
        "waiting for checklist changes or an explicit unblock",
      )
    }
    await this.sleep(this.pollIntervalMs)
    return waiting
  }

  private retryDelay(failures: number): number {
    const exponent = Math.min(failures - 1, 10)
    return Math.min(this.maxInfraRetryMs, this.infraRetryMs * 2 ** exponent)
  }

  private persist(
    state: ChecklistRunState,
    patch: Partial<ChecklistRunState>,
  ): Promise<Result<ChecklistRunState, string>> {
    return this.store.write({ ...state, ...patch, updated_at: new Date().toISOString() })
  }

  private async finish(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    const finished = await this.persist(state, {
      status: "finished",
      current: null,
      message: "all checklist items are checked",
    })
    await this.journal.record("run.finished", "all checklist items are checked")
    await this.workspace.close()
    return finished
  }

  private async stopRun(
    state: ChecklistRunState,
    status: "cancelled" | "failed",
    message: string,
  ): Promise<Result<ChecklistRunState, string>> {
    await this.workspace.reset()
    let stopped: Result<ChecklistRunState, string>
    if (status === "cancelled") {
      stopped = await this.store.finalizeCancellation(this.runId, message)
    } else {
      stopped = await this.persist(state, { status, current: null, message })
      if (stopped[1] === null) await this.journal.record("run.failed", message)
    }
    await this.workspace.close()
    return stopped
  }

  private async failRun(
    state: ChecklistRunState,
    message: string,
  ): Promise<Result<ChecklistRunState, string>> {
    return this.stopRun(state, "failed", message)
  }
}

export type { ChecklistRoleHost, ChecklistRoleRequest, ChecklistRoleResult } from "./role-host"
