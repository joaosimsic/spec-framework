import { attempt, attemptAsync, fail, ok, type Result } from "../../core/result"
import type { AnalysisRuntime } from "../analysis-runtime"
import type { CaptureLaunchFailure } from "../capture-launch-types"
import type { WorkbenchRuntimeCaptureLaunch } from "../runtime-capture-launch"
import type { WorkbenchFailure } from "../failure"
import { WorkbenchFailureFactory } from "../failure"

const MAX_BODY_BYTES = 1024 * 1024

export class CaptureApiRouter {
  constructor(
    private readonly runtime: AnalysisRuntime,
    private readonly capture: WorkbenchRuntimeCaptureLaunch | null,
  ) {}

  async handle(
    request: Request,
    segments: string[],
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const path = segments.slice(2)
    const projectCapture = path[0] === "projects" && path[2] === "capture"
    const sessionStop = path[0] === "capture" && path[1] === "sessions"
    if (!projectCapture && !sessionStop) return ok(null)
    if (this.capture === null) {
      return fail(
        WorkbenchFailureFactory.forbidden("runtime capture launch requires a local workbench"),
      )
    }
    if (sessionStop) return this.stop(request, path)
    return this.project(request, path)
  }

  private async project(
    request: Request,
    path: string[],
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    if (request.method !== "POST" || path.length !== 4) {
      return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
    }
    const project = this.runtime.currentProject()
    if (project === null || project.id !== path[1]) {
      return fail(WorkbenchFailureFactory.notFound("project not found"))
    }
    const body = await this.body(request)
    if (body[1] !== null) return fail(body[1])
    if (!this.isRecord(body[0])) {
      return fail(WorkbenchFailureFactory.badRequest("body must be an object"))
    }
    const scenarioId = body[0]["scenario_id"]
    if (typeof scenarioId !== "string" || scenarioId.trim() === "") {
      return fail(WorkbenchFailureFactory.badRequest("scenario_id must be a non-empty string"))
    }
    if (body[0]["confirmed"] !== true) {
      return fail(WorkbenchFailureFactory.badRequest("explicit confirmation is required"))
    }
    const capture = this.capture
    if (capture === null) {
      return fail(
        WorkbenchFailureFactory.forbidden("runtime capture launch requires a local workbench"),
      )
    }
    if (path[3] === "launch-token") {
      const issued = await capture.issueToken(scenarioId)
      if (issued[1] !== null) return fail(this.failure(issued[1]))
      return ok(this.envelope(issued[0]))
    }
    if (path[3] === "sessions") {
      const token = body[0]["launch_token"]
      if (typeof token !== "string" || token.length < 32) {
        return fail(WorkbenchFailureFactory.badRequest("launch_token is required"))
      }
      const launched = await capture.launch(scenarioId, token)
      if (launched[1] !== null) return fail(this.failure(launched[1]))
      return ok(this.envelope(launched[0], 201))
    }
    return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
  }

  private async stop(
    request: Request,
    path: string[],
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    if (request.method !== "POST" || path.length !== 4 || path[3] !== "stop") {
      return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
    }
    const sessionId = path[2]
    if (sessionId === undefined) {
      return fail(WorkbenchFailureFactory.notFound("capture session not found"))
    }
    const body = await this.body(request)
    if (body[1] !== null) return fail(body[1])
    if (!this.isRecord(body[0])) {
      return fail(WorkbenchFailureFactory.badRequest("body must be an object"))
    }
    const capture = this.capture
    if (capture === null) {
      return fail(
        WorkbenchFailureFactory.forbidden("runtime capture launch requires a local workbench"),
      )
    }
    const stopped = await capture.stop(sessionId)
    if (stopped[1] !== null) return fail(this.failure(stopped[1]))
    return ok(this.envelope(stopped[0]))
  }

  private async body(request: Request): Promise<Result<unknown, WorkbenchFailure>> {
    const [text, textError] = await attemptAsync(() => request.text())
    if (textError !== null || text === null) {
      return fail(WorkbenchFailureFactory.badRequest(textError ?? "cannot read request body"))
    }
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return fail(WorkbenchFailureFactory.badRequest("request body is too large"))
    }
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null) return fail(WorkbenchFailureFactory.badRequest("invalid JSON body"))
    return ok(parsed)
  }

  private failure(captureFailure: CaptureLaunchFailure): WorkbenchFailure {
    switch (captureFailure.kind) {
      case "not_found":
        return WorkbenchFailureFactory.notFound(captureFailure.message)
      case "invalid":
        return WorkbenchFailureFactory.badRequest(captureFailure.message)
      case "forbidden":
        return WorkbenchFailureFactory.forbidden(captureFailure.message)
      case "conflict":
        return WorkbenchFailureFactory.conflict(captureFailure.message)
      case "unavailable":
        return WorkbenchFailureFactory.unavailable(captureFailure.message)
      default: {
        const exhaustive: never = captureFailure.kind
        return exhaustive
      }
    }
  }

  private envelope(data: unknown, status = 200): Response {
    return Response.json({ data }, { status, headers: { "cache-control": "no-store" } })
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
