import { fail, ok, type Result } from "../core/result"

const RESTRICTED_HEADERS = [
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
const MAX_HEADER_COUNT = 32
const MAX_HEADER_CHARACTERS = 4096

export class RuntimeHttpHeaders {
  static parse(value: unknown): Result<Record<string, string>, string> {
    if (value === undefined) return ok({})
    if (!this.isRecord(value)) return fail("HTTP request headers must be an object")
    const entries = Object.entries(value)
    if (entries.length > MAX_HEADER_COUNT) {
      return fail(`HTTP request has more than ${MAX_HEADER_COUNT} headers`)
    }
    const parsed = new Map<string, string>()
    for (const [rawName, rawValue] of entries) {
      if (typeof rawValue !== "string") {
        return fail("HTTP request header value must be a string")
      }
      const error = this.headerError(rawName, rawValue, parsed)
      if (error !== null) return fail(error)
      parsed.set(rawName.toLowerCase(), rawValue)
    }
    const headers = Object.fromEntries(
      [...parsed.entries()].sort(([left], [right]) => left.localeCompare(right)),
    )
    return ok(headers)
  }

  private static headerError(
    rawName: string,
    rawValue: string,
    parsed: Map<string, string>,
  ): string | null {
    if (!HEADER_NAME.test(rawName)) return "HTTP request header name is invalid"
    const name = rawName.toLowerCase()
    if (RESTRICTED_HEADERS.includes(name)) return `HTTP request header is restricted: ${name}`
    if (parsed.has(name)) return `HTTP request header is duplicated: ${name}`
    if (/[\r\n\0]/.test(rawValue)) return "HTTP request header value contains invalid characters"
    if (rawValue.length > MAX_HEADER_CHARACTERS) {
      return `HTTP request header exceeds ${MAX_HEADER_CHARACTERS} characters`
    }
    return null
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
