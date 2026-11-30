import type { GitState } from "../analysis/git-state"

export interface SnapshotStalenessInput {
  commit: string
  dirty: boolean
}

export class WorkbenchStaleness {
  static isStale(snapshot: SnapshotStalenessInput | null, workspace: GitState | null): boolean {
    if (snapshot === null || workspace === null) return false

    return (
      snapshot.commit !== workspace.commit ||
      (!snapshot.dirty && !workspace.clean) ||
      (snapshot.dirty && workspace.clean)
    )
  }
}
