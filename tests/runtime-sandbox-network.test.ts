import { describe, expect, test } from "bun:test"
import { fail, ok, type Result } from "../src/core/result"
import {
  RuntimeNetworkTarget,
  RuntimeSandboxFailureFactory,
  RuntimeSandboxOutputBuffer,
  RuntimeSandboxPolicyChecker,
  RuntimeSandboxRunner,
  type RuntimeCaptureScenario,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "../src/runtime"
import { RuntimeCaptureScenarioValidator } from "../src/runtime/capture-scenario-validator"

function scenario(overrides: Partial<RuntimeCaptureScenario> = {}): RuntimeCaptureScenario {
  return {
    id: "SCN-network-test",
    name: "network test",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "log", target: "READY", timeout_ms: 500 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
    },
    ...overrides,
  }
}

function capabilities(
  overrides: Partial<RuntimeSandboxCapabilities> = {},
): RuntimeSandboxCapabilities {
  return {
    backend: "fake-sandbox",
    platform: "test",
    filesystems: ["read-only", "copy"],
    network_allowlist: true,
    readiness: ["log", "tcp", "http"],
    limits: { cpu: true, memory: true, wall_clock: true },
    ...overrides,
  }
}

class NetworkFakeProcess implements RuntimeSandboxProcess {
  readonly pid = 6161
  readonly output = new RuntimeSandboxOutputBuffer(null, null)
  readonly exited: Promise<number>
  readonly signals: string[] = []
  cleanupCalls = 0
  private resolveExit: (exitCode: number) => void = () => undefined

  constructor(
    private readonly mapper: (host: string, port: number) => { host: string; port: number } = (
      host,
      port,
    ) => ({ host, port }),
  ) {
    this.exited = new Promise((resolve) => {
      this.resolveExit = resolve
    })
  }

  finish(exitCode = 0): void {
    this.resolveExit(exitCode)
  }

  resolveEndpoint(host: string, port: number): { host: string; port: number } {
    return this.mapper(host, port)
  }

  async writeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }

  async closeInput(): Promise<Result<true, RuntimeSandboxFailure>> {
    return ok(true)
  }

  async stop(signal: string): Promise<Result<true, RuntimeSandboxFailure>> {
    this.signals.push(signal)
    this.finish(0)
    return ok(true)
  }

  async cleanup(): Promise<Result<true, RuntimeSandboxFailure>> {
    this.cleanupCalls += 1
    return ok(true)
  }
}

class NetworkFakeBackend implements RuntimeSandboxBackend {
  readonly requests: RuntimeSandboxLaunchRequest[] = []
  readonly processes: NetworkFakeProcess[] = []
  capabilitiesResult: Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure> = ok(capabilities())
  processFactory: () => NetworkFakeProcess = () => new NetworkFakeProcess()

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    return this.capabilitiesResult
  }

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    this.requests.push(request)
    const process = this.processFactory()
    this.processes.push(process)
    return ok(process)
  }
}

