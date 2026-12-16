import { describe, expect, test } from "bun:test"
import { realpath } from "node:fs/promises"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  LinuxBubblewrapSandboxBackend,
  RuntimeSandboxRunner,
  type RuntimeCaptureScenario,
} from "../src/runtime"

function scenario(overrides: Partial<RuntimeCaptureScenario> = {}): RuntimeCaptureScenario {
  return {
    id: "SCN-linux-network",
    name: "linux network",
    kind: "start",
    command: "python3",
    args: ["-c", "print('READY')"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "log", target: "READY", timeout_ms: 5000 },
    stop: { signal: "SIGTERM", timeout_ms: 1000 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 15000 },
    },
    ...overrides,
  }
}

function serverScript(lines: string[]): string {
  return lines.join("\n")
}

async function pythonAvailable(): Promise<boolean> {
  const located = Bun.which("python3")
  if (located === null) return false
  const canonical = await realpath(located)
  return ["/usr/", "/nix/store/", "/bin/"].some((prefix) => canonical.startsWith(prefix))
}

function gatewayAddress(): string | null {
  const route = Bun.spawnSync(["ip", "route"])
  if (route.exitCode !== 0) return null
  const match = new TextDecoder().decode(route.stdout).match(/default via ([0-9.]+)/)
  return match?.[1] ?? null
}

describe("linux bubblewrap network support", () => {
  test("runs TCP and HTTP readiness against sandbox loopback through port forwarding", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null || !probe[0].network_allowlist) return
    if (!(await pythonAvailable())) return
    const root = await mkdtemp(join(tmpdir(), "runtime-linux-readiness-"))
    const server = serverScript([
      "import http.server, socketserver",
      "class Handler(http.server.BaseHTTPRequestHandler):",
      "    def do_GET(self):",
      "        self.send_response(200 if self.path == '/health' else 404)",
      "        self.end_headers()",
      "        self.wfile.write(b'ok')",
      "    def log_message(self, *args):",
      "        pass",
      "socketserver.TCPServer.allow_reuse_address = True",
      "socketserver.TCPServer(('127.0.0.1', 43123), Handler).serve_forever()",
    ])
    const runner = new RuntimeSandboxRunner(backend)
    const tcp = await runner.start({
      scenario: scenario({
        args: ["-c", server],
        readiness: { kind: "tcp", target: "127.0.0.1:43123", timeout_ms: 5000 },
      }),
      repositoryRoot: root,
      environment: {},
    })
    expect(tcp[1]).toBeNull()
    if (tcp[0] !== null) {
      expect(tcp[0].resolveEndpoint("127.0.0.1", 43123).port).not.toBe(43123)
      expect((await tcp[0].stop())[1]).toBeNull()
    }
    const http = await runner.start({
      scenario: scenario({
        args: ["-c", server],
        readiness: { kind: "http", target: "http://127.0.0.1:43123/health", timeout_ms: 5000 },
        sandbox: {
          filesystem: "read-only",
          network_allowlist: ["localhost:43123"],
          limits: { cpu: 1, memory_mb: 512, timeout_ms: 15000 },
        },
      }),
      repositoryRoot: root,
      environment: {},
    })
    expect(http[1]).toBeNull()
    if (http[0] !== null) expect((await http[0].stop())[1]).toBeNull()
  })

  test("allows declared network endpoints and drops undeclared ones", async () => {
    const backend = new LinuxBubblewrapSandboxBackend()
    const probe = await backend.probe()
    if (probe[1] !== null || !probe[0].network_allowlist) return
    if (!(await pythonAvailable())) return
    const gateway = gatewayAddress()
    if (gateway === null) return
    const host = Bun.serve({
      hostname: "0.0.0.0",
      port: 0,
      fetch() {
        return new Response("HOST_OK")
      },
    })
    const hostPort = host.port
    if (hostPort === undefined) {
      host.stop(true)
      return
    }
    try {
      const root = await mkdtemp(join(tmpdir(), "runtime-linux-allowlist-"))
      const otherPort = hostPort === 65535 ? hostPort - 1 : hostPort + 1
      const client = serverScript([
        "import socket, sys, time",
        "try:",
        `    connection = socket.create_connection(("${gateway}", ${hostPort}), timeout=1)`,
        "    connection.sendall(b'GET / HTTP/1.0' + bytes([13, 10, 13, 10]))",
        "    print('ALLOWED', connection.recv(40).decode().splitlines()[0], flush=True)",
        "except Exception as error:",
        "    print('BLOCKED', type(error).__name__, flush=True)",
        "time.sleep(2)",
      ])
      const runner = new RuntimeSandboxRunner(backend)
      const allowed = await runner.start({
        scenario: scenario({
          args: ["-c", client],
          readiness: { kind: "log", target: "ALLOWED", timeout_ms: 5000 },
          sandbox: {
            filesystem: "read-only",
            network_allowlist: [`${gateway}:${hostPort}`],
            limits: { cpu: 1, memory_mb: 512, timeout_ms: 15000 },
          },
        }),
        repositoryRoot: root,
        environment: {},
      })
      expect(allowed[1]).toBeNull()
      if (allowed[0] !== null) expect((await allowed[0].stop())[1]).toBeNull()

      const blocked = await runner.start({
        scenario: scenario({
          args: ["-c", client],
          readiness: { kind: "log", target: "BLOCKED", timeout_ms: 5000 },
          sandbox: {
            filesystem: "read-only",
            network_allowlist: [`${gateway}:${otherPort}`],
            limits: { cpu: 1, memory_mb: 512, timeout_ms: 15000 },
          },
        }),
        repositoryRoot: root,
        environment: {},
      })
      expect(blocked[1]).toBeNull()
      if (blocked[0] !== null) expect((await blocked[0].stop())[1]).toBeNull()
    } finally {
      host.stop(true)
    }
  })
})
