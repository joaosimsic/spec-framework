import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import { isIP } from "node:net"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { RuntimeHttpRequest } from "./capture-http-request"
import type { RuntimeSandboxEndpoint } from "./sandbox-types"

export interface RuntimeSandboxHttpResponse {
  status: number
}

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
          const finish = (outcome: Result<RuntimeSandboxHttpResponse, "request_failed">): void => {
            if (settled) return
            settled = true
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
              response.destroy()
              finish(ok({ status }))
            },
          )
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
