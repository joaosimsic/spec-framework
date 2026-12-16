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

export class RuntimeCaptureHeaders {
  static parse(value: unknown, subject = "HTTP request"): Result<Record<string, string>, string> {
    if (value === undefined) return ok({})
    if (!this.isRecord(value)) return fail(`${subject} headers must be an object`)
    const entries = Object.entries(value)
    if (entries.length > MAX_HEADER_COUNT) {
      return fail(`${subject} has more than ${MAX_HEADER_COUNT} headers`)
    }
    const parsed = new Map<string, string>()
    for (const [rawName, rawValue] of entries) {
      if (typeof rawValue !== "string") {
        return fail(`${subject} header value must be a string`)
      }
      const error = this.headerError(subject, rawName, rawValue, parsed)
      if (error !== null) return fail(error)
      parsed.set(rawName.toLowerCase(), rawValue)
    }
    const headers = Object.fromEntries(
      [...parsed.entries()].sort(([left], [right]) => left.localeCompare(right)),
    )
    return ok(headers)
  }

  private static headerError(
    subject: string,
    rawName: string,
    rawValue: string,
    parsed: Map<string, string>,
  ): string | null {
    if (!HEADER_NAME.test(rawName)) return `${subject} header name is invalid`
    const name = rawName.toLowerCase()
    if (RESTRICTED_HEADERS.includes(name)) return `${subject} header is restricted: ${name}`
    if (parsed.has(name)) return `${subject} header is duplicated: ${name}`
    if (/[\r\n\0]/.test(rawValue)) return `${subject} header value contains invalid characters`
    if (rawValue.length > MAX_HEADER_CHARACTERS) {
      return `${subject} header exceeds ${MAX_HEADER_CHARACTERS} characters`
    }
    return null
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
