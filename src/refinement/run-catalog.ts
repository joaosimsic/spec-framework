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
  "verify-blind",
  "verify-judge",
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
      if (!entry.isDirectory() || entry.name === "checks") continue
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
    const state = this.normalize(parsed)
    if (state === null) return fail(`refinement run state is invalid: ${runId}`)

    return ok({ id: state.run_id, directory, state })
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

  private normalize(value: unknown): PersistedRefinementState | null {
    if (typeof value !== "object" || value === null) return null
    const record = value as Record<string, unknown>
    if (record["version"] === 4 || record["version"] === 3 || record["version"] === 2) {
      return this.current(record)
    }
    if (record["version"] === 1) return this.legacy(record)

    return null
  }

  private current(record: Record<string, unknown>): PersistedRefinementState | null {
    if (typeof record["run_id"] !== "string" || record["run_id"] === "") return null
    if (typeof record["phase"] !== "string") return null
    if (!PHASES.includes(record["phase"] as RefinementPhase)) return null
    if (typeof record["revision"] !== "number") return null
    if (typeof record["max_revisions"] !== "number" && record["max_revisions"] !== null) {
      return null
    }
    if (typeof record["accepted_revision"] !== "number") return null
    if (typeof record["subject_name"] !== "string") return null
    if (typeof record["updated_at"] !== "string" || record["updated_at"] === "") return null
    if (typeof record["phase_started_at"] !== "string" || record["phase_started_at"] === "") {
      return null
    }
    const artifacts = record["latest_artifacts"]
    if (typeof artifacts !== "object" || artifacts === null) return null
    const artifactPaths = artifacts as Record<string, unknown>
    return {
      ...(record as unknown as PersistedRefinementState),
      version: 4,
      deferred_issues: this.stringList(record["deferred_issues"]),
      attempt: typeof record["attempt"] === "number" ? record["attempt"] : 0,
      max_gate_retries:
        typeof record["max_gate_retries"] === "number" ? record["max_gate_retries"] : 0,
      verification_retries:
        typeof record["verification_retries"] === "number" ? record["verification_retries"] : 0,
      max_verification_retries:
        typeof record["max_verification_retries"] === "number"
          ? record["max_verification_retries"]
          : 0,
      latest_usage:
        typeof record["latest_usage"] === "object" && record["latest_usage"] !== null
          ? (record["latest_usage"] as PersistedRefinementState["latest_usage"])
          : {},
      latest_artifacts: {
        ...(artifactPaths as unknown as PersistedRefinementState["latest_artifacts"]),
        gate: typeof artifactPaths["gate"] === "string" ? artifactPaths["gate"] : null,
      },
    }
  }

  private legacy(record: Record<string, unknown>): PersistedRefinementState | null {
    if (typeof record["run_id"] !== "string" || record["run_id"] === "") return null
    if (typeof record["phase"] !== "string") return null
    if (typeof record["iteration"] !== "number" || typeof record["iterations"] !== "number") {
      return null
    }
    if (typeof record["subject_name"] !== "string") return null
    if (typeof record["updated_at"] !== "string" || record["updated_at"] === "") return null
    const artifacts = record["latest_artifacts"]
    if (typeof artifacts !== "object" || artifacts === null) return null
    const phase = this.legacyPhase(record["phase"])
    if (phase === null) return null

    return {
      version: 4,
      run_id: record["run_id"],
      phase,
      revision: record["iteration"],
      max_revisions: record["iterations"],
      attempt: 0,
      max_gate_retries: 0,
      verification_retries: 0,
      max_verification_retries: 0,
      accepted_revision: 0,
      subject_name: record["subject_name"],
      subject_commit: this.string(record["subject_commit"]),
      tool_base_commit: this.string(record["tool_base_commit"]),
      actionable: this.number(record["actionable"]),
      blockers: this.number(record["blockers"]),
      majors: this.number(record["majors"]),
      minors: this.number(record["minors"]),
      criteria: this.criteria(record["criteria"]),
      gate_failures: this.number(record["gate_failures"]),
      deferred_issues: [],
      worktree: this.string(record["worktree"]),
      report_path: this.nullableString(record["report_path"]),
      diff_path: this.nullableString(record["diff_path"]),
      started_at: this.string(record["started_at"]),
      updated_at: record["updated_at"],
      phase_started_at: this.string(record["updated_at"]),
      message: this.string(record["message"]),
      latest_usage: {},
      latest_artifacts: {
        ...(artifacts as PersistedRefinementState["latest_artifacts"]),
        gate: null,
      },
    }
  }

  private legacyPhase(value: string): RefinementPhase | null {
    if (value === "advanced") return "finished"
    return PHASES.includes(value as RefinementPhase) ? (value as RefinementPhase) : null
  }

  private string(value: unknown): string {
    return typeof value === "string" ? value : ""
  }

  private stringList(value: unknown): string[] {
    if (!Array.isArray(value)) return []
    return value.filter((entry): entry is string => typeof entry === "string")
  }

  private nullableString(value: unknown): string | null {
    return typeof value === "string" ? value : null
  }

  private number(value: unknown): number {
    return typeof value === "number" ? value : 0
  }

  private criteria(value: unknown): Record<string, number> {
    if (typeof value !== "object" || value === null) return {}
    return Object.fromEntries(
      Object.entries(value).filter(
        (entry): entry is [string, number] => typeof entry[1] === "number",
      ),
    )
  }
}
