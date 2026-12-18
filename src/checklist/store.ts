import { appendFile, mkdir, open, readdir, rm, stat } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type {
  ChecklistActiveRole,
  ChecklistBlockedItem,
  ChecklistBlockedLedgerEntry,
  ChecklistCurrentItem,
  ChecklistEvent,
  ChecklistEventKind,
  ChecklistGateResult,
  ChecklistReviewView,
  ChecklistRunLogView,
  ChecklistRunState,
  ChecklistRunView,
  ChecklistTriageArtifact,
  ChecklistImplementationArtifact,
  ChecklistReviewArtifact,
} from "./types"

export interface ChecklistEventInput {
  kind: ChecklistEventKind
  message: string
  item_id?: string
  phase?: ChecklistEvent["phase"]
  data?: Record<string, unknown>
}

export type ChecklistArtifactKind = "triage" | "implementation" | "review" | "gate"
export type ChecklistArtifact =
  | ChecklistTriageArtifact
  | ChecklistImplementationArtifact
  | ChecklistReviewArtifact
  | ChecklistGateResult

export class ChecklistRunStore {
  private readonly root: string

  constructor(baseDirectory: string) {
    this.root = resolve(baseDirectory, ".spec", "checklist")
  }

  runId(): string {
    return `CHECK-${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`
  }

  runDirectory(runId: string): string {
    return join(this.root, runId)
  }

  async write(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    const valid = this.validRunId(state.run_id)
    if (valid[1] !== null) return fail(valid[1])
    const path = join(this.runDirectory(state.run_id), "state.json")
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(state, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "state was not written")
    return ok(state)
  }

  async read(runId: string): Promise<Result<ChecklistRunState, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const path = join(this.runDirectory(runId), "state.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "run state is unavailable")
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return fail("run state is invalid")
    const state = this.normalize(parsed)
    if (state === null) return fail("run state is invalid")
    return ok(state)
  }

  async view(runId?: string): Promise<Result<ChecklistRunView, string>> {
    const selected = await this.select(runId)
    if (selected[1] !== null || selected[0] === null)
      return fail(selected[1] ?? "no checklist runs")
    const state = selected[0]
    const requested = await this.cancelled(state.run_id)
    if (requested[1] !== null) return fail(requested[1])
    return ok({ ...state, cancellation_requested: requested[0] === true })
  }

  async review(runId?: string): Promise<Result<ChecklistReviewView, string>> {
    const selected = await this.select(runId)
    if (selected[1] !== null || selected[0] === null)
      return fail(selected[1] ?? "no checklist runs")
    const state = selected[0]
    return ok({
      run_id: state.run_id,
      status: state.status,
      branch: state.branch,
      base_commit: state.base_commit,
      accepted: state.accepted,
      blocked: state.blocked,
      message: state.message,
    })
  }