describe("runtime network targets and scenario validation", () => {
  test("parses endpoints and HTTP readiness URLs and identifies loopback targets", () => {
    const ipv4 = RuntimeNetworkTarget.parseEndpoint("127.0.0.1:3000")
    expect(ipv4[1]).toBeNull()
    expect(ipv4[0]?.host).toBe("127.0.0.1")
    expect(ipv4[0]?.port).toBe(3000)
    expect(ipv4[0]?.loopback).toBe(true)
    expect(ipv4[0]?.hostHeader).toBe("127.0.0.1:3000")

    const ipv6 = RuntimeNetworkTarget.parseEndpoint("[::1]:3000")
    expect(ipv6[1]).toBeNull()
    expect(ipv6[0]?.loopback).toBe(true)
    expect(ipv6[0]?.hostHeader).toBe("[::1]:3000")

    const hostname = RuntimeNetworkTarget.parseEndpoint("API.Example.test:443")
    expect(hostname[1]).toBeNull()
    expect(hostname[0]?.host).toBe("api.example.test")
    expect(hostname[0]?.loopback).toBe(false)

    const http = RuntimeNetworkTarget.parseHttpUrl("http://127.0.0.1:3000/health?check=1")
    expect(http[1]).toBeNull()
    expect(http[0]?.target.host).toBe("127.0.0.1")
    expect(http[0]?.target.port).toBe(3000)
    expect(http[0]?.url.pathname).toBe("/health")

    const https = RuntimeNetworkTarget.parseHttpUrl("https://example.test/health")
    expect(https[1]).toBeNull()
    expect(https[0]?.target.port).toBe(443)
  })

  test("rejects malformed endpoints and HTTP URLs", () => {
    for (const invalid of [
      "",
      "example.test",
      ":80",
      "example.test:0",
      "example.test:65536",
      "example.test:abc",
      "http://example.test:80",
      "[::1]",
      " user:80",
    ]) {
      expect(RuntimeNetworkTarget.parseEndpoint(invalid)[1]).not.toBeNull()
    }
    for (const invalid of [
      "ftp://example.test/health",
      "http://user:secret@example.test/health",
      "http:///health",
      "not a url",
    ]) {
      expect(RuntimeNetworkTarget.parseHttpUrl(invalid)[1]).not.toBeNull()
    }
  })

  test("validates allowlist entries and readiness targets per kind", () => {
    const validator = new RuntimeCaptureScenarioValidator()
    expect(
      validator.structure(
        scenario({
          readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 500 },
          sandbox: {
            filesystem: "read-only",
            network_allowlist: ["127.0.0.1:3000", "api.example.test:443"],
            limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
          },
        }),
      )[1],
    ).toBeNull()

    expect(
      validator.structure(
        scenario({
          sandbox: {
            filesystem: "read-only",
            network_allowlist: ["api.example.test"],
            limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
          },
        }),
      )[1],
    ).toContain("network_allowlist")

    expect(
      validator.structure(
        scenario({
          readiness: { kind: "tcp", target: "http://127.0.0.1:3000", timeout_ms: 500 },
        }),
      )[1],
    ).toContain("readiness target")

    expect(
      validator.structure(
        scenario({
          readiness: { kind: "http", target: "ftp://127.0.0.1/health", timeout_ms: 500 },
        }),
      )[1],
    ).toContain("readiness target")
  })
})

