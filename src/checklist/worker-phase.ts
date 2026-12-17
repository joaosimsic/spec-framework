import { fail, ok, type Result } from "../core/result"
import { parseImplementation } from "./artifacts"
import { ChecklistWorkerPrompt } from "./handoff"
import type { ChecklistRoleInvocations } from "./invocations"
import type { ChecklistJournal } from "./journal"
import { CHECKLIST_INFRA_PREFIX } from "./role-host"
import type { ChecklistRunStore } from "./store"
import type {
  ChecklistCurrentItem,
  ChecklistItem,
  ChecklistRunState,
  ChecklistTriageArtifact,
} from "./types"
import type { ChecklistWorkspace } from "./workspace"

export interface ChecklistWorkerResult {
  state: ChecklistRunState
  stalled: string | null
}

const MAX_WORKER_STALLS = 2

export class ChecklistWorkerPhase {
  constructor(
    private readonly runId: string,
    private readonly store: ChecklistRunStore,
    private readonly workspace: ChecklistWorkspace,
    private readonly invocations: ChecklistRoleInvocations,
    private readonly journal: ChecklistJournal,
    private readonly workerTimeoutMs: number,
  ) {}

  async advance(
    state: ChecklistRunState,
    item: ChecklistItem,
    triage: ChecklistTriageArtifact,
  ): Promise<Result<ChecklistWorkerResult, string>> {
    if (state.current === null) return fail("checklist item is missing")
    const existing = await this.invocations.read("implementation", parseImplementation)
    if (existing !== null) return this.toGate(state)
    const windowNumber = state.current.worker_windows + 1
    await this.journal.record(
      "worker.window.started",
      `${item.id} worker window ${windowNumber} started`,
      { itemId: item.id, phase: "implement", data: { window: windowNumber } },
    )
    const handoff = await this.handoff(state.current, item, triage)
    if (handoff[1] !== null || handoff[0] === null) return fail(handoff[1] ?? "handoff failed")
    const executed = await this.invocations.runWindow(
      "spec-checklist-worker",
      "implementation",
      ChecklistWorkerPrompt.describe(handoff[0]),
      this.workerTimeoutMs,
    )
    if (executed[1] !== null) {
      return fail(
        executed[1].startsWith(CHECKLIST_INFRA_PREFIX)
          ? executed[1]
          : `${CHECKLIST_INFRA_PREFIX} ${executed[1]}`,
      )
    }
    const recorded = await this.invocations.read("implementation", parseImplementation)
    if (recorded !== null) {
      await this.journal.record(
        "worker.window.ended",
        `${item.id} worker window ${windowNumber} recorded implementation`,
        {
          itemId: item.id,
          phase: "implement",
          data: { window: windowNumber, timed_out: executed[0].timedOut, recorded: true },
        },
      )
      return this.toGate(state)
    }
    const signature = await this.workspace.progressSignature()
    if (signature[1] !== null || signature[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} progress check failed: ${signature[1] ?? "unknown"}`)
    }
    const before = state.current.progress_signature ?? signature[0]
    const progressed = signature[0] !== before
    const stalls = progressed ? 0 : state.current.worker_stalls + 1
    if (stalls >= MAX_WORKER_STALLS) {
      await this.journal.record(
        "worker.window.ended",
        `${item.id} worker window ${windowNumber} stalled`,
        {
          itemId: item.id,
          phase: "implement",
          data: {
            window: windowNumber,
            progressed: false,
            stalls,
            timed_out: executed[0].timedOut,
          },
        },
      )
      return ok({
        state,
        stalled: "worker made no file progress in two consecutive context windows",
      })
    }
    const persisted = await this.persist(state, {
      current: {
        ...state.current,
        worker_windows: state.current.worker_windows + 1,
        worker_stalls: stalls,
        progress_signature: signature[0],
      },
    })
    if (persisted[1] !== null || persisted[0] === null) {
      return fail(persisted[1] ?? "state failed")
    }
    await this.journal.record(
      "worker.window.ended",
      progressed
        ? `${item.id} worker window ${windowNumber} made file progress`
        : `${item.id} worker window ${windowNumber} made no file progress`,
      {
        itemId: item.id,
        phase: "implement",
        data: {
          window: windowNumber,
          progressed,
          stalls,
          timed_out: executed[0].timedOut,
          recorded: false,
        },
      },
    )
    if (progressed) {
      await this.journal.record("worker.progressed", `${item.id} worktree progress detected`, {
        itemId: item.id,
        phase: "implement",
        data: { window: windowNumber },
      })
    }
    return ok({ state: persisted[0], stalled: null })
  }

  private async toGate(state: ChecklistRunState): Promise<Result<ChecklistWorkerResult, string>> {
    if (state.current === null) return fail("checklist item is missing")
    const persisted = await this.persist(state, {
      current: { ...state.current, phase: "gate" },
    })
    if (persisted[1] !== null || persisted[0] === null) {
      return fail(persisted[1] ?? "state failed")
    }
    await this.journal.record("phase.changed", `${state.current.id} -> gate`, {
      itemId: state.current.id,
      phase: "gate",
    })
    return ok({ state: persisted[0], stalled: null })
  }

  private async handoff(
    current: ChecklistCurrentItem,
    item: ChecklistItem,
    triage: ChecklistTriageArtifact,
  ) {
    const changed = await this.workspace.changedPaths()
    if (changed[1] !== null || changed[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} changed paths failed: ${changed[1] ?? "unknown"}`)
    }
    const stat = await this.workspace.diffStat()
    if (stat[1] !== null || stat[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} diff stat failed: ${stat[1] ?? "unknown"}`)
    }
    const diff = await this.workspace.diffHead()
    if (diff[1] !== null || diff[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} diff failed: ${diff[1] ?? "unknown"}`)
    }
    const gateArtifact = await this.store.artifact(this.runId, "gate")
    const gateOutput =
      gateArtifact[1] === null && gateArtifact[0] !== null ? JSON.stringify(gateArtifact[0]) : ""
    return ok({
      runId: this.runId,
      itemId: item.id,
      itemText: item.text,
      triage,
      current,
      changedPaths: changed[0],
      diffStat: stat[0],
      diff: diff[0],
      gateOutput,
    })
  }

  private persist(
    state: ChecklistRunState,
    patch: Partial<ChecklistRunState>,
  ): Promise<Result<ChecklistRunState, string>> {
    return this.store.write({ ...state, ...patch, updated_at: new Date().toISOString() })
  }
}
