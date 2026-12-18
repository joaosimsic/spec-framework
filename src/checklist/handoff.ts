import type {
  ChecklistCurrentItem,
  ChecklistImplementationArtifact,
  ChecklistTriageArtifact,
} from "./types"

export interface ChecklistWorkerHandoff {
  runId: string
  itemId: string
  itemText: string
  triage: ChecklistTriageArtifact
  current: ChecklistCurrentItem
  changedPaths: string[]
  diffStat: string
  diff: string
  gateOutput: string
}

export class ChecklistWorkerPrompt {
  private static readonly MAX_DIFF = 16000
  private static readonly MAX_GATE = 4000

  static describe(handoff: ChecklistWorkerHandoff): string {
    const windowNumber = handoff.current.worker_windows + 1
    const changed = handoff.changedPaths.length === 0 ? "(none)" : handoff.changedPaths.join(", ")
    const diffStat = handoff.diffStat === "" ? "(no diff yet)" : handoff.diffStat
    return [
      `Checklist run ${handoff.runId}. You are a fresh worker process in context window ${windowNumber} for checklist item ${handoff.itemId}: ${handoff.itemText}.`,
      "No previous conversation is available. Inspect the current worktree first and continue from any partial changes.",
      `Triage: ${JSON.stringify(handoff.triage)}`,
      `Previous defects or continuation notes: ${JSON.stringify(handoff.current.defects)}`,
      `Changed files in current worktree: ${changed}`,
      `Diff stat:\n${diffStat}`,
      `Current diff (bounded):\n${ChecklistWorkerPrompt.bound(handoff.diff, ChecklistWorkerPrompt.MAX_DIFF)}`,
      `Latest gate/test output:\n${ChecklistWorkerPrompt.bound(handoff.gateOutput, ChecklistWorkerPrompt.MAX_GATE)}`,
      "Implement the checklist item, add tests and docs as needed, run bun run format. Do not commit or edit the CHECKLIST.md checkbox. Record the implementation artifact when this window is complete.",
      "Never add or modify files under docs/design-decisions/. If the item requires a new product, security, schema, or behavior decision, stop and report that human decision is required instead of inventing one.",
    ].join("\n\n")
  }

  static review(
    runId: string,
    itemId: string,
    itemText: string,
    triage: ChecklistTriageArtifact,
    implementation: ChecklistImplementationArtifact,
    changedPaths: string[],
  ): string {
    return `Checklist run ${runId}. Review checklist item ${itemId}: ${itemText}. Triage: ${JSON.stringify(triage)}. Implementation: ${JSON.stringify(implementation)}. Gate passed. Changed files: ${JSON.stringify(changedPaths)}. Inspect the worktree and record accept or reject. Reject any change that adds or modifies docs/design-decisions/ or resolves a human product decision inside automated work.`
  }

  static triage(runId: string, itemId: string, itemText: string): string {
    return `Checklist run ${runId}. Triage checklist item ${itemId}: ${itemText}. Read the repository, docs/open-questions.md, and existing decision records, then record the triage artifact. If the item requires choosing unresolved product, security, schema, or capture behavior not already fixed by an existing decision, classify it human_decision. Do not assume a new decision record may be added automatically.`
  }

  private static bound(text: string, limit: number): string {
    if (text.length <= limit) return text === "" ? "(none)" : text
    const omitted = text.length - limit
    return `[... ${omitted} characters truncated; inspect the worktree for the full content ...]\n${text.slice(-limit)}`
  }
}
