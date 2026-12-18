export interface ChecklistItem {
  id: string
  section: number
  ordinal: number
  text: string
  hash: string
  checked: boolean
  lineStart: number
  lineEnd: number
}

export interface ChecklistTriageArtifact {
  version: 1
  classification: "implementable" | "human_decision" | "already_done"
  deliverable: string
  acceptance_criteria: string[]
  decisions: string[]
  notes: string
}

export interface ChecklistImplementationArtifact {
  version: 1
  summary: string
  tests: string[]
  docs: string[]
}

export interface ChecklistReviewArtifact {
  version: 1
  verdict: "accept" | "reject"
  defects: string[]
  summary: string
}

export type ChecklistPhase = "triage" | "implement" | "retry" | "gate" | "review" | "commit"

export interface ChecklistCurrentItem {
  id: string
  title: string
  hash: string
  attempt: number
  phase: ChecklistPhase
  defects: string[]
  worker_windows: number
  worker_stalls: number
  progress_signature: string | null
}

export interface ChecklistActiveRole {
  pid: number
  pgid: number
  agent: string
  started_at: string
  log_file?: string
}

export type ChecklistEventKind =
  | "run.started"
  | "run.resumed"
  | "run.waiting"
  | "run.finished"
  | "run.cancelled"
  | "run.failed"
  | "item.started"
  | "item.triaged"
  | "item.blocked"
  | "worker.window.started"
  | "worker.window.ended"
  | "worker.progressed"
  | "gate.started"
  | "gate.finished"
  | "review.started"
  | "review.finished"
  | "commit.finished"
  | "retry.scheduled"
  | "infrastructure.failure"
  | "phase.changed"

export interface ChecklistEvent {
  at: string
  kind: ChecklistEventKind
  message: string
  item_id?: string
  phase?: ChecklistPhase
  data?: Record<string, unknown>
}

export interface ChecklistRunItemView {
  id: string
  title: string
  hash: string
  checked: boolean
  state: "pending" | "active" | "accepted" | "blocked"
}

export interface ChecklistRunLogView {
  name: string
  size: number
}

export interface ChecklistChangesView {
  paths: string[]
  diff_stat: string
  diff: string
}

export interface ChecklistLogTailView {
  name: string
  text: string
}

export interface ChecklistRunDetailView {
  run: ChecklistRunView
  items: ChecklistRunItemView[]
  events: ChecklistEvent[]
  artifacts: {
    triage: unknown | null
    implementation: unknown | null
    gate: unknown | null
    review: unknown | null
  }
  changes: ChecklistChangesView | null
  active_role: ChecklistActiveRole | null
  logs: ChecklistRunLogView[]
  log_tail: ChecklistLogTailView | null
}

export interface ChecklistRunSummaryView {
  run_id: string
  status: ChecklistRunState["status"]
  branch: string
  message: string
  updated_at: string
  current_id: string | null
  current_phase: ChecklistPhase | null
  accepted_count: number
  blocked_count: number
}

export interface ChecklistAcceptedItem {
  id: string
  title: string
  commit: string
}

export interface ChecklistBlockedItem {
  id: string
  title: string
  hash: string
  reason: string
  attempts: number
  needs_human: boolean
}

export interface ChecklistBlockedLedgerEntry extends ChecklistBlockedItem {
  checklist_path: string
  run_id: string
  blocked_at: string
}

export interface ChecklistRunState {
  version: 1
  run_id: string
  status: "running" | "waiting" | "finished" | "cancelled" | "failed"
  branch: string
  worktree: string
  base_commit: string
  checklist_path: string
  current: ChecklistCurrentItem | null
  accepted: ChecklistAcceptedItem[]
  blocked: ChecklistBlockedItem[]
  message: string
  started_at: string
  updated_at: string
}

export interface ChecklistRunView extends ChecklistRunState {
  cancellation_requested: boolean
}

export interface ChecklistReviewView {
  run_id: string
  status: ChecklistRunState["status"]
  branch: string
  base_commit: string
  accepted: ChecklistAcceptedItem[]
  blocked: ChecklistBlockedItem[]
  message: string
}

export interface ChecklistGateResult {
  passed: boolean
  commands: Array<{ name: string; command: string; exitCode: number; output: string }>
  failures: string[]
}

export interface ChecklistWorkspaceView {
  worktree: string
  branch: string
  baseCommit: string
}

export interface ChecklistHead {
  commit: string
  message: string
}