  async recordArtifact(
    runId: string,
    kind: ChecklistArtifactKind,
    payload: unknown,
  ): Promise<Result<true, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    return this.recordArtifactAt(this.runDirectory(runId), kind, payload)
  }

  async recordArtifactAt(
    runDirectory: string,
    kind: ChecklistArtifactKind,
    payload: unknown,
  ): Promise<Result<true, string>> {
    const path = join(runDirectory, "artifacts", `${kind}.json`)
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(payload, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "artifact was not written")
    return ok(true)
  }

  async artifact(runId: string, kind: ChecklistArtifactKind): Promise<Result<unknown, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const path = this.artifactPath(runId, kind)
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(`${kind} artifact is unavailable`)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) return fail(`${kind} artifact is invalid`)
    return ok(parsed)
  }

  async clearArtifact(runId: string, kind: ChecklistArtifactKind): Promise<void> {
    await rm(this.artifactPath(runId, kind), { force: true })
  }

  async writeActiveRole(runId: string, role: ChecklistActiveRole): Promise<Result<true, string>> {
    const path = this.activeRolePath(runId)
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(role, null, 2)}\n`),
    )
    if (writeError !== null || written === 0)
      return fail(writeError ?? "active role was not written")
    return ok(true)
  }

  async readActiveRole(runId: string): Promise<Result<ChecklistActiveRole | null, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const [text, readError] = await attemptAsync(() => Bun.file(this.activeRolePath(runId)).text())
    if (readError !== null || text === null) return ok(null)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || typeof parsed !== "object" || parsed === null) return ok(null)
    const record = parsed as Record<string, unknown>
    if (
      typeof record["pid"] !== "number" ||
      typeof record["pgid"] !== "number" ||
      typeof record["agent"] !== "string" ||
      typeof record["started_at"] !== "string"
    ) {
      return ok(null)
    }
    return ok({
      pid: record["pid"],
      pgid: record["pgid"],
      agent: record["agent"],
      started_at: record["started_at"],
      ...(typeof record["log_file"] === "string" ? { log_file: record["log_file"] } : {}),
    })
  }

  async clearActiveRole(runId: string, processId?: number): Promise<void> {
    if (processId !== undefined) {
      const active = await this.readActiveRole(runId)
      if (active[1] !== null || active[0] === null || active[0].pid !== processId) return
    }
    await rm(this.activeRolePath(runId), { force: true })
  }

  async appendEvent(
    runId: string,
    input: ChecklistEventInput,
  ): Promise<Result<ChecklistEvent, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const event: ChecklistEvent = {
      at: new Date().toISOString(),
      ...input,
    }
    const path = this.eventsPath(runId)
    await mkdir(dirname(path), { recursive: true })
    const [, writeError] = await attemptAsync(() => appendFile(path, `${JSON.stringify(event)}\n`))
    if (writeError !== null) return fail(writeError)
    return ok(event)
  }

  async events(runId: string): Promise<Result<ChecklistEvent[], string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const [text, readError] = await attemptAsync(() => Bun.file(this.eventsPath(runId)).text())
    if (readError !== null) return ok([])
    if (text === null) return ok([])
    const events: ChecklistEvent[] = []
    for (const line of text.split("\n")) {
      if (line.trim() === "") continue
      const [parsed, parseError] = attempt(() => JSON.parse(line) as unknown)
      if (parseError !== null || typeof parsed !== "object" || parsed === null) continue
      const record = parsed as Partial<ChecklistEvent>
      if (typeof record.at !== "string" || typeof record.kind !== "string") continue
      if (typeof record.message !== "string") continue
      events.push(record as ChecklistEvent)
    }
    return ok(events)
  }

  logDirectory(runId: string): string {
    return join(this.runDirectory(runId), "logs")
  }

  async logMetadata(runId: string): Promise<Result<ChecklistRunLogView[], string>> {
    const directory = this.logDirectory(runId)
    const [entries, listError] = await attemptAsync(() =>
      readdir(directory, { withFileTypes: true }),
    )
    if (listError !== null || entries === null) return ok([])
    const logs: Array<ChecklistRunLogView & { modified: number }> = []
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const [details] = await attemptAsync(() => stat(join(directory, entry.name)))
      logs.push({
        name: entry.name,
        size: details?.size ?? 0,
        modified: details?.mtimeMs ?? 0,
      })
    }
    logs.sort((left, right) => {
      const byTime = right.modified - left.modified
      return byTime === 0 ? right.name.localeCompare(left.name) : byTime
    })
    return ok(logs.map((log) => ({ name: log.name, size: log.size })))
  }

  async logTail(runId: string, name: string, limit = 8000): Promise<Result<string, string>> {
    const validName = /^[A-Za-z0-9._-]+$/.test(name)
    if (!validName) return fail("log name is invalid")
    const path = join(this.logDirectory(runId), name)
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return fail(readError ?? "log is unavailable")
    return ok(text.length <= limit ? text : text.slice(-limit))
  }

  async runs(): Promise<Result<ChecklistRunState[], string>> {
    const [entries, listError] = await attemptAsync(async () => {
      const present = await attemptAsync(() => stat(this.root))
      if (present[0] === null) return []
      return readdir(this.root, { withFileTypes: true })
    })
    if (listError !== null || entries === null)
      return fail(listError ?? "cannot list checklist runs")
    const states: ChecklistRunState[] = []
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const read = await this.read(entry.name)
      if (read[1] === null && read[0] !== null) states.push(read[0])
    }
    states.sort((left, right) => {
      const byTime = right.updated_at.localeCompare(left.updated_at)
      return byTime === 0 ? right.run_id.localeCompare(left.run_id) : byTime
    })
    return ok(states)
  }

  async unblock(runId: string, target?: string): Promise<Result<ChecklistRunView, string>> {
    const current = await this.read(runId)
    if (current[1] !== null || current[0] === null) return fail(current[1] ?? "run unavailable")
    const state = current[0]
    const removed = state.blocked.filter((item) => {
      if (target === undefined || target === "" || target === "all") return true
      return item.id === target || item.hash === target
    })
    const blocked = state.blocked.filter((item) => !removed.includes(item))
    const forgotten = await this.forgetBlocked(removed.map((item) => item.hash))
    if (forgotten[1] !== null) return fail(forgotten[1])
    const resumed = await this.write({
      ...state,
      blocked,
      status: state.status === "waiting" ? "running" : state.status,
      message: "unblocked by human",
      updated_at: new Date().toISOString(),
    })
    if (resumed[1] !== null) return fail(resumed[1])
    return this.view(runId)
  }

  async blockedLedger(): Promise<Result<ChecklistBlockedLedgerEntry[], string>> {
    const path = join(this.root, "blocked.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      if (readError?.includes("ENOENT") === true) return ok([])
      return fail(readError ?? "blocked ledger is unavailable")
    }
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || !Array.isArray(parsed)) return ok([])
    const entries: ChecklistBlockedLedgerEntry[] = []
    for (const value of parsed) {
      if (typeof value !== "object" || value === null) continue
      const record = value as Record<string, unknown>
      if (
        typeof record["id"] !== "string" ||
        typeof record["title"] !== "string" ||
        typeof record["hash"] !== "string" ||
        typeof record["reason"] !== "string" ||
        typeof record["attempts"] !== "number" ||
        typeof record["needs_human"] !== "boolean" ||
        typeof record["checklist_path"] !== "string" ||
        typeof record["run_id"] !== "string" ||
        typeof record["blocked_at"] !== "string"
      ) {
        continue
      }
      entries.push({
        id: record["id"],
        title: record["title"],
        hash: record["hash"],
        reason: record["reason"],
        attempts: record["attempts"],
        needs_human: record["needs_human"],
        checklist_path: record["checklist_path"],
        run_id: record["run_id"],
        blocked_at: record["blocked_at"],
      })
    }
    return ok(entries)
  }

  async rememberBlocked(
    runId: string,
    checklistPath: string,
    item: ChecklistBlockedItem,
  ): Promise<Result<true, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const read = await this.blockedLedger()
    if (read[1] !== null || read[0] === null) return fail(read[1] ?? "blocked ledger unavailable")
    const entry: ChecklistBlockedLedgerEntry = {
      ...item,
      checklist_path: checklistPath,
      run_id: runId,
      blocked_at: new Date().toISOString(),
    }
    const next = [...read[0].filter((existing) => existing.hash !== item.hash), entry]
    const path = join(this.root, "blocked.json")
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(next, null, 2)}\n`),
    )
    if (writeError !== null || written === 0)
      return fail(writeError ?? "blocked ledger not written")
    return ok(true)
  }

  async forgetBlocked(hashes: string[]): Promise<Result<true, string>> {
    if (hashes.length === 0) return ok(true)
    const read = await this.blockedLedger()
    if (read[1] !== null || read[0] === null) return fail(read[1] ?? "blocked ledger unavailable")
    const remove = new Set(hashes)
    const next = read[0].filter((entry) => !remove.has(entry.hash))
    const path = join(this.root, "blocked.json")
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(next, null, 2)}\n`),
    )
    if (writeError !== null || written === 0)
      return fail(writeError ?? "blocked ledger not written")
    return ok(true)
  }

  async finalizeCancellation(
    runId: string,
    message = "cancelled by human",
  ): Promise<Result<ChecklistRunState, string>> {
    const read = await this.read(runId)
    if (read[1] !== null || read[0] === null) return fail(read[1] ?? "run unavailable")
    const state = read[0]
    if (state.status === "finished" || state.status === "failed") return ok(state)
    const updated: ChecklistRunState =
      state.status === "cancelled"
        ? { ...state, message, updated_at: new Date().toISOString() }
        : {
            ...state,
            status: "cancelled",
            current: null,
            message,
            updated_at: new Date().toISOString(),
          }
    const written = await this.write(updated)
    if (written[1] !== null || written[0] === null) return fail(written[1] ?? "state failed")
    const events = await this.events(runId)
    if (events[1] === null && events[0] !== null) {
      if (!events[0].some((event) => event.kind === "run.cancelled")) {
        await this.appendEvent(runId, { kind: "run.cancelled", message })
      }
    } else {
      await this.appendEvent(runId, { kind: "run.cancelled", message })
    }
    return ok(written[0])
  }

  async acquireLease(runId: string, processId: number): Promise<Result<true, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const path = join(this.runDirectory(runId), "supervisor.json")
    await mkdir(dirname(path), { recursive: true })
    const written = await attemptAsync(async () => {
      const handle = await open(path, "wx")
      await handle.writeFile(
        `${JSON.stringify({ pid: processId, updated_at: new Date().toISOString() })}\n`,
      )
      await handle.close()
      return true
    })
    if (written[1] !== null) return fail(`supervisor lease is already held: ${runId}`)
    return ok(true)
  }

  async writeLease(runId: string, processId: number): Promise<Result<true, string>> {
    const path = join(this.runDirectory(runId), "supervisor.json")
    const written = await attemptAsync(() =>
      Bun.write(
        path,
        `${JSON.stringify({ pid: processId, updated_at: new Date().toISOString() })}\n`,
      ),
    )
    if (written[1] !== null || written[0] === 0) return fail(written[1] ?? "lease was not written")
    return ok(true)
  }

  async readLease(
    runId: string,
  ): Promise<Result<{ pid: number; updated_at: string } | null, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const path = join(this.runDirectory(runId), "supervisor.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) return ok(null)
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || typeof parsed !== "object" || parsed === null) return ok(null)
    const record = parsed as Record<string, unknown>
    if (typeof record["pid"] !== "number" || typeof record["updated_at"] !== "string") {
      return ok(null)
    }
    return ok({ pid: record["pid"], updated_at: record["updated_at"] })
  }

  async releaseLease(runId: string, processId: number): Promise<void> {
    const lease = await this.readLease(runId)
    if (lease[1] !== null || lease[0] === null || lease[0].pid !== processId) return
    await rm(join(this.runDirectory(runId), "supervisor.json"), { force: true })
  }

  async requestCancel(runId: string): Promise<Result<true, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const path = join(this.runDirectory(runId), "cancel")
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() => Bun.write(path, "cancel\n"))
    if (writeError !== null || written === 0) return fail(writeError ?? "cancel was not written")
    return ok(true)
  }

  async cancelled(runId: string): Promise<Result<boolean, string>> {
    const valid = this.validRunId(runId)
    if (valid[1] !== null) return fail(valid[1])
    const [exists, checkError] = await attemptAsync(() =>
      stat(join(this.runDirectory(runId), "cancel")),
    )
    if (exists !== null) return ok(true)
    if (checkError?.includes("ENOENT") === true) return ok(false)
    return fail(checkError ?? "cannot inspect cancellation")
  }

  private artifactPath(runId: string, kind: ChecklistArtifactKind): string {
    return join(this.runDirectory(runId), "artifacts", `${kind}.json`)
  }

  private activeRolePath(runId: string): string {
    return join(this.runDirectory(runId), "active-role.json")
  }

  private eventsPath(runId: string): string {
    return join(this.runDirectory(runId), "events.jsonl")
  }

  private async select(runId?: string): Promise<Result<ChecklistRunState | null, string>> {
    if (runId !== undefined) return this.read(runId)
    const runs = await this.runs()
    if (runs[1] !== null || runs[0] === null) return fail(runs[1] ?? "cannot list checklist runs")
    return ok(runs[0][0] ?? null)
  }

  private validRunId(runId: string): Result<true, string> {
    if (
      runId === "" ||
      runId === "." ||
      runId === ".." ||
      runId.includes("/") ||
      runId.includes("\\")
    ) {
      return fail(`checklist run id is invalid: ${runId}`)
    }
    return ok(true)
  }

  private normalize(value: unknown): ChecklistRunState | null {
    if (typeof value !== "object" || value === null) return null
    const record = value as Record<string, unknown>
    if (record["version"] !== 1) return null
    if (typeof record["run_id"] !== "string" || record["run_id"] === "") return null
    const state = value as ChecklistRunState
    if (typeof state.status !== "string") return null
    if (!Array.isArray(state.accepted) || !Array.isArray(state.blocked)) return null
    if (state.current === null) return state
    const current = state.current as Partial<ChecklistCurrentItem>
    const normalized: ChecklistCurrentItem = {
      ...(state.current as ChecklistCurrentItem),
      defects: Array.isArray(current.defects) ? current.defects : [],
      worker_windows: typeof current.worker_windows === "number" ? current.worker_windows : 0,
      worker_stalls: typeof current.worker_stalls === "number" ? current.worker_stalls : 0,
      progress_signature:
        typeof current.progress_signature === "string" ? current.progress_signature : null,
    }
    return { ...state, current: normalized }
  }
}
