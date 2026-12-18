import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import { isIP } from "node:net"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import type { RuntimeHttpRequest } from "./capture-http-request"
import type { RuntimeSandboxEndpoint } from "./sandbox-types"

export interface RuntimeSandboxHttpResponse {
  status: number
  sinkPayloadSummary: string | null
}

const MAX_SINK_PAYLOAD_CHARACTERS = 65536

export class RuntimeSandboxHttpClient {
  async request(
    request: RuntimeHttpRequest,
    endpoint: RuntimeSandboxEndpoint,
    timeoutMs: number,
  ): Promise<Result<RuntimeSandboxHttpResponse, "request_failed">> {
    if (timeoutMs <= 0) return fail("request_failed")
    const transport = request.url.protocol === "https:" ? httpsRequest : httpRequest
    const servername =
      request.url.protocol === "https:" && isIP(request.target.host) === 0
        ? request.target.host
        : undefined
    const started = await attemptAsync(
      () =>
        new Promise<Result<RuntimeSandboxHttpResponse, "request_failed">>((resolve) => {
          let settled = false
          let deadline: ReturnType<typeof setTimeout> | null = null
          const finish = (outcome: Result<RuntimeSandboxHttpResponse, "request_failed">): void => {
            if (settled) return
            settled = true
            if (deadline !== null) clearTimeout(deadline)
            resolve(outcome)
          }
          const client = transport(
            {
              hostname: endpoint.host,
              port: endpoint.port,
              path: `${request.url.pathname}${request.url.search}`,
              method: request.method,
              headers: { ...request.headers, host: request.target.hostHeader },
              timeout: timeoutMs,
              ...(servername === undefined ? {} : { servername }),
            },
            (response) => {
              const status = response.statusCode ?? 0
              const decoder = new TextDecoder()
              let payloadText = ""
              let payloadOverflow = false
              response.on("data", (chunk: Buffer) => {
                if (payloadOverflow) return
                const text = decoder.decode(chunk, { stream: true })
                if (payloadText.length + text.length > MAX_SINK_PAYLOAD_CHARACTERS) {
                  payloadOverflow = true
                  payloadText = ""
                  return
                }
                payloadText = `${payloadText}${text}`
              })
              response.on("end", () => {
                const trailing = decoder.decode()
                if (
                  !payloadOverflow &&
                  payloadText.length + trailing.length <= MAX_SINK_PAYLOAD_CHARACTERS
                ) {
                  payloadText = `${payloadText}${trailing}`
                } else if (trailing !== "") {
                  payloadOverflow = true
                  payloadText = ""
                }
                const sinkPayloadSummary =
                  payloadOverflow || payloadText === ""
                    ? null
                    : RuntimeCaptureRedactor.sinkPayload(payloadText)
                finish(ok({ status, sinkPayloadSummary }))
              })
              response.on("error", () => finish(fail("request_failed")))
            },
          )
          deadline = setTimeout(() => {
            client.destroy()
            finish(fail("request_failed"))
          }, timeoutMs)
          client.once("error", () => finish(fail("request_failed")))
          client.once("timeout", () => {
            client.destroy()
            finish(fail("request_failed"))
          })
          client.end(request.body ?? undefined)
        }),
    )
    if (started[1] !== null) return fail("request_failed")
    return started[0]
  }
}
