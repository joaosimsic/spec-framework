import { attempt, fail, ok, type Result } from "../core/result"

interface PendingCall {
  resolve(value: unknown): void
  reject(message: string): void
  timer: ReturnType<typeof setTimeout>
}

export class CdpConnection {
  private readonly pending = new Map<number, PendingCall>()
  private nextId = 1

  private constructor(private readonly socket: WebSocket) {}

  static async connect(url: string, timeoutMs = 15000): Promise<Result<CdpConnection, string>> {
    const [socket, socketError] = attempt(() => new WebSocket(url))
    if (socketError !== null || socket === null)
      return fail(socketError ?? "cannot open CDP socket")
    const opened = await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(false), timeoutMs)
      socket.addEventListener(
        "open",
        () => {
          clearTimeout(timer)
          resolve(true)
        },
        { once: true },
      )
      socket.addEventListener(
        "error",
        () => {
          clearTimeout(timer)
          resolve(false)
        },
        { once: true },
      )
    })
    if (!opened) {
      socket.close()
      return fail("CDP socket did not open")
    }
    const connection = new CdpConnection(socket)
    socket.addEventListener("message", (event) => connection.receive(String(event.data)))

    return ok(connection)
  }

  async send(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
    timeoutMs = 15000,
  ): Promise<Result<unknown, string>> {
    const id = this.nextId++
    const payload = {
      id,
      method,
      params,
      ...(sessionId === undefined ? {} : { sessionId }),
    }
    const response = new Promise<Result<unknown, string>>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        resolve(fail(`CDP ${method} timed out`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => resolve(ok(value)),
        reject: (message) => resolve(fail(message)),
        timer,
      })
    })
    const [sent, sendError] = attempt(() => {
      this.socket.send(JSON.stringify(payload))
      return true
    })
    if (sendError !== null || sent !== true) return fail(sendError ?? "CDP send failed")

    return response
  }

  close(): void {
    this.socket.close()
    for (const call of this.pending.values()) {
      clearTimeout(call.timer)
      call.reject("CDP connection closed")
    }
    this.pending.clear()
  }

  private receive(data: string): void {
    const [parsed, parseError] = attempt(() => JSON.parse(data) as unknown)
    if (parseError !== null) return
    if (typeof parsed !== "object" || parsed === null) return
    const record = parsed as Record<string, unknown>
    const id = record["id"]
    if (typeof id !== "number") return
    const call = this.pending.get(id)
    if (call === undefined) return
    this.pending.delete(id)
    clearTimeout(call.timer)
    const error = record["error"]
    if (typeof error === "object" && error !== null) {
      const message = (error as Record<string, unknown>)["message"]
      call.reject(typeof message === "string" ? message : "CDP command failed")
      return
    }
    call.resolve(record["result"])
  }
}
