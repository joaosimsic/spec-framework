import { describe, expect, test } from "bun:test"
import { fail, ok, type Result } from "../src/core/result"
import {
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureQueueAdapter,
  RuntimeQueueEvent,
  type RuntimeSandboxExecution,
  type RuntimeSandboxExit,
  type RuntimeSandboxFailure,
  type RuntimeSandboxOutput,
  type RuntimeSandboxOutputSlice,
  type RuntimeSandboxTextWait,
} from "../src/runtime"

class QueueTestOutput implements RuntimeSandboxOutput {
  stdoutCharacters = 0
  stderrCharacters = 0
  truncated = false
  private cursor = 0

  mark(): number {
    return this.cursor
  }

  since(): RuntimeSandboxOutputSlice {
    return {
      cursor: this.cursor,
      stdoutCharacters: this.stdoutCharacters,
      stderrCharacters: this.stderrCharacters,
      truncated: this.truncated,
      sinkPayloadSummary: null,
    }
  }

  waitForText(): Promise<RuntimeSandboxTextWait> {
    return Promise.resolve("matched")
  }

  waitForOutput(): Promise<RuntimeSandboxOutputSlice> {
    return Promise.resolve(this.since())
  }

  push(stdoutCharacters: number, stderrCharacters = 0): void {
    this.stdoutCharacters += stdoutCharacters
    this.stderrCharacters += stderrCharacters
    this.cursor += stdoutCharacters + stderrCharacters
  }
}

class QueueTestExecution implements RuntimeSandboxExecution {
  readonly scenarioId = "SCN-queue-test"
  readonly backend = "test-sandbox"
  readonly pid = 77
  readonly output = new QueueTestOutput()
  readonly written: string[] = []
  writeFailure: RuntimeSandboxFailure | null = null
  outputDuringWrite = 0

  async writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>> {
    if (this.writeFailure !== null) return fail(this.writeFailure)
    this.written.push(value)
    if (this.outputDuringWrite > 0) this.output.push(this.outputDuringWrite)
    return ok(true)
  }

  closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return { host, port }
  }

  stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  wait(): Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>> {
    return Promise.resolve(ok({ exitCode: 0 }))
  }
}

const validator = new RuntimeCaptureArtifactValidator()

describe("runtime capture queue event", () => {
  test("parses events, canonicalizes fields, and marks redactions", () => {
    const parsed = RuntimeQueueEvent.parse({
      topic: " orders.created ",
      headers: { "X-Trace": "ok" },
      body: "payload",
    })
    expect(parsed[1]).toBeNull()
    if (parsed[0] === null) return
    expect(parsed[0].topic).toBe("orders.created")
    expect(parsed[0].headers).toEqual({ "x-trace": "ok" })
    expect(parsed[0].summary()).toBe("Event orders.created")
    expect(parsed[0].redactionMarkers()).toEqual(["queue-event-headers", "queue-event-body"])
    expect(parsed[0].wireLine()).toBe(`${parsed[0].canonicalInput()}\n`)
    expect(JSON.parse(parsed[0].canonicalInput())).toEqual({
      version: 1,
      kind: "queue.event",
      topic: "orders.created",
      headers: { "x-trace": "ok" },
      body: "payload",
    })

    const minimal = RuntimeQueueEvent.parse({ topic: "orders.created" })
    expect(minimal[1]).toBeNull()
    if (minimal[0] === null) return
    expect(minimal[0].redactionMarkers()).toEqual([])
    expect(JSON.parse(minimal[0].canonicalInput())).toEqual({
      version: 1,
      kind: "queue.event",
      topic: "orders.created",
      headers: {},
      body: null,
    })
  })

  test("rejects invalid events before writing", () => {
    const invalid = [
      null,
      [],
      {},
      { topic: "" },
      { topic: "   " },
      { topic: "x".repeat(257) },
      { topic: "order\ncreated" },
      { topic: 42 },
      { topic: "orders", extra: true },
      { topic: "orders", headers: [] },
      { topic: "orders", headers: { Host: "evil.test" } },
      { topic: "orders", headers: { "x-test": "bad\nvalue" } },
      { topic: "orders", headers: { "x-test": 1 } },
      { topic: "orders", body: 1 },
      { topic: "orders", body: "x".repeat(65537) },
    ]
    for (const value of invalid) {
      expect(RuntimeQueueEvent.parse(value)[1]).not.toBeNull()
    }
    expect(RuntimeQueueEvent.parse({ topic: "orders" })[1]).toBeNull()
    expect(
      RuntimeQueueEvent.parse({ topic: "orders", headers: { "X-A": "1" } })[0]?.headers,
    ).toEqual({ "x-a": "1" })
  })
})

