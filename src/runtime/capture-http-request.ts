import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureHeaders } from "./capture-headers"
import { RuntimeCaptureHash } from "./capture-hash"
import { RuntimeNetworkTarget } from "./sandbox-network-target"

export const RUNTIME_HTTP_METHODS = [
  "DELETE",
  "GET",
  "HEAD",
  "OPTIONS",
  "PATCH",
  "POST",
  "PUT",
] as const
export type RuntimeHttpMethod = (typeof RUNTIME_HTTP_METHODS)[number]

const ALLOWED_KEYS = ["method", "url", "headers", "body"]
const MAX_BODY_BYTES = 65536
const BODYLESS_METHODS: RuntimeHttpMethod[] = ["GET", "HEAD"]

export class RuntimeHttpRequest {
  private constructor(
    readonly method: RuntimeHttpMethod,
    readonly url: URL,
    readonly target: RuntimeNetworkTarget,
    readonly headers: Record<string, string>,
    readonly body: string | null,
  ) {}

  static parse(value: unknown): Result<RuntimeHttpRequest, string> {
    if (!this.isRecord(value)) return fail("HTTP request must be an object")
    if (!Object.keys(value).every((key) => ALLOWED_KEYS.includes(key))) {
      return fail("HTTP request contains an unknown field")
    }
    const method = this.parseMethod(value["method"])
    if (method[1] !== null) return fail(method[1])
    const url = this.parseUrl(value["url"])
    if (url[1] !== null) return fail(url[1])
    const headers = RuntimeCaptureHeaders.parse(value["headers"])
    if (headers[1] !== null) return fail(headers[1])
    const body = this.parseBody(value["body"], method[0])
    if (body[1] !== null) return fail(body[1])
    return ok(new RuntimeHttpRequest(method[0], url[0].url, url[0].target, headers[0], body[0]))
  }

  canonicalInput(): string {
    return RuntimeCaptureHash.canonicalJson({
      method: this.method,
      url: this.url.toString(),
      headers: this.headers,
      body: this.body,
    })
  }

  summary(): string {
    return `${this.method} ${this.url.pathname === "" ? "/" : this.url.pathname}`
  }

  redactionMarkers(): string[] {
    const markers = ["http-response-body"]
    if (Object.keys(this.headers).length > 0) markers.push("http-request-headers")
    if (this.body !== null) markers.push("http-request-body")
    if (this.url.search !== "") markers.push("http-request-query")
    return markers
  }

  private static parseMethod(value: unknown): Result<RuntimeHttpMethod, string> {
    if (typeof value !== "string") return fail("HTTP request method must be a string")
    const normalized = value.toUpperCase()
    if (!(RUNTIME_HTTP_METHODS as readonly string[]).includes(normalized)) {
      return fail("HTTP request method is not allowed")
    }
    return ok(normalized as RuntimeHttpMethod)
  }

  private static parseUrl(
    value: unknown,
  ): Result<{ url: URL; target: RuntimeNetworkTarget }, string> {
    if (typeof value !== "string") return fail("HTTP request URL must be a string")
    const parsed = RuntimeNetworkTarget.parseHttpUrl(value)
    if (parsed[1] !== null) return fail(parsed[1])
    return ok(parsed[0])
  }

  private static parseBody(
    value: unknown,
    method: RuntimeHttpMethod,
  ): Result<string | null, string> {
    if (value === undefined) return ok(null)
    if (typeof value !== "string") return fail("HTTP request body must be a string")
    if (BODYLESS_METHODS.includes(method)) {
      return fail(`HTTP request method ${method} does not accept a body`)
    }
    if (new TextEncoder().encode(value).length > MAX_BODY_BYTES) {
      return fail(`HTTP request body exceeds ${MAX_BODY_BYTES} bytes`)
    }
    return ok(value)
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
