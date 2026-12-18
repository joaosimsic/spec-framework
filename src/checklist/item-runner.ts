import { join } from "node:path"
import { fail, ok, type Result } from "../core/result"
import { parseImplementation, parseReview, parseTriage } from "./artifacts"
import { ChecklistCatalog } from "./catalog"
import { ChecklistWorkerPrompt } from "./handoff"
import { ChecklistRoleInvocations } from "./invocations"
import type { ChecklistJournal } from "./journal"
import { CHECKLIST_INFRA_PREFIX, type ChecklistRoleHost } from "./role-host"
import type { ChecklistRunStore } from "./store"
import type { ChecklistCurrentItem, ChecklistItem, ChecklistRunState } from "./types"
import type { ChecklistWorkspace } from "./workspace"
import { ChecklistWorkerPhase } from "./worker-phase"

const MAX_ATTEMPTS = 2

export interface ChecklistItemRunnerOptions {
  triageTimeoutMs: number
  workerTimeoutMs: number
  reviewTimeoutMs: number
}

export class ChecklistItemRunner {
  private readonly invocations: ChecklistRoleInvocations
  private readonly worker: ChecklistWorkerPhase

  constructor(
    private readonly runId: string,
    private readonly store: ChecklistRunStore,
    private readonly workspace: ChecklistWorkspace,
    roles: ChecklistRoleHost,
    private readonly journal: ChecklistJournal,
    private readonly options: ChecklistItemRunnerOptions,
  ) {
    this.invocations = new ChecklistRoleInvocations(runId, store, roles, workspace.worktree)
    this.worker = new ChecklistWorkerPhase(
      runId,
      store,
      workspace,
      this.invocations,
      journal,
      options.workerTimeoutMs,
    )
  }

  async blockCurrent(
    state: ChecklistRunState,
    reason: string,
  ): Promise<Result<ChecklistRunState, string>> {
    const current = state.current
    if (current === null) return fail("checklist current item is missing")
    const found = await this.findItem(current.hash)
    if (found[1] !== null || found[0] === null) return fail(found[1] ?? "checklist item missing")
    return this.block(state, found[0], reason, current.attempt, false)
  }

  async advance(state: ChecklistRunState): Promise<Result<ChecklistRunState, string>> {
    const current = state.current
    if (current === null) return fail("checklist current item is missing")
    const found = await this.findItem(current.hash)
    if (found[1] !== null || found[0] === null) return fail(found[1] ?? "checklist item missing")
    switch (current.phase) {
      case "triage":
        return this.triage(state, found[0], current)
      case "implement":
        return this.implement(state, found[0])
      case "retry":
        return this.retry(state, current)
      case "gate":
        return this.gate(state, found[0])
      case "review":
        return this.review(state, found[0])
      case "commit":
        return this.commit(state, found[0])
    }
  }

