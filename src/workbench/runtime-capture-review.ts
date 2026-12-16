import { fail, ok, type Result } from "../core/result"
import type { SnapshotRecord } from "../persistence"
import type { WorkbenchFinding } from "./types"
import type { AnalysisRuntime } from "./analysis-runtime"
import { FindingStatusValue } from "./finding-status"
import { RuntimeCaptureFindingCatalog } from "./runtime-capture-findings"

interface RuntimeReviewFindingState {
  snapshot: SnapshotRecord
  findings: WorkbenchFinding[]
}

export class RuntimeCaptureReviewFindings {
  private readonly catalog: RuntimeCaptureFindingCatalog

  constructor(
    root: string,
    private readonly runtime: AnalysisRuntime,
  ) {
    this.catalog = RuntimeCaptureFindingCatalog.forAnalysis(root, runtime)
  }

  async list(): Promise<Result<WorkbenchFinding[], string>> {
    const loaded = await this.load()
    if (loaded[1] !== null || loaded[0] === null) return fail(loaded[1] ?? "findings unavailable")
    return ok(loaded[0].findings)
  }

  async find(
    findingId: string,
  ): Promise<Result<{ finding: WorkbenchFinding; snapshot: SnapshotRecord } | null, string>> {
    const loaded = await this.load()
    if (loaded[1] !== null || loaded[0] === null) {
      if (loaded[1] !== null) return fail(loaded[1])
      return ok(null)
    }
    const finding = loaded[0].findings.find((item) => item.id === findingId)
    if (finding === undefined) return ok(null)
    return ok({ finding, snapshot: loaded[0].snapshot })
  }

  private async load(): Promise<Result<RuntimeReviewFindingState | null, string>> {
    const project = this.runtime.currentProject()
    if (project === null) return ok(null)
    const snapshot = this.runtime.latest(project)
    if (snapshot === null) return ok(null)
    const listed = await this.catalog.list({
      commit: snapshot.commit,
      snapshot_id: snapshot.id,
      analyzer_version: snapshot.analyzerVersion,
    })
    if (listed[1] !== null) return fail(listed[1])
    const annotations = new Map<string, { status: string; rationale: string }>()
    for (const annotation of this.runtime.annotations.list(project.id)) {
      if (annotation.targetKind !== "runtime_finding") continue
      if (annotations.has(annotation.targetId)) continue
      annotations.set(annotation.targetId, {
        status: annotation.status,
        rationale: annotation.rationale,
      })
    }
    const findings = listed[0].map((entry) => {
      const annotation = annotations.get(entry.finding.id)
      return {
        ...entry.finding,
        status: FindingStatusValue.from(annotation?.status),
        annotation: annotation?.rationale ?? null,
        capture: {
          source: entry.source,
          scenario_id: entry.scenario_id,
          scenario_name: entry.scenario_name,
          session_id: entry.session_id,
        },
      }
    })
    return ok({ snapshot, findings })
  }
}
