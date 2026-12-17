import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { ChecklistDriver, type ChecklistDriverOptions } from "./driver"
import { ChecklistRoleProcesses } from "./role-processes"
import { ChecklistRunStore } from "./store"
import type { ChecklistRunState } from "./types"
import { ChecklistWorkspace } from "./workspace"
import { CliRoleHost } from "./cli-role-host"

export interface ChecklistHostOptions {
  executable?: string
  driver?: ChecklistDriverOptions
}

export interface ChecklistHostHandle {
  runId: string
  branch: string
  worktree: string
  initialState: ChecklistRunState
  completion: Promise<Result<ChecklistRunState, string>>
  stop(): Promise<void>
}

const LEASE_STALE_MS = 30000

export class ChecklistRunHost {
  private readonly store: ChecklistRunStore

  constructor(private readonly baseDirectory: string) {
    this.store = new ChecklistRunStore(baseDirectory)
  }

  async startNew(options: ChecklistHostOptions = {}): Promise<Result<ChecklistHostHandle, string>> {
    const runId = this.store.runId()
    const runDirectory = this.store.runDirectory(runId)
    const prepared = await ChecklistWorkspace.prepare(this.baseDirectory, runDirectory, runId)
    if (prepared[1] !== null || prepared[0] === null) {
      return fail(prepared[1] ?? "checklist workspace failed")
    }
    const now = new Date().toISOString()
    const initial: ChecklistRunState = {
      version: 1,
      run_id: runId,
      status: "running",
      branch: prepared[0].branch,
      worktree: prepared[0].worktree,
      base_commit: prepared[0].baseCommit,
      checklist_path: "CHECKLIST.md",
      current: null,
      accepted: [],
      blocked: [],
      message: "started",
      started_at: now,
      updated_at: now,
    }
    const written = await this.store.write(initial)
    if (written[1] !== null) return fail(written[1])
    await this.store.appendEvent(runId, {
      kind: "run.started",
      message: `run started on ${initial.branch}`,
    })
    return this.begin(runId, prepared[0], initial, options)
  }

  async attach(
    runId: string,
    options: ChecklistHostOptions = {},
  ): Promise<Result<ChecklistHostHandle, string>> {
    const read = await this.store.read(runId)
    if (read[1] !== null || read[0] === null) return fail(read[1] ?? "run unavailable")
    const state = read[0]
    if (state.status !== "running" && state.status !== "waiting") {
      return fail(`run ${runId} is ${state.status}`)
    }
    const cancelled = await this.store.cancelled(runId)
    if (cancelled[1] !== null) return fail(cancelled[1])
    if (cancelled[0] === true) return fail(`run ${runId} is already cancelled`)
    const opened = await ChecklistWorkspace.open(this.baseDirectory, state)
    if (opened[1] !== null || opened[0] === null) {
      return fail(opened[1] ?? "checklist workspace failed")
    }
    return this.begin(runId, opened[0], state, options)
  }

  private async begin(
    runId: string,
    workspace: ChecklistWorkspace,
    initialState: ChecklistRunState,
    options: ChecklistHostOptions,
  ): Promise<Result<ChecklistHostHandle, string>> {
    const leased = await this.acquireLease(runId)
    if (leased[1] !== null) return fail(leased[1])
    const processes = new ChecklistRoleProcesses(this.store, runId)
    await processes.stopStale()
    const heartbeat = setInterval(() => {
      void this.store.writeLease(runId, process.pid)
    }, 5000)
    const roles = new CliRoleHost({ executable: options.executable, processes })
    const driver = new ChecklistDriver(runId, this.store, workspace, roles, {
      pollIntervalMs: 1000,
      ...options.driver,
    })
    const completion = attemptAsync(() => driver.run(initialState)).then(async (outcome) => {
      clearInterval(heartbeat)
      await this.store.releaseLease(runId, process.pid)
      if (outcome[1] !== null) return fail(outcome[1])
      return outcome[0] ?? fail("checklist driver did not return state")
    })
    const handle: ChecklistHostHandle = {
      runId,
      branch: workspace.branch,
      worktree: workspace.worktree,
      initialState,
      completion,
      stop: async () => {
        await this.store.requestCancel(runId)
        await processes.stopActive()
      },
    }
    return ok(handle)
  }

