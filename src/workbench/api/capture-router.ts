import { attempt, attemptAsync, fail, ok, type Result } from "../../core/result"
import {
  RUNTIME_CAPTURE_ADAPTERS,
  type RuntimeCaptureAdapterKind,
  type RuntimeCaptureInput,
} from "../../runtime"
import type { AnalysisRuntime } from "../analysis-runtime"
import type { CaptureLaunchFailure } from "../capture-launch-types"
import type { WorkbenchRuntimeCaptureLaunch } from "../runtime-capture-launch"
import { RuntimeCaptureReviewFindings } from "../runtime-capture-review"
import { RuntimeCaptureOverlayService } from "../runtime-capture-overlay"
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
    const sessionRoute = path[0] === "capture" && path[1] === "sessions"
    if (!projectCapture && !sessionRoute) return ok(null)
    if (this.capture === null) {
      return fail(
        WorkbenchFailureFactory.forbidden("runtime capture launch requires a local workbench"),
      )
    }
    if (projectCapture) return this.project(request, path, new URL(request.url))
    return this.session(request, path)
  }

  private async project(
    request: Request,
    path: string[],
    url: URL,
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const project = this.runtime.currentProject()
    if (project === null || project.id !== path[1]) {
      return fail(WorkbenchFailureFactory.notFound("project not found"))
    }
    if (path.length !== 4) {
      return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
    }
    if (path[3] === "sessions" && request.method === "GET") return this.sessions()
    if (path[3] === "scenarios" && request.method === "GET") return this.scenarios()
    if (path[3] === "findings" && request.method === "GET") return this.findings()
    if (path[3] === "overlay" && request.method === "GET") return this.overlay(url)
    if (request.method !== "POST") {
      return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
    }
    const parsed = await this.body(request)
    if (parsed[1] !== null) return fail(parsed[1])
    const scenarioId = parsed[0]["scenario_id"]
    if (typeof scenarioId !== "string" || scenarioId.trim() === "") {
      return fail(WorkbenchFailureFactory.badRequest("scenario_id must be a non-empty string"))
    }
    if (parsed[0]["confirmed"] !== true) {
      return fail(WorkbenchFailureFactory.badRequest("explicit confirmation is required"))
    }
    const capture = this.capture
    if (capture === null) return this.notLocal()
    if (path[3] === "launch-token") {
      const issued = await capture.issueToken(scenarioId)
      if (issued[1] !== null) return fail(this.failure(issued[1]))
      return ok(this.envelope(issued[0]))
    }
    if (path[3] === "sessions") {
      const token = parsed[0]["launch_token"]
      if (typeof token !== "string" || token.length < 32) {
        return fail(WorkbenchFailureFactory.badRequest("launch_token is required"))
      }
      const launched = await capture.launch(scenarioId, token)
      if (launched[1] !== null) return fail(this.failure(launched[1]))
      return ok(this.envelope(launched[0], 201))
    }
    return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
  }

  private async scenarios(): Promise<Result<Response | null, WorkbenchFailure>> {
    const capture = this.capture
    if (capture === null) return this.notLocal()
    const scenarios = await capture.listScenarios()
    if (scenarios[1] !== null) return fail(this.failure(scenarios[1]))
    return ok(this.envelope(scenarios[0]))
  }

  private async sessions(): Promise<Result<Response | null, WorkbenchFailure>> {
    const capture = this.capture
    if (capture === null) return this.notLocal()
    const sessions = await capture.listSessions()
    if (sessions[1] !== null) return fail(this.failure(sessions[1]))
    return ok(this.envelope(sessions[0]))
  }

  private async overlay(url: URL): Promise<Result<Response | null, WorkbenchFailure>> {
    const sessionId = url.searchParams.get("session") ?? undefined
    const overlay = await new RuntimeCaptureOverlayService(
      this.runtime.currentPath,
      this.runtime,
    ).list(sessionId)
    if (overlay[1] !== null) return fail(this.failure(overlay[1]))
    return ok(this.envelope(overlay[0]))
  }

  private async findings(): Promise<Result<Response | null, WorkbenchFailure>> {
    const review = new RuntimeCaptureReviewFindings(this.runtime.currentPath, this.runtime)
    const findings = await review.list()
    if (findings[1] !== null) {
      return fail(WorkbenchFailureFactory.unavailable(findings[1]))
    }
    return ok(this.envelope(findings[0]))
  }

  private async session(
    request: Request,
    path: string[],
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const sessionId = path[2]
    if (sessionId === undefined) {
      return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
    }
    if (path.length === 3 && request.method === "GET") return this.sessionDetail(sessionId)
    if (path.length !== 4 || request.method !== "POST") {
      return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
    }
    if (path[3] === "stop") return this.stop(request, sessionId)
    if (path[3] === "inputs") return this.input(request, sessionId)
    if (path[3] === "promote") return this.promote(request, sessionId)
    return fail(WorkbenchFailureFactory.notFound("unknown capture endpoint"))
  }

  private async sessionDetail(
    sessionId: string,
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const capture = this.capture
    if (capture === null) return this.notLocal()
    const detail = await capture.readSession(sessionId)
    if (detail[1] !== null) return fail(this.failure(detail[1]))
    return ok(this.envelope(detail[0]))
  }

  private async input(
    request: Request,
    sessionId: string,
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const parsed = await this.body(request)
    if (parsed[1] !== null) return fail(parsed[1])
    const adapter = parsed[0]["adapter"]
    if (
      typeof adapter !== "string" ||
      !(RUNTIME_CAPTURE_ADAPTERS as readonly unknown[]).includes(adapter)
    ) {
      return fail(WorkbenchFailureFactory.badRequest("adapter is invalid"))
    }
    const payload = this.inputPayload(adapter as RuntimeCaptureAdapterKind, parsed[0])
    if (payload[1] !== null) return fail(payload[1])
    const capture = this.capture
    if (capture === null) return this.notLocal()
    const observation = await capture.sendInput(sessionId, payload[0])
    if (observation[1] !== null) return fail(this.failure(observation[1]))
    return ok(this.envelope(observation[0], 201))
  }

  private inputPayload(
    adapter: RuntimeCaptureAdapterKind,
    body: Record<string, unknown>,
  ): Result<RuntimeCaptureInput, WorkbenchFailure> {
    switch (adapter) {
      case "http": {
        const request = body["request"]
        if (!this.isRecord(request)) {
          return fail(WorkbenchFailureFactory.badRequest("request must be an object"))
        }
        return ok({ adapter, request })
      }
      case "queue": {
        const event = body["event"]
        if (!this.isRecord(event)) {
          return fail(WorkbenchFailureFactory.badRequest("event must be an object"))
        }
        return ok({ adapter, event })
      }
      case "cli": {
        const input = body["input"]
        if (typeof input !== "string") {
          return fail(WorkbenchFailureFactory.badRequest("input must be a string"))
        }
        return ok({ adapter, input })
      }
      default: {
        const exhaustive: never = adapter
        return fail(WorkbenchFailureFactory.badRequest(String(exhaustive)))
      }
    }
  }

  private async promote(
    request: Request,
    sessionId: string,
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const body = await this.body(request)
    if (body[1] !== null) return fail(body[1])
    if (body[0]["confirmed"] !== true) {
      return fail(WorkbenchFailureFactory.badRequest("explicit confirmation is required"))
    }
    const capture = this.capture
    if (capture === null) return this.notLocal()
    const promoted = await capture.promote(sessionId)
    if (promoted[1] !== null) return fail(this.failure(promoted[1]))
    return ok(this.envelope(promoted[0]))
  }

  private async stop(
    request: Request,
    sessionId: string,
  ): Promise<Result<Response | null, WorkbenchFailure>> {
    const body = await this.body(request)
    if (body[1] !== null) return fail(body[1])
    const capture = this.capture
    if (capture === null) return this.notLocal()
    const stopped = await capture.stop(sessionId)
    if (stopped[1] !== null) return fail(this.failure(stopped[1]))
    return ok(this.envelope(stopped[0]))
  }

  private async body(request: Request): Promise<Result<Record<string, unknown>, WorkbenchFailure>> {
    const [text, textError] = await attemptAsync(() => request.text())
    if (textError !== null || text === null) {
      return fail(WorkbenchFailureFactory.badRequest(textError ?? "cannot read request body"))
    }
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return fail(WorkbenchFailureFactory.badRequest("request body is too large"))
    }
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null) return fail(WorkbenchFailureFactory.badRequest("invalid JSON body"))
    if (!this.isRecord(parsed)) {
      return fail(WorkbenchFailureFactory.badRequest("body must be an object"))
    }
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

  private notLocal(): Result<never, WorkbenchFailure> {
    return fail(
      WorkbenchFailureFactory.forbidden("runtime capture launch requires a local workbench"),
    )
  }

  private envelope(data: unknown, status = 200): Response {
    return Response.json({ data }, { status, headers: { "cache-control": "no-store" } })
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
