import type { Result } from "../core/result"

export const CHECKLIST_INFRA_PREFIX = "infra:"

export interface ChecklistRoleRequest {
  agent: string
  prompt: string
  worktree: string
  title: string
  timeoutMs: number
  logFile?: string
}

export interface ChecklistRoleResult {
  exitCode: number
  timedOut: boolean
  output: string
}

export interface ChecklistRoleHost {
  run(request: ChecklistRoleRequest): Promise<Result<ChecklistRoleResult, string>>
}
