import type { ChecklistEventKind, ChecklistPhase } from "./types"
import type { ChecklistRunStore } from "./store"

export interface ChecklistJournalOptions {
  itemId?: string
  phase?: ChecklistPhase
  data?: Record<string, unknown>
}

export class ChecklistJournal {
  constructor(
    private readonly runId: string,
    private readonly store: ChecklistRunStore,
  ) {}

  async record(
    kind: ChecklistEventKind,
    message: string,
    options: ChecklistJournalOptions = {},
  ): Promise<void> {
    await this.store.appendEvent(this.runId, {
      kind,
      message,
      ...(options.itemId === undefined ? {} : { item_id: options.itemId }),
      ...(options.phase === undefined ? {} : { phase: options.phase }),
      ...(options.data === undefined ? {} : { data: options.data }),
    })
  }
}
