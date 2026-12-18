import { describe, expect, test } from "bun:test"
import { ok, type Result } from "../src/core/result"
import {
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureHash,
  RuntimeCaptureHttpAdapter,
  RuntimeCaptureIdentity,
  RuntimeHttpRequest,
  type RuntimeCaptureScenario,
  type RuntimeSandboxExecution,
  type RuntimeSandboxExit,
  type RuntimeSandboxFailure,
  type RuntimeSandboxOutput,
  type RuntimeSandboxOutputSlice,
  type RuntimeSandboxTextWait,
} from "../src/runtime"

class HttpTestOutput implements RuntimeSandboxOutput {
  mark(): number {
    return 0
  }

  since(): RuntimeSandboxOutputSlice {
    return {
      cursor: 0,
      stdoutCharacters: 0,
      stderrCharacters: 0,
      truncated: false,
      sinkPayloadSummary: null,
    }
  }

  waitForText(): Promise<RuntimeSandboxTextWait> {
    return Promise.resolve("matched")
  }

  waitForOutput(): Promise<RuntimeSandboxOutputSlice> {
    return Promise.resolve(this.since())
  }
}

class HttpTestExecution implements RuntimeSandboxExecution {
  readonly scenarioId = "SCN-http-test"
  readonly backend = "test-sandbox"
  readonly pid = 101
  readonly output = new HttpTestOutput()

  constructor(
    private readonly mapEndpoint: (host: string, port: number) => { host: string; port: number } = (
      host,
      port,
    ) => ({ host, port }),
  ) {}

  writeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return this.mapEndpoint(host, port)
  }

  stop(): Promise<Result<true, RuntimeSandboxFailure>> {
    return Promise.resolve(ok(true))
  }

  wait(): Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>> {
    return Promise.resolve(ok({ exitCode: 0 }))
  }
}

function scenario(overrides: Partial<RuntimeCaptureScenario> = {}): RuntimeCaptureScenario {
  return {
    id: "SCN-http-test",
    name: "http test",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "http", target: "http://127.0.0.1:3000/health", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["http"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
    },
    ...overrides,
  }
}

const validator = new RuntimeCaptureArtifactValidator()

describe("runtime capture HTTP request", () => {
  test("parses and canonicalizes normalized requests", () => {
    const parsed = RuntimeHttpRequest.parse({
      method: "post",
      url: "http://127.0.0.1:3000/checkout?token=secret",
      headers: { "X-Trace": "ok" },
      body: "payload",
    })
    expect(parsed[1]).toBeNull()
    if (parsed[0] === null) return
    expect(parsed[0].method).toBe("POST")
    expect(parsed[0].target.port).toBe(3000)
    expect(parsed[0].headers).toEqual({ "x-trace": "ok" })
    expect(parsed[0].summary()).toBe("POST /checkout")
    expect(parsed[0].redactionMarkers()).toEqual([
      "http-response-body",
      "http-request-headers",
      "http-request-body",
      "http-request-query",
    ])
    expect(parsed[0].canonicalInput()).not.toContain("\n")
  })

  test("rejects invalid requests, restricted headers, and oversized bodies", () => {
    const invalid = [
      null,
      { method: "TRACE", url: "http://127.0.0.1:3000/" },
      { method: "GET", url: "http://user:secret@127.0.0.1:3000/" },
      { method: "GET", url: "ftp://127.0.0.1:3000/" },
      { method: "GET", url: "http://127.0.0.1:3000/", headers: { Host: "evil.test" } },
      { method: "GET", url: "http://127.0.0.1:3000/", headers: { "x-test": "bad\nvalue" } },
      { method: "GET", url: "http://127.0.0.1:3000/", body: "not allowed" },
      { method: "POST", url: "http://127.0.0.1:3000/", body: "x".repeat(65537) },
      { method: "GET", url: "http://127.0.0.1:3000/", extra: true },
    ]
    for (const value of invalid) {
      expect(RuntimeHttpRequest.parse(value)[1]).not.toBeNull()
    }
  })
})

