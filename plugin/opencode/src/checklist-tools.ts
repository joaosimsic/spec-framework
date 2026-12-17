import {
  attempt,
  ChecklistRoleProcesses,
  ChecklistRunStore,
  fail,
  type ChecklistArtifactKind,
  type ChecklistReviewView,
  type ChecklistRunView,
  type Result,
} from "@spec-framework/cli/plugin"
import { defineTool, type ToolDefinition } from "./tool"
import { z } from "zod"

const LEASE_STALE_MS = 30000

export class ChecklistCoordinator {
  private readonly store: ChecklistRunStore

  constructor(private readonly baseDirectory: string) {
    this.store = new ChecklistRunStore(baseDirectory)
  }

  async start(): Promise<Result<ChecklistRunView, string>> {
    return fail(
      "Checklist runs are attached, not detached. Run `bun run checklist` in a terminal or open the workbench Checklist page and press Start.",
    )
  }

  status(runId?: string): Promise<Result<ChecklistRunView, string>> {
    return this.store.view(runId)
  }

  review(runId?: string): Promise<Result<ChecklistReviewView, string>> {
    return this.store.review(runId)
  }

  async cancel(runId?: string): Promise<Result<ChecklistRunView, string>> {
    const selected = await this.store.view(runId)
    if (selected[1] !== null || selected[0] === null) {
      return fail(selected[1] ?? "no checklist runs")
    }
    const selectedRunId = selected[0].run_id
    const requested = await this.store.requestCancel(selectedRunId)
    if (requested[1] !== null) return fail(requested[1])
    await new ChecklistRoleProcesses(this.store, selectedRunId).stopActive()
    if (!(await this.leaseLive(selectedRunId)) && selected[0].status !== "finished") {
      await this.store.write({
        ...selected[0],
        status: "cancelled",
        message: "cancelled by human",
        updated_at: new Date().toISOString(),
      })
    }
    return this.store.view(selectedRunId)
  }

  async unblock(runId?: string, target?: string): Promise<Result<ChecklistRunView, string>> {
    const selected = await this.store.view(runId)
    if (selected[1] !== null || selected[0] === null) {
      return fail(selected[1] ?? "no checklist runs")
    }
    const unblocked = await this.store.unblock(selected[0].run_id, target)
    if (unblocked[1] !== null) return fail(unblocked[1])
    return this.store.view(selected[0].run_id)
  }

  record(
    runId: string,
    kind: ChecklistArtifactKind,
    payload: unknown,
    runDirectory?: string,
  ): Promise<Result<true, string>> {
    if (runDirectory !== undefined) return this.store.recordArtifactAt(runDirectory, kind, payload)
    return this.store.recordArtifact(runId, kind, payload)
  }

  private async leaseLive(runId: string): Promise<boolean> {
    const lease = await this.store.readLease(runId)
    if (lease[1] !== null || lease[0] === null) return false
    const age = Date.now() - Date.parse(lease[0].updated_at)
    if (!Number.isFinite(age) || age > LEASE_STALE_MS) return false
    const alive = attempt(() => {
      process.kill(lease[0]?.pid ?? -1, 0)
      return true
    })
    return alive[1] === null
  }
}

export interface ChecklistToolDependencies {
  coordinator: ChecklistCoordinator
}

export function checklistTools(
  dependencies: ChecklistToolDependencies,
): Record<string, ToolDefinition> {
  return {
    spec_checklist_start: defineTool({
      description:
        "Explain how to start an attached checklist run. Detached checklist supervisors are retired.",
      input: {},
      async execute(_args, _context) {
        const [view, error] = await dependencies.coordinator.start()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),
    spec_checklist_status: defineTool({
      description: "Show the latest or selected checklist implementation run.",
      input: {
        run_id: z.string().optional().describe("Checklist run id; defaults to the latest run"),
      },
      async execute(args, _context) {
        const [view, error] = await dependencies.coordinator.status(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),
    spec_checklist_review: defineTool({
      description: "Summarize accepted commits and blocked checklist items.",
      input: {
        run_id: z.string().optional().describe("Checklist run id; defaults to the latest run"),
      },
      async execute(args, _context) {
        const [view, error] = await dependencies.coordinator.review(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),
    spec_checklist_cancel: defineTool({
      description: "Cancel an active checklist run and discard its in-progress candidate.",
      input: {
        run_id: z
          .string()
          .optional()
          .describe("Checklist run id; defaults to the latest active run"),
      },
      async execute(args, _context) {
        const [view, error] = await dependencies.coordinator.cancel(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),
    spec_checklist_unblock: defineTool({
      description: "Unblock checklist items so the attached run host considers them again.",
      input: {
        run_id: z.string().optional().describe("Checklist run id; defaults to the latest run"),
        item: z
          .string()
          .optional()
          .describe("Blocked item id or hash; omit to unblock every blocked item"),
      },
      async execute(args, _context) {
        const [view, error] = await dependencies.coordinator.unblock(args.run_id, args.item)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),
    spec_checklist_record: defineTool({
      description: "Record a checklist role artifact for the current item.",
      input: {
        run_id: z.string(),
        run_directory: z.string(),
        kind: z.enum(["triage", "implementation", "review"]),
        payload: z.unknown(),
      },
      async execute(args, _context) {
        const [recorded, error] = await dependencies.coordinator.record(
          args.run_id,
          args.kind,
          args.payload,
          args.run_directory,
        )
        if (error !== null || recorded === null) return failure(error)
        return { content: `recorded ${args.kind} artifact for ${args.run_id}` }
      },
    }),
  }
}

function failure(error: string | null): { content: string } {
  return { content: `Error: ${error ?? "checklist operation failed"}` }
}