  private async triage(
    state: ChecklistRunState,
    item: ChecklistItem,
    current: ChecklistCurrentItem,
  ): Promise<Result<ChecklistRunState, string>> {
    let triage = await this.invocations.read("triage", parseTriage)
    if (triage === null) {
      const prompt = ChecklistWorkerPrompt.triage(this.runId, item.id, item.text)
      const ran = await this.invocations.run(
        "spec-checklist-triager",
        "triage",
        prompt,
        parseTriage,
        this.options.triageTimeoutMs,
      )
      if (ran[1] !== null || ran[0] === null) {
        const error = ran[1] ?? "triage failed"
        if (error.startsWith(CHECKLIST_INFRA_PREFIX)) return fail(error)
        return this.block(state, item, error, 0, true)
      }
      triage = ran[0]
    }
    await this.journal.record("item.triaged", `${item.id} classified ${triage.classification}`, {
      itemId: item.id,
      phase: "triage",
      data: { classification: triage.classification },
    })
    if (triage.classification !== "implementable") {
      const reason =
        triage.classification === "human_decision"
          ? `needs human decision: ${triage.notes || triage.deliverable}`
          : `triage reports already done; verify and update backlog: ${triage.notes}`
      return this.block(state, item, reason, 0, true)
    }
    const signature = await this.workspace.progressSignature()
    if (signature[1] !== null || signature[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} progress signature failed: ${signature[1]}`)
    }
    const persisted = await this.persist(state, {
      current: {
        ...current,
        phase: "implement",
        attempt: 1,
        defects: [],
        worker_windows: 0,
        worker_stalls: 0,
        progress_signature: signature[0],
      },
    })
    if (persisted[1] === null) {
      await this.journal.record("phase.changed", `${item.id} -> implement`, {
        itemId: item.id,
        phase: "implement",
      })
    }
    return persisted
  }

  private async implement(
    state: ChecklistRunState,
    item: ChecklistItem,
  ): Promise<Result<ChecklistRunState, string>> {
    const triage = await this.invocations.read("triage", parseTriage)
    if (triage === null) return fail("triage artifact is unavailable")
    const result = await this.worker.advance(state, item, triage)
    if (result[1] !== null || result[0] === null) return fail(result[1] ?? "worker failed")
    if (result[0].stalled !== null) {
      const attempt = state.current?.attempt ?? 1
      return this.block(state, item, result[0].stalled, attempt, false)
    }
    return ok(result[0].state)
  }

  private async retry(
    state: ChecklistRunState,
    current: ChecklistCurrentItem,
  ): Promise<Result<ChecklistRunState, string>> {
    const reset = await this.workspace.reset()
    if (reset[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} reset failed: ${reset[1]}`)
    await this.invocations.clear("implementation")
    await this.invocations.clear("review")
    const signature = await this.workspace.progressSignature()
    if (signature[1] !== null || signature[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} progress signature failed: ${signature[1]}`)
    }
    return this.persist(state, {
      current: {
        ...current,
        phase: "implement",
        attempt: current.attempt + 1,
        worker_windows: 0,
        worker_stalls: 0,
        progress_signature: signature[0],
      },
    })
  }

  private async gate(
    state: ChecklistRunState,
    item: ChecklistItem,
  ): Promise<Result<ChecklistRunState, string>> {
    await this.journal.record("gate.started", `${item.id} gate started`, {
      itemId: item.id,
      phase: "gate",
    })
    const result = await this.workspace.gate()
    if (result[1] !== null || result[0] === null) {
      const error = result[1] ?? "gate did not run"
      return fail(
        error.startsWith(CHECKLIST_INFRA_PREFIX)
          ? error
          : `${CHECKLIST_INFRA_PREFIX} gate failed: ${error}`,
      )
    }
    const recorded = await this.store.recordArtifact(this.runId, "gate", result[0])
    if (recorded[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} ${recorded[1]}`)
    await this.journal.record(
      "gate.finished",
      result[0].passed
        ? `${item.id} gate passed`
        : `${item.id} gate failed: ${result[0].failures.join("; ")}`,
      {
        itemId: item.id,
        phase: "gate",
        data: { passed: result[0].passed, failures: result[0].failures },
      },
    )
    if (!result[0].passed) {
      return this.contentFailure(state, item, result[0].failures)
    }
    const current = state.current
    if (current === null) return fail("checklist current item is missing")
    const persisted = await this.persist(state, { current: { ...current, phase: "review" } })
    if (persisted[1] === null) {
      await this.journal.record("phase.changed", `${item.id} -> review`, {
        itemId: item.id,
        phase: "review",
      })
    }
    return persisted
  }

  private async review(
    state: ChecklistRunState,
    item: ChecklistItem,
  ): Promise<Result<ChecklistRunState, string>> {
    let review = await this.invocations.read("review", parseReview)
    if (review === null) {
      await this.journal.record("review.started", `${item.id} review started`, {
        itemId: item.id,
        phase: "review",
      })
      const triage = await this.invocations.read("triage", parseTriage)
      const implementation = await this.invocations.read("implementation", parseImplementation)
      if (triage === null || implementation === null) {
        return fail("triage or implementation artifact is unavailable")
      }
      const changed = await this.workspace.changedPaths()
      if (changed[1] !== null || changed[0] === null) {
        return fail(`${CHECKLIST_INFRA_PREFIX} changed paths failed: ${changed[1]}`)
      }
      const prompt = ChecklistWorkerPrompt.review(
        this.runId,
        item.id,
        item.text,
        triage,
        implementation,
        changed[0],
      )
      const ran = await this.invocations.run(
        "spec-checklist-reviewer",
        "review",
        prompt,
        parseReview,
        this.options.reviewTimeoutMs,
      )
      if (ran[1] !== null || ran[0] === null) {
        const error = ran[1] ?? "review failed"
        if (error.startsWith(CHECKLIST_INFRA_PREFIX)) return fail(error)
        return this.contentFailure(state, item, [error])
      }
      review = ran[0]
    }
    await this.journal.record(
      "review.finished",
      `${item.id} review ${review.verdict}: ${review.summary}`,
      {
        itemId: item.id,
        phase: "review",
        data: { verdict: review.verdict, defects: review.defects },
      },
    )
    if (review.verdict === "reject") {
      return this.contentFailure(state, item, review.defects)
    }
    const current = state.current
    if (current === null) return fail("checklist current item is missing")
    const persisted = await this.persist(state, { current: { ...current, phase: "commit" } })
    if (persisted[1] === null) {
      await this.journal.record("phase.changed", `${item.id} -> commit`, {
        itemId: item.id,
        phase: "commit",
      })
    }
    return persisted
  }