  private async acquireLease(runId: string): Promise<Result<true, string>> {
    const acquired = await this.store.acquireLease(runId, process.pid)
    if (acquired[1] === null) return ok(true)
    const lease = await this.store.readLease(runId)
    if (lease[1] !== null || lease[0] === null) return fail(`run ${runId} is already attached`)
    const age = Date.now() - Date.parse(lease[0].updated_at)
    const alive = attempt(() => {
      process.kill(lease[0]?.pid ?? -1, 0)
      return true
    })
    if (alive[1] === null && Number.isFinite(age) && age <= LEASE_STALE_MS) {
      return fail(`run ${runId} is already attached`)
    }
    await this.store.releaseLease(runId, lease[0].pid)
    const retried = await this.store.acquireLease(runId, process.pid)
    if (retried[1] !== null) return fail(`run ${runId} is already attached`)
    return ok(true)
  }
}

export type ChecklistHostServiceOptions = ChecklistHostOptions

export class ChecklistHostService {
  private readonly host: ChecklistRunHost
  private readonly handles = new Map<string, ChecklistHostHandle>()

  constructor(
    private readonly baseDirectory: string,
    private readonly options: ChecklistHostServiceOptions = {},
  ) {
    this.host = new ChecklistRunHost(baseDirectory)
  }

  async startNew(): Promise<Result<ChecklistHostHandle, string>> {
    const started = await this.host.startNew(this.options)
    if (started[1] !== null || started[0] === null) return fail(started[1] ?? "run failed")
    this.track(started[0])
    return started
  }

  async attach(runId: string): Promise<Result<ChecklistHostHandle, string>> {
    const attached = await this.host.attach(runId, this.options)
    if (attached[1] !== null || attached[0] === null) return fail(attached[1] ?? "attach failed")
    this.track(attached[0])
    return attached
  }

  async cancel(runId: string): Promise<void> {
    const handle = this.handles.get(runId)
    if (handle !== undefined) {
      await handle.stop()
      return
    }
    const store = new ChecklistRunStore(this.baseDirectory)
    const view = await store.view(runId)
    await store.requestCancel(runId)
    await new ChecklistRoleProcesses(store, runId).stopActive()
    if (view[1] !== null || view[0] === null) return
    const state = view[0]
    if (state.status === "finished" || state.status === "cancelled" || state.status === "failed") {
      return
    }
    if (await this.leaseLive(store, runId)) return
    await store.write({
      ...state,
      status: "cancelled",
      current: null,
      message: "cancelled by human",
      updated_at: new Date().toISOString(),
    })
    await store.appendEvent(runId, { kind: "run.cancelled", message: "cancelled by human" })
  }

  async close(): Promise<void> {
    const handles = [...this.handles.values()]
    await Promise.all(
      handles.map(async (handle) => {
        await handle.stop()
        await handle.completion
      }),
    )
  }

  private async leaseLive(store: ChecklistRunStore, runId: string): Promise<boolean> {
    const lease = await store.readLease(runId)
    if (lease[1] !== null || lease[0] === null) return false
    const age = Date.now() - Date.parse(lease[0].updated_at)
    if (!Number.isFinite(age) || age > LEASE_STALE_MS) return false
    const alive = attempt(() => {
      process.kill(lease[0]?.pid ?? -1, 0)
      return true
    })
    return alive[1] === null
  }

  private track(handle: ChecklistHostHandle): void {
    this.handles.set(handle.runId, handle)
    void handle.completion.then(() => {
      if (this.handles.get(handle.runId) === handle) this.handles.delete(handle.runId)
    })
  }
}
