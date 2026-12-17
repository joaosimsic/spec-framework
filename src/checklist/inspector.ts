import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "../refinement/process"
import { ChecklistCatalog } from "./catalog"
import { ChecklistRunStore } from "./store"
import type { ChecklistArtifactKind } from "./store"
import type {
  ChecklistChangesView,
  ChecklistLogTailView,
  ChecklistRunDetailView,
  ChecklistRunItemView,
  ChecklistRunState,
  ChecklistRunSummaryView,
} from "./types"
import { ChecklistWorkspace } from "./workspace"

const MAX_DIFF = 20000
const LOG_TAIL = 8000

export class ChecklistRunInspector {
  private readonly store: ChecklistRunStore

  constructor(private readonly baseDirectory: string) {
    this.store = new ChecklistRunStore(baseDirectory)
  }

  async summaries(): Promise<Result<ChecklistRunSummaryView[], string>> {
    const runs = await this.store.runs()
    if (runs[1] !== null || runs[0] === null) return fail(runs[1] ?? "cannot list runs")
    return ok(runs[0].map((state) => this.summary(state)))
  }

  async detail(runId: string): Promise<Result<ChecklistRunDetailView, string>> {
    const view = await this.store.view(runId)
    if (view[1] !== null || view[0] === null) return fail(view[1] ?? "run unavailable")
    const run = view[0]
    const [events, logs, activeRole] = await Promise.all([
      this.store.events(run.run_id),
      this.store.logMetadata(run.run_id),
      this.store.readActiveRole(run.run_id),
    ])
    const eventsValue = events[1] === null && events[0] !== null ? events[0] : []
    const logsValue = logs[1] === null && logs[0] !== null ? logs[0] : []
    const activeValue = activeRole[1] === null ? activeRole[0] : null
    const logTail = await this.latestLogTail(run.run_id, activeValue?.log_file, logsValue)
    const artifacts = {
      triage: await this.artifact(run.run_id, "triage"),
      implementation: await this.artifact(run.run_id, "implementation"),
      gate: await this.artifact(run.run_id, "gate"),
      review: await this.artifact(run.run_id, "review"),
    }
    const changes = await this.changes(run)
    const items = await this.items(run)
    return ok({
      run,
      items,
      events: eventsValue,
      artifacts,
      changes,
      active_role: activeValue,
      logs: logsValue,
      log_tail: logTail,
    })
  }

  private summary(state: ChecklistRunState): ChecklistRunSummaryView {
    return {
      run_id: state.run_id,
      status: state.status,
      branch: state.branch,
      message: state.message,
      updated_at: state.updated_at,
      current_id: state.current?.id ?? null,
      current_phase: state.current?.phase ?? null,
      accepted_count: state.accepted.length,
      blocked_count: state.blocked.length,
    }
  }

  private async artifact(runId: string, kind: ChecklistArtifactKind): Promise<unknown | null> {
    const artifact = await this.store.artifact(runId, kind)
    if (artifact[1] !== null || artifact[0] === null) return null
    return artifact[0]
  }

  private async changes(state: ChecklistRunState): Promise<ChecklistChangesView | null> {
    const opened = await ChecklistWorkspace.open(this.baseDirectory, state)
    if (opened[1] !== null || opened[0] === null) return null
    const workspace = opened[0]
    const paths = await workspace.changedPaths()
    if (paths[1] !== null || paths[0] === null) return null
    const stat = await workspace.diffStat()
    if (stat[1] !== null || stat[0] === null) return null
    const diff = await workspace.diffHead()
    if (diff[1] !== null || diff[0] === null) return null
    const text = diff[0].length <= MAX_DIFF ? diff[0] : diff[0].slice(-MAX_DIFF)
    return { paths: paths[0], diff_stat: stat[0], diff: text }
  }

  private async items(state: ChecklistRunState): Promise<ChecklistRunItemView[]> {
    const text = await this.checklistText(state)
    if (text === null) return []
    const accepted = new Set(state.accepted.map((item) => item.id))
    const blocked = new Set(state.blocked.map((item) => item.id))
    return ChecklistCatalog.parse(text).map((item) => {
      const active = state.current?.id === item.id
      const itemState = active
        ? "active"
        : blocked.has(item.id)
          ? "blocked"
          : accepted.has(item.id) || item.checked
            ? "accepted"
            : "pending"
      return {
        id: item.id,
        title: item.text,
        hash: item.hash,
        checked: item.checked,
        state: itemState,
      }
    })
  }

  private async checklistText(state: ChecklistRunState): Promise<string | null> {
    const [worktreeText] = await attemptAsync(() =>
      Bun.file(join(state.worktree, state.checklist_path)).text(),
    )
    if (worktreeText !== null) return worktreeText
    const branch = await ChildProcess.run(
      ["git", "show", `${state.branch}:${state.checklist_path}`],
      { cwd: this.baseDirectory, timeoutMs: 15000 },
    )
    if (branch[1] === null && branch[0] !== null && branch[0].exitCode === 0) {
      return branch[0].stdout
    }
    const [baseText] = await attemptAsync(() =>
      Bun.file(join(this.baseDirectory, state.checklist_path)).text(),
    )
    return baseText
  }

  private async latestLogTail(
    runId: string,
    activeLog: string | undefined,
    logs: Array<{ name: string }>,
  ): Promise<ChecklistLogTailView | null> {
    const name = activeLog ?? logs[0]?.name
    if (name === undefined) return null
    const tail = await this.store.logTail(runId, name, LOG_TAIL)
    if (tail[1] !== null || tail[0] === null) return null
    return { name, text: tail[0] }
  }
}
