import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureHeaders } from "./capture-headers"
import { RuntimeCaptureHash } from "./capture-hash"
import { RuntimeCaptureRedactor } from "./capture-redactor"

const ALLOWED_KEYS = ["topic", "headers", "body"]
const MAX_TOPIC_CHARACTERS = 256
const MAX_BODY_BYTES = 65536

export class RuntimeQueueEvent {
  private constructor(
    readonly topic: string,
    readonly headers: Record<string, string>,
    readonly body: string | null,
  ) {}

  static parse(value: unknown): Result<RuntimeQueueEvent, string> {
    if (!this.isRecord(value)) return fail("Queue event must be an object")
    if (!Object.keys(value).every((key) => ALLOWED_KEYS.includes(key))) {
      return fail("Queue event contains an unknown field")
    }
    const topic = this.parseTopic(value["topic"])
    if (topic[1] !== null) return fail(topic[1])
    const headers = RuntimeCaptureHeaders.parse(value["headers"], "Queue event")
    if (headers[1] !== null) return fail(headers[1])
    const body = this.parseBody(value["body"])
    if (body[1] !== null) return fail(body[1])
    return ok(new RuntimeQueueEvent(topic[0], headers[0], body[0]))
  }

  canonicalInput(): string {
    return RuntimeCaptureHash.canonicalJson({
      version: 1,
      kind: "queue.event",
      topic: this.topic,
      headers: this.headers,
      body: this.body,
    })
  }

  wireLine(): string {
    return `${this.canonicalInput()}\n`
  }

  summary(): string {
    return `Event ${RuntimeCaptureRedactor.summary(this.topic)}`
  }

  redactionMarkers(): string[] {
    const markers: string[] = []
    if (Object.keys(this.headers).length > 0) markers.push("queue-event-headers")
    if (this.body !== null) markers.push("queue-event-body")
    return markers
  }

  private static parseTopic(value: unknown): Result<string, string> {
    if (typeof value !== "string") return fail("Queue event topic must be a string")
    const topic = value.trim()
    if (topic === "") return fail("Queue event topic must be non-empty")
    if (topic.length > MAX_TOPIC_CHARACTERS) {
      return fail(`Queue event topic exceeds ${MAX_TOPIC_CHARACTERS} characters`)
    }
    if (this.containsControl(topic)) {
      return fail("Queue event topic contains control characters")
    }
    return ok(topic)
  }

  private static containsControl(value: string): boolean {
    for (const character of value) {
      const code = character.codePointAt(0) ?? 0
      if (code < 32 || code === 127) return true
    }
    return false
  }

  private static parseBody(value: unknown): Result<string | null, string> {
    if (value === undefined) return ok(null)
    if (typeof value !== "string") return fail("Queue event body must be a string")
    if (new TextEncoder().encode(value).length > MAX_BODY_BYTES) {
      return fail(`Queue event body exceeds ${MAX_BODY_BYTES} bytes`)
    }
    return ok(value)
  }

  private static isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