describe("runtime capture queue adapter", () => {
  test("writes one JSON envelope line and records a redacted unlinked observation", async () => {
    const execution = new QueueTestExecution()
    const raw = {
      topic: "orders.created",
      headers: { Authorization: "Bearer header-secret" },
      body: "body-secret",
    }
    const adapter = new RuntimeCaptureQueueAdapter({ now: () => 12, outputWaitMs: 0 })
    const sent = await adapter.send({
      scenarioId: "SCN-queue-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      event: raw,
      execution,
    })
    expect(sent[1]).toBeNull()
    if (sent[0] === null) return
    expect(execution.written).toHaveLength(1)
    const line = execution.written[0] ?? ""
    expect(line.endsWith("\n")).toBe(true)
    expect(line.trim().split("\n")).toHaveLength(1)
    expect(JSON.parse(line)).toEqual({
      version: 1,
      kind: "queue.event",
      topic: "orders.created",
      headers: { authorization: "Bearer header-secret" },
      body: "body-secret",
    })
    const canonical = RuntimeQueueEvent.parse(raw)[0]?.canonicalInput() ?? ""
    expect(validator.observation(sent[0])[1]).toBeNull()
    expect(sent[0].id).toBe(
      RuntimeCaptureIdentity.observation(
        "SCN-queue-test",
        "CAP-0123456789abcdef",
        1,
        RuntimeCaptureHash.sha256(canonical),
      ),
    )
    expect(sent[0].input).toEqual({
      adapter: "queue",
      summary: "Event orders.created",
      hash: RuntimeCaptureHash.sha256(canonical),
    })
    expect(sent[0].basis).toBe("observed")
    expect(sent[0].steps).toHaveLength(1)
    expect(sent[0].steps[0]).toMatchObject({
      kind: "call",
      ref: null,
      linked: false,
      summary: "Queue event delivered to sandbox worker input",
      unknown_reason: "sandbox queue event delivery is not linked to a static callable",
    })
    expect(sent[0].result).toEqual({
      status: "unknown",
      summary: "Queue event delivered; worker outcome is not observable",
    })
    expect(sent[0].unknowns).toEqual([
      "sandbox queue event delivery is not linked to a static callable",
      "sandbox queue worker handling is not observable",
    ])
    expect(sent[0].redactions).toEqual(["queue-event-headers", "queue-event-body"])
    const serialized = JSON.stringify(sent[0])
    expect(serialized).not.toContain("header-secret")
    expect(serialized).not.toContain("body-secret")
    expect(serialized).not.toContain("authorization")
  })

  test("records observed output only as unattributed counts and flags truncation", async () => {
    const execution = new QueueTestExecution()
    execution.outputDuringWrite = 9
    execution.output.truncated = true
    const sent = await new RuntimeCaptureQueueAdapter({ outputWaitMs: 0 }).send({
      scenarioId: "SCN-queue-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      event: { topic: "orders.created" },
      execution,
    })
    expect(sent[1]).toBeNull()
    if (sent[0] === null) return
    expect(sent[0].steps).toHaveLength(2)
    expect(sent[0].steps[1]).toMatchObject({
      kind: "unknown",
      ref: null,
      linked: false,
      summary:
        "Observed sandbox output after queue event delivery: 9 stdout characters, 0 stderr characters",
      unknown_reason: "sandbox queue event output is not linked to static callables",
    })
    expect(sent[0].unknowns).toContain(
      "sandbox queue event output is not attributed to a specific callable",
    )
    expect(sent[0].unknowns).toContain("sandbox output buffer was truncated after this input")
    expect(sent[0].redactions).toContain("sandbox-output")
  })

  test("rejects invalid events and propagates sandbox write failures", async () => {
    const execution = new QueueTestExecution()
    const adapter = new RuntimeCaptureQueueAdapter({ outputWaitMs: 0 })
    const invalid = await adapter.send({
      scenarioId: "SCN-queue-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      event: { topic: "" },
      execution,
    })
    expect(invalid[1]?.code).toBe("invalid")
    expect(execution.written).toHaveLength(0)

    execution.writeFailure = { code: "launch", message: "stdin closed" }
    const failed = await adapter.send({
      scenarioId: "SCN-queue-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      event: { topic: "orders.created" },
      execution,
    })
    expect(failed[1]?.message).toBe("stdin closed")
  })
})
