import { mkdir, readdir, stat } from "node:fs/promises"
import { join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import type { PersistedRefinementState, RefinementPhase } from "./types"

export interface CatalogRun {
  id: string
  directory: string
  state: PersistedRefinementState
}

const PHASES: RefinementPhase[] = [
  "blind",
  "judge",
  "refiner",
  "reviser",
  "gated",
  "advanced",
  "passed",
  "stopped",
  "exhausted",
  "failed",
  "finished",
]

export class RunCatalog {
  private readonly root: string

  constructor(baseDirectory: string) {
    this.root = join(baseDirectory, ".spec", "refinement")
  }

  private directory(runId: string): Result<string, string> {
    if (
      runId === "" ||
      runId === "." ||
      runId === ".." ||
      runId.includes("/") ||
      runId.includes("\\")
    ) {
      return fail(`refinement run id is invalid: ${runId}`)
    }

    return ok(join(this.root, runId))
  }

  async list(): Promise<Result<CatalogRun[], string>> {
    const [present, presentError] = await attemptAsync(() => stat(this.root))
    if (present === null) {
      if (presentError?.includes("ENOENT") === true) return ok([])
      return fail(presentError ?? "cannot read the refinement catalog")
    }
    const [entries, entriesError] = await attemptAsync(() =>
      readdir(this.root, { withFileTypes: true }),
    )
    if (entriesError !== null || entries === null) {
      return fail(entriesError ?? "cannot read the refinement catalog")
    }
    const runs: CatalogRun[] = []
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const read = await this.read(entry.name)
      if (read[1] === null && read[0] !== null) runs.push(read[0])
    }

    return ok(
      runs.sort((left, right) => {
        const byTime = right.state.updated_at.localeCompare(left.state.updated_at)
        return byTime === 0 ? right.id.localeCompare(left.id) : byTime
      }),
    )
  }

  async read(runId: string): Promise<Result<CatalogRun, string>> {
    const resolved = this.directory(runId)
    if (resolved[1] !== null || resolved[0] === null) {
      return fail(resolved[1] ?? "refinement run id is invalid")
    }
    const directory = resolved[0]
    const path = join(directory, "state.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(`refinement run state is unavailable: ${runId}`)
    }
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null) {
      return fail(`refinement run state is invalid: ${runId}`)
    }
    if (!this.isState(parsed)) return fail(`refinement run state is invalid: ${runId}`)

    return ok({ id: parsed.run_id, directory, state: parsed })
  }

  async write(state: PersistedRefinementState): Promise<Result<true, string>> {
    const resolved = this.directory(state.run_id)
    if (resolved[1] !== null || resolved[0] === null) {
      return fail(resolved[1] ?? "refinement run id is invalid")
    }
    const directory = resolved[0]
    const path = join(directory, "state.json")
    await mkdir(directory, { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(state, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "state was not written")

    return ok(true)
  }

  private isState(value: unknown): value is PersistedRefinementState {
    if (typeof value !== "object" || value === null) return false
    const record = value as Record<string, unknown>
    if (record["version"] !== 1) return false
    if (typeof record["run_id"] !== "string" || record["run_id"] === "") return false
    if (typeof record["phase"] !== "string") return false
    if (!PHASES.includes(record["phase"] as RefinementPhase)) return false
    if (typeof record["iteration"] !== "number") return false
    if (typeof record["iterations"] !== "number") return false
    if (typeof record["subject_name"] !== "string") return false
    if (typeof record["updated_at"] !== "string" || record["updated_at"] === "") return false

    return true
  }
}