describe("runtime network policy", () => {
  const supported = capabilities()

  test("requires loopback or allowlisted TCP/HTTP readiness targets", () => {
    expect(
      RuntimeSandboxPolicyChecker.check(
        scenario({ readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 500 } }),
        supported,
      )[1],
    ).toBeNull()
    expect(
      RuntimeSandboxPolicyChecker.check(
        scenario({
          readiness: { kind: "http", target: "http://127.0.0.1:3000/health", timeout_ms: 500 },
        }),
        supported,
      )[1],
    ).toBeNull()

    const unlisted = RuntimeSandboxPolicyChecker.check(
      scenario({ readiness: { kind: "tcp", target: "203.0.113.10:443", timeout_ms: 500 } }),
      supported,
    )
    expect(unlisted[1]?.code).toBe("invalid")
    expect(unlisted[1]?.message).toContain("network_allowlist")

    const allowed = scenario({
      readiness: { kind: "http", target: "https://api.example.test/health", timeout_ms: 500 },
      sandbox: {
        filesystem: "read-only",
        network_allowlist: ["api.example.test:443"],
        limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
      },
    })
    expect(RuntimeSandboxPolicyChecker.check(allowed, supported)[1]).toBeNull()
    expect(
      RuntimeSandboxPolicyChecker.check(
        allowed,
        capabilities({ network_allowlist: false, readiness: ["log"] }),
      )[1]?.code,
    ).toBe("unsupported")
  })

  test("fails closed before launch when the backend lacks tcp/http readiness", async () => {
    const backend = new NetworkFakeBackend()
    backend.capabilitiesResult = ok(capabilities({ readiness: ["log"] }))
    const result = await new RuntimeSandboxRunner(backend).start({
      scenario: scenario({
        readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 500 },
      }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(result[1]?.code).toBe("unsupported")
    expect(backend.requests).toHaveLength(0)
  })
})

describe("runtime sandbox readiness probes", () => {
  test("waits for mapped TCP and HTTP endpoints to become ready", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname
        return new Response(path === "/health" ? "ok" : "missing", {
          status: path === "/health" ? 200 : 404,
        })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const backend = new NetworkFakeBackend()
      backend.processFactory = () =>
        new NetworkFakeProcess((host, port) =>
          port === 3000 ? { host, port: serverPort } : { host, port },
        )
      const runner = new RuntimeSandboxRunner(backend)
      const tcp = await runner.start({
        scenario: scenario({
          readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 1000 },
        }),
        repositoryRoot: "/tmp/repository",
        environment: {},
      })
      expect(tcp[1]).toBeNull()
      expect(tcp[0]?.resolveEndpoint("127.0.0.1", 3000).port).toBe(serverPort)
      const http = await runner.start({
        scenario: scenario({
          readiness: { kind: "http", target: "http://127.0.0.1:3000/health", timeout_ms: 1000 },
        }),
        repositoryRoot: "/tmp/repository",
        environment: {},
      })
      expect(http[1]).toBeNull()
      await tcp[0]?.stop()
      await http[0]?.stop()
      expect(backend.processes[0]?.cleanupCalls).toBe(1)
      expect(backend.processes[1]?.cleanupCalls).toBe(1)
    } finally {
      server.stop(true)
    }
  })

  test("times out non-ready HTTP responses and cleans up the process", async () => {
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response("unavailable", { status: 503 })
      },
    })
    const serverPort = server.port
    if (serverPort === undefined) {
      server.stop(true)
      return
    }
    try {
      const backend = new NetworkFakeBackend()
      backend.processFactory = () =>
        new NetworkFakeProcess((host, port) =>
          port === 3000 ? { host, port: serverPort } : { host, port },
        )
      const result = await new RuntimeSandboxRunner(backend).start({
        scenario: scenario({
          readiness: { kind: "http", target: "http://127.0.0.1:3000/health", timeout_ms: 120 },
        }),
        repositoryRoot: "/tmp/repository",
        environment: {},
      })
      expect(result[1]?.code).toBe("readiness")
      expect(result[1]?.message).toContain("timed out")
      expect(backend.processes[0]?.signals).toContain("SIGTERM")
      expect(backend.processes[0]?.cleanupCalls).toBe(1)
    } finally {
      server.stop(true)
    }
  })

  test("fails fast when the process exits before network readiness", async () => {
    const backend = new NetworkFakeBackend()
    backend.processFactory = () => {
      const process = new NetworkFakeProcess()
      setTimeout(() => process.finish(1), 15)
      return process
    }
    const result = await new RuntimeSandboxRunner(backend).start({
      scenario: scenario({
        readiness: { kind: "tcp", target: "127.0.0.1:39999", timeout_ms: 500 },
      }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(result[1]?.code).toBe("readiness")
    expect(result[1]?.message).toContain("exited")
    expect(backend.processes[0]?.cleanupCalls).toBe(1)
  })

  test("reports down backends as unsupported before starting", async () => {
    const backend = new NetworkFakeBackend()
    backend.capabilitiesResult = fail(RuntimeSandboxFailureFactory.unavailable("no sandbox"))
    const result = await new RuntimeSandboxRunner(backend).start({
      scenario: scenario({
        sandbox: {
          filesystem: "read-only",
          network_allowlist: ["127.0.0.1:3000"],
          limits: { cpu: 1, memory_mb: 512, timeout_ms: 2000 },
        },
      }),
      repositoryRoot: "/tmp/repository",
      environment: {},
    })
    expect(result[1]?.code).toBe("unavailable")
    expect(backend.requests).toHaveLength(0)
  })
})
