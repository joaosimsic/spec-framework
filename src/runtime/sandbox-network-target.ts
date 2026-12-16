import { isIP } from "node:net"
import { attempt, fail, ok, type Result } from "../core/result"

export interface RuntimeNetworkEndpoint {
  host: string
  port: number
}

const HOSTNAME =
  /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/
const PORT = /^[0-9]+$/

export class RuntimeNetworkTarget {
  private constructor(
    readonly host: string,
    readonly port: number,
  ) {}

  static parseEndpoint(value: string): Result<RuntimeNetworkTarget, string> {
    const trimmed = value.trim()
    if (trimmed === "" || trimmed !== value) return fail("network endpoint must be non-empty")
    const parsed = this.splitHostPort(trimmed)
    if (parsed[1] !== null) return fail(parsed[1])
    const host = this.normalizeHost(parsed[0].host)
    if (host === null) return fail("network endpoint host is invalid")
    if (!PORT.test(parsed[0].port)) return fail("network endpoint port is invalid")
    const port = Number(parsed[0].port)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return fail("network endpoint port is invalid")
    }
    return ok(new RuntimeNetworkTarget(host, port))
  }

  static parseHttpUrl(value: string): Result<{ target: RuntimeNetworkTarget; url: URL }, string> {
    if (value.trim() !== value || !/^https?:\/\/[^/]/i.test(value)) {
      return fail("HTTP readiness target must be an http or https URL")
    }
    const parsed = attempt(() => new URL(value))
    if (parsed[1] !== null || parsed[0] === null) {
      return fail("HTTP readiness target must be a valid URL")
    }
    const url = parsed[0]
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return fail("HTTP readiness target must use http or https")
    }
    if (url.username !== "" || url.password !== "") {
      return fail("HTTP readiness target must not contain credentials")
    }
    const rawHostname = url.hostname
    const host = this.normalizeHost(
      rawHostname.startsWith("[") && rawHostname.endsWith("]")
        ? rawHostname.slice(1, -1)
        : rawHostname,
    )
    if (host === null) return fail("HTTP readiness target host is invalid")
    const defaultPort = url.protocol === "https:" ? 443 : 80
    const port = url.port === "" ? defaultPort : Number(url.port)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return fail("HTTP readiness target port is invalid")
    }
    return ok({ target: new RuntimeNetworkTarget(host, port), url })
  }

  static isLoopback(host: string): boolean {
    const normalized = host.toLowerCase()
    return (
      normalized === "localhost" ||
      normalized === "::1" ||
      normalized === "0:0:0:0:0:0:0:1" ||
      (isIP(normalized) === 4 && normalized.startsWith("127."))
    )
  }

  get loopback(): boolean {
    return RuntimeNetworkTarget.isLoopback(this.host)
  }

  get hostHeader(): string {
    return `${this.formatHost()}:${this.port}`
  }

  get key(): string {
    return `${this.host}:${this.port}`
  }

  matches(other: RuntimeNetworkTarget): boolean {
    return this.host === other.host && this.port === other.port
  }

  formatHost(): string {
    return isIP(this.host) === 6 ? `[${this.host}]` : this.host
  }

  private static splitHostPort(value: string): Result<{ host: string; port: string }, string> {
    if (value.startsWith("[")) {
      const end = value.indexOf("]")
      if (end <= 1 || value[end + 1] !== ":") {
        return fail("network endpoint must be host:port")
      }
      const host = value.slice(1, end)
      const port = value.slice(end + 2)
      if (isIP(host) !== 6 || port === "") return fail("network endpoint host is invalid")
      return ok({ host, port })
    }
    const separators = value.split(":")
    if (separators.length !== 2) return fail("network endpoint must be host:port")
    const [host, port] = separators
    if (host === undefined || host === "" || port === undefined || port === "") {
      return fail("network endpoint must be host:port")
    }
    return ok({ host, port })
  }

  private static normalizeHost(value: string): string | null {
    const normalized = value.toLowerCase()
    if (normalized === "" || normalized.endsWith(".")) return null
    if (isIP(normalized) !== 0) return normalized
    if (!HOSTNAME.test(normalized)) return null
    return normalized
  }
}
