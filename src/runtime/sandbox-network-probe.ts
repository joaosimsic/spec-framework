import { request as httpRequest } from "node:http"
import { request as httpsRequest } from "node:https"
import { createConnection, isIP } from "node:net"
import { attemptAsync } from "../core/result"
import type { RuntimeNetworkTarget } from "./sandbox-network-target"
import type { RuntimeSandboxEndpoint } from "./sandbox-types"

export class RuntimeSandboxNetworkProbe {
  async tcp(endpoint: RuntimeSandboxEndpoint, timeoutMs: number): Promise<boolean> {
    if (timeoutMs <= 0) return false
    const connected = await attemptAsync(
      () =>
        new Promise<boolean>((resolve) => {
          let settled = false
          const socket = createConnection({ host: endpoint.host, port: endpoint.port })
          const finish = (ready: boolean): void => {
            if (settled) return
            settled = true
            socket.destroy()
            resolve(ready)
          }
          socket.setTimeout(timeoutMs)
          socket.once("connect", () => finish(true))
          socket.once("timeout", () => finish(false))
          socket.once("error", () => finish(false))
        }),
    )
    return connected[1] === null && connected[0] === true
  }

  async http(
    url: URL,
    original: RuntimeNetworkTarget,
    endpoint: RuntimeSandboxEndpoint,
    timeoutMs: number,
  ): Promise<boolean> {
    if (timeoutMs <= 0) return false
    const transport = url.protocol === "https:" ? httpsRequest : httpRequest
    const servername =
      url.protocol === "https:" && isIP(original.host) === 0 ? original.host : undefined
    const completed = await attemptAsync(
      () =>
        new Promise<boolean>((resolve) => {
          let settled = false
          const finish = (ready: boolean): void => {
            if (settled) return
            settled = true
            resolve(ready)
          }
          const client = transport(
            {
              hostname: endpoint.host,
              port: endpoint.port,
              path: `${url.pathname}${url.search}`,
              method: "GET",
              headers: { host: original.hostHeader },
              timeout: timeoutMs,
              ...(servername === undefined ? {} : { servername }),
            },
            (response) => {
              const status = response.statusCode ?? 0
              response.resume()
              finish(status >= 200 && status < 400)
            },
          )
          client.once("error", () => finish(false))
          client.once("timeout", () => {
            client.destroy()
            finish(false)
          })
          client.end()
        }),
    )
    return completed[1] === null && completed[0] === true
  }
}
