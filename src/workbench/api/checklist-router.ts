import { attempt, attemptAsync, fail, ok, type Result } from "../../core/result"
import {
  ChecklistRunInspector,
  ChecklistRunStore,
  type ChecklistHostService,
  type ChecklistRunDetailView,
} from "../../checklist"
import type { WorkbenchFailure } from "../failure"
import { WorkbenchFailureFactory } from "../failure"

const STREAM_INTERVAL_MS = 700

export class ChecklistApiRouter {
  private readonly inspector: ChecklistRunInspector
  private readonly store: ChecklistRunStore

  constructor(
    private readonly baseDirectory: string,
    private readonly hosts: ChecklistHostService,
  ) {
    this.inspector = new ChecklistRunInspector(baseDirectory)
    this.store = new ChecklistRunStore(baseDirectory)
  }

  async handle(
    request: Request,
    url: URL,
    segments: string[],
  ): Promise<Result<Response, WorkbenchFailure>> {
    const path = segments.slice(3)
    const method = request.method
    if (path[0] !== "runs")
      return fail(WorkbenchFailureFactory.notFound("unknown checklist endpoint"))
    if (path.length === 1 && method === "GET") return this.runs()
    if (path.length === 1 && method === "POST") return this.start()
    const runId = path[1] ?? ""
    if (path.length === 2 && method === "GET") return this.detail(runId)
    if (path.length === 3 && path[2] === "attach" && method === "POST") return this.attach(runId)
    if (path.length === 3 && path[2] === "cancel" && method === "POST") return this.cancel(runId)
    if (path.length === 3 && path[2] === "unblock" && method === "POST") {
      return this.unblock(request, runId)
    }
    if (path.length === 3 && path[2] === "events" && method === "GET") {
      return ok(this.stream(runId, request))
    }
    if (path.length === 4 && path[2] === "logs" && method === "GET") {
      return this.log(runId, path[3] ?? "")
    }
    return fail(WorkbenchFailureFactory.notFound("unknown checklist endpoint"))
  }

  private async runs(): Promise<Result<Response, WorkbenchFailure>> {
    const summaries = await this.inspector.summaries()
    if (summaries[1] !== null || summaries[0] === null) {
      return fail(WorkbenchFailureFactory.internal(summaries[1] ?? "checklist runs unavailable"))
    }
    return ok(this.envelope(summaries[0]))
  }

  private async start(): Promise<Result<Response, WorkbenchFailure>> {
    const started = await this.hosts.startNew()
    if (started[1] !== null || started[0] === null) {
      return fail(WorkbenchFailureFactory.conflict(started[1] ?? "checklist run failed to start"))
    }
    const detail = await this.inspector.detail(started[0].runId)
    if (detail[1] !== null || detail[0] === null) {
      return fail(WorkbenchFailureFactory.internal(detail[1] ?? "checklist detail unavailable"))
    }
    return ok(this.envelope(detail[0], 201))
  }

  private async detail(runId: string): Promise<Result<Response, WorkbenchFailure>> {
    const detail = await this.inspector.detail(runId)
    if (detail[1] !== null || detail[0] === null) {
      return fail(WorkbenchFailureFactory.notFound(detail[1] ?? "checklist run not found"))
    }
    return ok(this.envelope(detail[0]))
  }

  private async attach(runId: string): Promise<Result<Response, WorkbenchFailure>> {
    const attached = await this.hosts.attach(runId)
    if (attached[1] !== null || attached[0] === null) {
      return fail(WorkbenchFailureFactory.conflict(attached[1] ?? "checklist run could not attach"))
    }
    const detail = await this.inspector.detail(runId)
    if (detail[1] !== null || detail[0] === null) {
      return fail(WorkbenchFailureFactory.internal(detail[1] ?? "checklist detail unavailable"))
    }
    return ok(this.envelope(detail[0]))
  }

  private async cancel(runId: string): Promise<Result<Response, WorkbenchFailure>> {
    const read = await this.store.read(runId)
    if (read[1] !== null || read[0] === null) {
      return fail(WorkbenchFailureFactory.notFound(read[1] ?? "checklist run not found"))
    }
    await this.hosts.cancel(runId)
    const detail = await this.inspector.detail(runId)
    if (detail[1] !== null || detail[0] === null) {
      return fail(WorkbenchFailureFactory.internal(detail[1] ?? "checklist detail unavailable"))
    }
    return ok(this.envelope(detail[0]))
  }

  private async unblock(
    request: Request,
    runId: string,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [body, bodyError] = await attemptAsync(() => request.json() as Promise<unknown>)
    if (bodyError !== null)
      return fail(WorkbenchFailureFactory.badRequest("body is not valid JSON"))
    const record =
      typeof body === "object" && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {}
    const item = typeof record["item"] === "string" ? record["item"] : undefined
    const unblocked = await this.store.unblock(runId, item)
    if (unblocked[1] !== null) return fail(WorkbenchFailureFactory.notFound(unblocked[1]))
    const detail = await this.inspector.detail(runId)
    if (detail[1] !== null || detail[0] === null) {
      return fail(WorkbenchFailureFactory.internal(detail[1] ?? "checklist detail unavailable"))
    }
    return ok(this.envelope(detail[0]))
  }

  private async log(runId: string, name: string): Promise<Result<Response, WorkbenchFailure>> {
    const tail = await this.store.logTail(runId, name, 20000)
    if (tail[1] !== null || tail[0] === null) {
      return fail(WorkbenchFailureFactory.notFound(tail[1] ?? "checklist log not found"))
    }
    return ok(this.envelope({ name, text: tail[0] }))
  }

  private stream(runId: string, request: Request): Response {
    const encoder = new TextEncoder()
    let timer: ReturnType<typeof setInterval> | null = null
    let closed = false
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const send = async (): Promise<void> => {
          if (closed) return
          const detail = await this.inspector.detail(runId)
          if (detail[1] !== null || detail[0] === null) return
          const encoded = encoder.encode(`data: ${JSON.stringify(detail[0])}\n\n`)
          attempt(() => {
            controller.enqueue(encoded)
            return true
          })
        }
        void send()
        timer = setInterval(() => {
          void send()
        }, STREAM_INTERVAL_MS)
        request.signal.addEventListener("abort", () => {
          closed = true
          if (timer !== null) clearInterval(timer)
          attempt(() => {
            controller.close()
            return true
          })
        })
      },
      cancel: () => {
        closed = true
        if (timer !== null) clearInterval(timer)
      },
    })
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache, no-store",
        connection: "keep-alive",
      },
    })
  }

  private envelope(data: ChecklistRunDetailView | unknown, status = 200): Response {
    return Response.json({ data }, { status, headers: { "cache-control": "no-store" } })
  }
}