  private async commit(
    state: ChecklistRunState,
    item: ChecklistItem,
  ): Promise<Result<ChecklistRunState, string>> {
    const message = `checklist: ${item.id} ${item.text}`
    const head = await this.workspace.head()
    if (head[1] !== null || head[0] === null) {
      return fail(`${CHECKLIST_INFRA_PREFIX} head unavailable: ${head[1]}`)
    }
    const acceptedCommit = state.accepted.at(-1)?.commit ?? state.base_commit
    let commit = head[0].commit
    if (commit !== acceptedCommit) {
      if (head[0].message !== message) {
        return fail("worktree head does not match the accepted commit")
      }
      const changed = await this.workspace.changedPaths()
      if (changed[1] !== null || changed[0] === null) {
        return fail(`${CHECKLIST_INFRA_PREFIX} changed paths failed: ${changed[1]}`)
      }
      if (changed[0].length > 0) return fail("recovered commit has uncommitted changes")
      const adopted = await this.workspace.adoptCommit(commit)
      if (adopted[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} ${adopted[1]}`)
    } else {
      const checked = await this.workspace.markChecked(item)
      if (checked[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} ${checked[1]}`)
      const committed = await this.workspace.commit(message)
      if (committed[1] !== null || committed[0] === null) {
        return fail(`${CHECKLIST_INFRA_PREFIX} commit failed: ${committed[1]}`)
      }
      commit = committed[0]
    }
    const persisted = await this.persist(state, {
      accepted: [...state.accepted, { id: item.id, title: item.text, commit }],
      current: null,
      message: `accepted ${item.id}`,
    })
    if (persisted[1] === null) {
      await this.journal.record("commit.finished", `${item.id} committed ${commit.slice(0, 12)}`, {
        itemId: item.id,
        phase: "commit",
        data: { commit },
      })
    }
    return persisted
  }

  private async contentFailure(
    state: ChecklistRunState,
    item: ChecklistItem,
    defects: string[],
  ): Promise<Result<ChecklistRunState, string>> {
    const current = state.current
    if (current === null) return fail("checklist current item is missing")
    if (current.attempt >= MAX_ATTEMPTS) {
      const reason = defects.join("; ") || "attempts exhausted"
      return this.block(state, item, reason, MAX_ATTEMPTS, false)
    }
    const persisted = await this.persist(state, {
      current: { ...current, phase: "retry", defects },
    })
    if (persisted[1] === null) {
      await this.journal.record(
        "retry.scheduled",
        `${item.id} retry ${current.attempt + 1}/${MAX_ATTEMPTS}: ${defects.join("; ")}`,
        {
          itemId: item.id,
          phase: "retry",
          data: { attempt: current.attempt + 1, defects },
        },
      )
    }
    return persisted
  }

  private async block(
    state: ChecklistRunState,
    item: ChecklistItem,
    reason: string,
    attempts: number,
    needsHuman: boolean,
  ): Promise<Result<ChecklistRunState, string>> {
    const blockedItem = {
      id: item.id,
      title: item.text,
      hash: item.hash,
      reason,
      attempts,
      needs_human: needsHuman,
    }
    const remembered = await this.store.rememberBlocked(
      this.runId,
      state.checklist_path,
      blockedItem,
    )
    if (remembered[1] !== null) return fail(remembered[1] ?? "blocked item was not persisted")
    const persisted = await this.persist(state, {
      current: null,
      blocked: [...state.blocked, blockedItem],
    })
    if (persisted[1] !== null || persisted[0] === null) {
      return fail(persisted[1] ?? "state failed")
    }
    await this.journal.record("item.blocked", `${item.id} blocked: ${reason}`, {
      itemId: item.id,
      data: { reason, attempts, needs_human: needsHuman },
    })
    const reset = await this.workspace.reset()
    if (reset[1] !== null) return fail(`${CHECKLIST_INFRA_PREFIX} reset failed: ${reset[1]}`)
    return ok(persisted[0])
  }

  private async findItem(hash: string): Promise<Result<ChecklistItem | null, string>> {
    const catalog = new ChecklistCatalog(join(this.workspace.worktree, "CHECKLIST.md"))
    const items = await catalog.items()
    if (items[1] !== null || items[0] === null) return fail(items[1] ?? "checklist unavailable")
    const item = items[0].find((candidate) => candidate.hash === hash)
    if (item === undefined) return fail(`checklist item ${hash} is missing`)
    return ok(item)
  }

  private persist(
    state: ChecklistRunState,
    patch: Partial<ChecklistRunState>,
  ): Promise<Result<ChecklistRunState, string>> {
    return this.store.write({ ...state, ...patch, updated_at: new Date().toISOString() })
  }
}
