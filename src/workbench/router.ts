import { fail, ok, type Result } from "../core/result"
import { GitStateReader } from "../analysis/git-state"
import { GeneratedSpecFreshness } from "../spec"
import { WorkbenchStaleness } from "./staleness"
import { AnalysisApiRouter } from "./api/v1-router"
import { CaptureApiRouter } from "./api/capture-router"
import { ChecklistApiRouter } from "./api/checklist-router"
import type { ChecklistHostService } from "../checklist"
import type { AnalysisRuntime } from "./analysis-runtime"
import type { WorkbenchRuntimeCaptureLaunch } from "./runtime-capture-launch"
import { WorkbenchFailureFactory, type WorkbenchFailure } from "./failure"
import type { WorkbenchSecurity } from "./security"
import type { WorkbenchSession } from "./types"

export interface WorkbenchRouterOptions {
  security: WorkbenchSecurity
  assetReady: boolean
  analysis: AnalysisRuntime
  capture: WorkbenchRuntimeCaptureLaunch | null
  checklist?: ChecklistHostService | null
}

export class WorkbenchRouter {
  constructor(private readonly options: WorkbenchRouterOptions) {}

  async handle(request: Request): Promise<Result<Response, WorkbenchFailure>> {
    const url = new URL(request.url)
    const segments = url.pathname.split("/").filter(Boolean)
    const mutation = request.method !== "GET" && request.method !== "HEAD"
    const [, securityFailure] = this.options.security.check(request, mutation)
    if (securityFailure !== null) return fail(securityFailure)

    if (segments[0] !== "api") return fail(WorkbenchFailureFactory.notFound("unknown endpoint"))
    if (segments[1] === "v1") {
      if (segments[2] === "checklist") {
        if (this.options.checklist === undefined || this.options.checklist === null) {
          return fail(WorkbenchFailureFactory.unavailable("checklist host is unavailable"))
        }
        return new ChecklistApiRouter(
          this.options.analysis.currentPath,
          this.options.checklist,
        ).handle(request, url, segments)
      }
      const capture = await new CaptureApiRouter(
        this.options.analysis,
        this.options.capture,
      ).handle(request, segments)
      if (capture[1] !== null) return fail(capture[1])
      if (capture[0] !== null) return ok(capture[0])
      return new AnalysisApiRouter(this.options.analysis).handle(request, url, segments)
    }
    if (segments.length === 2 && segments[1] === "session" && request.method === "GET") {
      return this.session()
    }

    return fail(WorkbenchFailureFactory.notFound("unknown workbench endpoint"))
  }

  private session(): Result<Response, WorkbenchFailure> {
    const project = this.options.analysis.currentProject()
    const snapshot = project === null ? null : this.options.analysis.latest(project)
    const workspace = project === null ? null : new GitStateReader().read(project.repositoryPath)
    const current = workspace?.[1] === null ? workspace[0] : null
    const stale = WorkbenchStaleness.isStale(snapshot, current)
    const spec =
      project === null
        ? new GeneratedSpecFreshness().inspect(null)
        : this.options.analysis.specStatus(project)
    const session: WorkbenchSession = {
      csrf_token: this.options.security.token,
      mode: "generated",
      project_id: project?.id ?? null,
      snapshot_id: snapshot?.id ?? null,
      commit: snapshot?.commit ?? "",
      dirty: snapshot?.dirty ?? false,
      workspace_commit: current?.commit ?? "",
      workspace_dirty: current === null ? false : !current.clean,
      stale,
      spec_state: spec.state,
      spec_reason: spec.reason,
      views: ["map", "pipeline", "review", "run", "checklist"],
      asset_ready: this.options.assetReady,
    }

    return ok(this.json(session))
  }

  private json(value: unknown, status = 200): Response {
    return Response.json(value, { status, headers: { "cache-control": "no-store" } })
  }
}

export function errorResponse(failure: WorkbenchFailure): Response {
  return Response.json(
    {
      error: {
        code: failure.code,
        message: failure.message,
        ...(failure.choices === undefined ? {} : { choices: failure.choices }),
      },
    },
    { status: failure.status, headers: { "cache-control": "no-store" } },
  )
}