describe("runtime capture HTTP adapter", () => {
  test("sends a request through the resolved endpoint and redacts all raw values", async () => {
    let received = {
      path: "",
      host: null as string | null,
      authorization: null as string | null,
      body: "",
    }
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        received = {
          path: new URL(request.url).pathname + new URL(request.url).search,
          host: request.headers.get("host"),
          authorization: request.headers.get("authorization"),
          body: await request.text(),
        }
        return new Response("response-body-secret", {
          status: 201,
          headers: { "x-secret": "response-header-secret" },
        })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const execution = new HttpTestExecution((host, port) =>
        port === 3000 ? { host, port: serverPort } : { host, port },
      )
      const adapter = new RuntimeCaptureHttpAdapter({ timeoutMs: 1000 })
      const sent = await adapter.send({
        scenarioId: "SCN-http-test",
        sessionId: "CAP-0123456789abcdef",
        sequence: 1,
        request: {
          method: "POST",
          url: "http://127.0.0.1:3000/checkout?token=query-secret",
          headers: { Authorization: "Bearer header-secret" },
          body: "body-secret",
        },
        scenario: scenario(),
        execution,
      })
      expect(sent[1]).toBeNull()
      if (sent[0] === null) return
      expect(received).toEqual({
        path: "/checkout?token=query-secret",
        host: "127.0.0.1:3000",
        authorization: "Bearer header-secret",
        body: "body-secret",
      })
      expect(validator.observation(sent[0])[1]).toBeNull()
      expect(sent[0].id).toBe(
        RuntimeCaptureIdentity.observation(
          "SCN-http-test",
          "CAP-0123456789abcdef",
          1,
          sent[0].input.hash,
        ),
      )
      expect(sent[0].input).toMatchObject({ adapter: "http", summary: "POST /checkout" })
      expect(RuntimeCaptureHash.isSha256(sent[0].input.hash)).toBe(true)
      expect(sent[0].steps).toHaveLength(2)
      expect(sent[0].steps.every((step) => !step.linked && step.ref === null)).toBe(true)
      expect(sent[0].steps.every((step) => step.unknown_reason !== null)).toBe(true)
      expect(sent[0].result).toEqual({ status: "ok", summary: "HTTP 201" })
      expect(sent[0].redactions).toEqual([
        "http-response-body",
        "http-request-headers",
        "http-request-body",
        "http-request-query",
        "sink-payload",
      ])
      expect(sent[0].steps[1]?.summary).toContain(
        `redacted sink payload (${"response-body-secret".length} chars, ${RuntimeCaptureHash.sha256("response-body-secret")})`,
      )
      const serialized = JSON.stringify(sent[0])
      for (const secret of [
        "query-secret",
        "header-secret",
        "body-secret",
        "response-body-secret",
        "response-header-secret",
      ]) {
        expect(serialized).not.toContain(secret)
      }
    } finally {
      server.stop(true)
    }
  })

  test("records non-success statuses and transport failures as error observations", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response("response-secret-value", { status: 404 })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const execution = new HttpTestExecution((host, port) =>
        port === 3000 ? { host, port: serverPort } : { host, port },
      )
      const adapter = new RuntimeCaptureHttpAdapter({ timeoutMs: 500 })
      const notFound = await adapter.send({
        scenarioId: "SCN-http-test",
        sessionId: "CAP-0123456789abcdef",
        sequence: 1,
        request: { method: "GET", url: "http://127.0.0.1:3000/missing" },
        scenario: scenario(),
        execution,
      })
      expect(notFound[1]).toBeNull()
      expect(notFound[0]?.result).toEqual({ status: "error", summary: "HTTP 404" })
      expect(JSON.stringify(notFound[0])).not.toContain("response-secret-value")

      const unreachable = await adapter.send({
        scenarioId: "SCN-http-test",
        sessionId: "CAP-0123456789abcdef",
        sequence: 2,
        request: { method: "GET", url: "http://127.0.0.1:39999/" },
        scenario: scenario({
          readiness: { kind: "http", target: "http://127.0.0.1:39999/health", timeout_ms: 500 },
        }),
        execution,
      })
      expect(unreachable[1]).toBeNull()
      expect(unreachable[0]?.result.status).toBe("error")
      expect(unreachable[0]?.steps[1]?.kind).toBe("error")
    } finally {
      server.stop(true)
    }
  })

  test("allows non-loopback targets only when listed in network_allowlist", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        return new Response(request.headers.get("host") ?? "none", { status: 200 })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const execution = new HttpTestExecution((host, port) =>
        host === "api.example.test" && port === 80
          ? { host: "127.0.0.1", port: serverPort }
          : { host, port },
      )
      const adapter = new RuntimeCaptureHttpAdapter({ timeoutMs: 500 })
      const allowedScenario = scenario({
        readiness: { kind: "log", target: "READY", timeout_ms: 500 },
        sandbox: {
          filesystem: "read-only",
          network_allowlist: ["api.example.test:80"],
          limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
        },
      })
      const allowed = await adapter.send({
        scenarioId: "SCN-http-test",
        sessionId: "CAP-0123456789abcdef",
        sequence: 1,
        request: { method: "GET", url: "http://api.example.test/orders" },
        scenario: allowedScenario,
        execution,
      })
      expect(allowed[1]).toBeNull()
      expect(allowed[0]?.result.status).toBe("ok")

      const rejected = await adapter.send({
        scenarioId: "SCN-http-test",
        sessionId: "CAP-0123456789abcdef",
        sequence: 2,
        request: { method: "GET", url: "http://api.example.test/orders" },
        scenario: scenario({ readiness: { kind: "log", target: "READY", timeout_ms: 500 } }),
        execution,
      })
      expect(rejected[1]?.code).toBe("invalid")
      expect(rejected[1]?.message).toContain("network_allowlist")
    } finally {
      server.stop(true)
    }
  })

  test("rejects loopback requests without matching tcp or http readiness", async () => {
    const execution = new HttpTestExecution()
    const adapter = new RuntimeCaptureHttpAdapter({ timeoutMs: 100 })
    const logOnly = await adapter.send({
      scenarioId: "SCN-http-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      request: { method: "GET", url: "http://127.0.0.1:3000/" },
      scenario: scenario({ readiness: { kind: "log", target: "READY", timeout_ms: 500 } }),
      execution,
    })
    expect(logOnly[1]?.code).toBe("invalid")

    const portMismatch = await adapter.send({
      scenarioId: "SCN-http-test",
      sessionId: "CAP-0123456789abcdef",
      sequence: 1,
      request: { method: "GET", url: "http://127.0.0.1:3001/" },
      scenario: scenario(),
      execution,
    })
    expect(portMismatch[1]?.code).toBe("invalid")
    expect(portMismatch[1]?.message).toContain("same port")
  })

  test("accepts tcp readiness for the same loopback port", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        return new Response(request.headers.get("host") ?? "none", { status: 200 })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const execution = new HttpTestExecution((host, port) =>
        port === 3000 ? { host, port: serverPort } : { host, port },
      )
      const adapter = new RuntimeCaptureHttpAdapter({ timeoutMs: 500 })
      const sent = await adapter.send({
        scenarioId: "SCN-http-test",
        sessionId: "CAP-0123456789abcdef",
        sequence: 1,
        request: { method: "GET", url: "http://localhost:3000/" },
        scenario: scenario({
          readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 500 },
        }),
        execution,
      })
      expect(sent[1]).toBeNull()
      expect(sent[0]?.result.status).toBe("ok")
    } finally {
      server.stop(true)
    }
  })
})
