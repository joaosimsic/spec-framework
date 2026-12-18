import { describe, expect, test } from "bun:test"
import { fail, ok, type Result } from "../src/core/result"
import {
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureCliAdapter,
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  type RuntimeSandboxExecution,
  type RuntimeSandboxExit,
  type RuntimeSandboxFailure,
  type RuntimeSandboxOutput,
  type RuntimeSandboxOutputSlice,
  type RuntimeSandboxTextWait,
} from "../src/runtime"

class TestOutput implements RuntimeSandboxOutput {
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

class TestExecution implements RuntimeSandboxExecution {
  readonly scenarioId = "SCN-cli-test"
  readonly backend = "test-sandbox"
  readonly pid = 99
  readonly output = new TestOutput()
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

describe("runtime capture CLI adapter", () => {
  test("sends a newline-terminated input and records an explicit unlinked observation", async () => {
    const execution = new TestExecution()
    const adapter = new RuntimeCaptureCliAdapter({ now: () => 10, outputWaitMs: 0 })
    const sent = await adapter.send({
      scenarioId: "SCN-cli-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      input: "echo hello",
      execution,
    })
    expect(sent[1]).toBeNull()
    if (sent[0] === null) return
    expect(execution.written).toEqual(["echo hello\n"])
    expect(validator.observation(sent[0])[1]).toBeNull()
    expect(sent[0].id).toBe(
      RuntimeCaptureIdentity.observation(
        "SCN-cli-test",
        "CAP-0123456789abcdef",
        1,
        RuntimeCaptureHash.sha256("echo hello"),
      ),
    )
    expect(sent[0].input).toEqual({
      adapter: "cli",
      summary: "CLI input",
      hash: RuntimeCaptureHash.sha256("echo hello"),
    })
    expect(sent[0].basis).toBe("observed")
    expect(sent[0].steps).toHaveLength(1)
    expect(sent[0].steps[0]).toMatchObject({
      kind: "call",
      ref: null,
      linked: false,
      unknown_reason: "sandbox CLI stdin is not linked to a static callable",
    })
    expect(sent[0].result.status).toBe("unknown")
    expect(sent[0].unknowns).toContain("sandbox CLI execution is not linked to static callables")
    expect(sent[0].redactions).toEqual(["cli-input"])
  })

  test("does not duplicate trailing newlines and redacts raw CLI input", async () => {
    const execution = new TestExecution()
    const adapter = new RuntimeCaptureCliAdapter({ outputWaitMs: 0 })
    const raw = "curl -H 'Authorization: Bearer secret-token' https://example.test\n"
    const sent = await adapter.send({
      scenarioId: "SCN-cli-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 2,
      input: raw,
      execution,
    })
    expect(sent[1]).toBeNull()
    if (sent[0] === null) return
    expect(execution.written).toEqual([raw])
    expect(JSON.stringify(sent[0])).not.toContain("secret-token")
    expect(sent[0].input.hash).toBe(RuntimeCaptureHash.sha256(raw))
  })

  test("records observed output only as unattributed counts and flags truncation", async () => {
    const execution = new TestExecution()
    execution.outputDuringWrite = 12
    execution.output.truncated = true
    const sent = await new RuntimeCaptureCliAdapter({ outputWaitMs: 0 }).send({
      scenarioId: "SCN-cli-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      input: "status",
      execution,
    })
    expect(sent[1]).toBeNull()
    if (sent[0] === null) return
    expect(sent[0].steps).toHaveLength(2)
    expect(sent[0].steps[1]).toMatchObject({
      kind: "unknown",
      ref: null,
      linked: false,
      unknown_reason: "sandbox CLI output is not linked to static callables",
    })
    expect(sent[0].unknowns).toContain("sandbox output buffer was truncated after this input")
    expect(sent[0].redactions).toContain("sandbox-output")
  })

  test("rejects empty input and propagates sandbox write failures", async () => {
    const execution = new TestExecution()
    const adapter = new RuntimeCaptureCliAdapter({ outputWaitMs: 0 })
    const empty = await adapter.send({
      scenarioId: "SCN-cli-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      input: "   ",
      execution,
    })
    expect(empty[1]?.code).toBe("invalid")
    expect(execution.written).toHaveLength(0)

    execution.writeFailure = { code: "launch", message: "stdin closed" }
    const failed = await adapter.send({
      scenarioId: "SCN-cli-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      input: "status",
      execution,
    })
    expect(failed[1]?.message).toBe("stdin closed")
  })
})
