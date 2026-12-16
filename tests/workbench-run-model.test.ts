import { describe, expect, test } from "bun:test"
import { RunModel } from "../src/workbench/web/lib/run-model"
import type {
  WorkbenchCaptureObservationLink,
  WorkbenchCaptureScenario,
  WorkbenchCaptureSessionSummary,
} from "../src/workbench/types"

function scenario(overrides: Partial<WorkbenchCaptureScenario> = {}): WorkbenchCaptureScenario {
  return {
    id: "SCN-alpha",
    name: "Alpha service",
    kind: "start",
    command: "bun",
    args: ["run", "server with space"],
    cwd: ".",
    env_allowlist: ["PUBLIC"],
    readiness: { kind: "log", target: "READY", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["cli", "http"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
    },
    ...overrides,
  }
}

function session(
  overrides: Partial<WorkbenchCaptureSessionSummary> = {},
): WorkbenchCaptureSessionSummary {
  return {
    id: "CAP-0123456789abcdef",
    scenario_id: "SCN-alpha",
    status: "active",
    integrity: "valid",
    staleness: "current",
    observation_count: 2,
    reasons: [],
    ...overrides,
  }
}

describe("run surface model", () => {
  test("resolves scenario and session selections", () => {
    const scenarios = [scenario(), scenario({ id: "SCN-beta", name: "Beta worker" })]
    const sessions = [
      session(),
      session({ id: "CAP-fedcba9876543210", scenario_id: "SCN-missing", status: "stopped" }),
    ]
    expect(RunModel.resolve(scenarios, sessions, null)).toEqual({
      scenario: scenarios[0],
      session: null,
    })
    expect(RunModel.resolve(scenarios, sessions, { kind: "scenario", id: "SCN-beta" })).toEqual({
      scenario: scenarios[1],
      session: null,
    })
    expect(
      RunModel.resolve(scenarios, sessions, { kind: "session", id: "CAP-0123456789abcdef" }),
    ).toEqual({ scenario: scenarios[0], session: sessions[0] })
    expect(
      RunModel.resolve(scenarios, sessions, { kind: "session", id: "CAP-fedcba9876543210" }),
    ).toEqual({ scenario: null, session: sessions[1] })
    expect(
      RunModel.resolve(scenarios, sessions, { kind: "session", id: "CAP-missing" }).scenario,
    ).toBe(scenarios[0])
  })

  test("evaluates launch, input, stop, and promotion eligibility", () => {
    const alpha = scenario()
    expect(RunModel.launchState(alpha, [], false)).toEqual({
      enabled: false,
      reason: "Analyze the repository before launching capture.",
    })
    expect(RunModel.launchState(alpha, [], true)).toEqual({ enabled: true, reason: null })
    expect(RunModel.launchState(alpha, [session()], true)).toEqual({
      enabled: false,
      reason: "A capture session is already active for this scenario.",
    })
    expect(RunModel.launchState(alpha, [session({ status: "stopped" })], true).enabled).toBe(true)

    expect(RunModel.inputState(alpha, "active", "valid", "http").enabled).toBe(true)
    expect(RunModel.inputState(alpha, "stopped", "valid", "cli").reason).toContain("not active")
    expect(RunModel.inputState(alpha, "active", "tampered", "cli").reason).toContain("verified")
    expect(
      RunModel.inputState(scenario({ adapters: ["cli"] }), "active", "valid", "http").reason,
    ).toContain("does not declare")
    expect(
      RunModel.inputState(scenario({ adapters: ["cli", "queue"] }), "active", "valid", "queue")
        .enabled,
    ).toBe(true)
    expect(RunModel.inputState(null, "active", "valid", "cli").reason).toContain("unavailable")

    expect(RunModel.stopState("active").enabled).toBe(true)
    expect(RunModel.stopState("stopped").enabled).toBe(false)
    expect(RunModel.promoteState("active", "valid").reason).toContain("Stop the session")
    expect(RunModel.promoteState("stopped", "missing").reason).toContain("verified")
    expect(RunModel.promoteState("stopped", "valid").enabled).toBe(true)
  })

  test("composes valid CLI, HTTP, and queue inputs", () => {
    expect(RunModel.cliInput("status --short")).toEqual([
      { adapter: "cli", input: "status --short" },
      null,
    ])
    expect(RunModel.cliInput("")[1]).toBe("Enter a CLI input.")

    const http = RunModel.httpInput({
      method: "post",
      url: " http://127.0.0.1:3000/orders ",
      headers: '{"Authorization":"Bearer hidden"}',
      body: "payload",
    })
    expect(http).toEqual([
      {
        adapter: "http",
        request: {
          method: "POST",
          url: "http://127.0.0.1:3000/orders",
          headers: { Authorization: "Bearer hidden" },
          body: "payload",
        },
      },
      null,
    ])
    expect(
      RunModel.httpInput({ method: "GET", url: "http://127.0.0.1:3000/", headers: "", body: "" }),
    ).toEqual([
      { adapter: "http", request: { method: "GET", url: "http://127.0.0.1:3000/" } },
      null,
    ])
    expect(
      RunModel.httpInput({
        method: "GET",
        url: "http://127.0.0.1:3000/",
        headers: "",
        body: "x",
      })[1],
    ).toContain("cannot include a body")
    expect(RunModel.httpInput({ method: "GET", url: "", headers: "", body: "" })[1]).toContain(
      "URL",
    )
    expect(
      RunModel.httpInput({
        method: "POST",
        url: "http://127.0.0.1:3000/",
        headers: "[]",
        body: "",
      })[1],
    ).toContain("JSON object")
    expect(
      RunModel.httpInput({
        method: "POST",
        url: "http://127.0.0.1:3000/",
        headers: '{"X-Count":1}',
        body: "",
      })[1],
    ).toContain("string values")
    expect(
      RunModel.httpInput({
        method: "POST",
        url: "http://127.0.0.1:3000/",
        headers: "{broken",
        body: "",
      })[1],
    ).toContain("valid JSON")
    expect(RunModel.allowsBody("POST")).toBe(true)
    expect(RunModel.allowsBody("head")).toBe(false)

    expect(
      RunModel.queueInput({
        topic: " orders.created ",
        headers: '{"X-Trace":"t-1"}',
        body: "payload",
      }),
    ).toEqual([
      {
        adapter: "queue",
        event: { topic: "orders.created", headers: { "X-Trace": "t-1" }, body: "payload" },
      },
      null,
    ])
    expect(RunModel.queueInput({ topic: "orders.created", headers: "", body: "" })).toEqual([
      { adapter: "queue", event: { topic: "orders.created" } },
      null,
    ])
    expect(RunModel.queueInput({ topic: " ", headers: "", body: "" })[1]).toContain("topic")
    expect(RunModel.queueInput({ topic: "x".repeat(257), headers: "", body: "" })[1]).toContain(
      "exceeds",
    )
    expect(RunModel.queueInput({ topic: "orders\ncreated", headers: "", body: "" })[1]).toContain(
      "control",
    )
    expect(RunModel.queueInput({ topic: "orders", headers: "[]", body: "" })[1]).toContain(
      "Event headers",
    )
    expect(RunModel.queueInput({ topic: "orders", headers: '{"x":1}', body: "" })[1]).toContain(
      "string values",
    )
    expect(
      RunModel.queueInput({ topic: "orders", headers: "", body: "x".repeat(65537) })[1],
    ).toContain("65536")
  })

  test("labels status, artifacts, scenarios, and observations", () => {
    expect(RunModel.statusLabel("active")).toBe("Active")
    expect(RunModel.statusLabel(null)).toBe("Unverified")
    expect(RunModel.integrityLabel("valid")).toBe("Artifacts intact")
    expect(RunModel.integrityTone("tampered")).toBe("danger")
    expect(RunModel.integrityTone("missing")).toBe("warning")
    expect(RunModel.stalenessLabel("current")).toBe("Current snapshot")
    expect(RunModel.stalenessLabel("stale")).toBe("Older snapshot")
    expect(RunModel.stalenessLabel("unknown")).toBe("Snapshot unknown")
    expect(RunModel.stalenessTone("current")).toBe("ok")
    expect(RunModel.stalenessTone("stale")).toBe("warning")

    const alpha = scenario()
    expect(RunModel.sessionTitle(session(), [alpha])).toBe("Alpha service")
    expect(RunModel.sessionTitle(session({ scenario_id: "SCN-gone" }), [alpha])).toBe(
      "Undeclared scenario capture",
    )
    expect(RunModel.sessionSubtitle(session())).toBe("Active · 2 observations")
    expect(RunModel.sessionSubtitle(session({ status: "stopped", observation_count: 1 }))).toBe(
      "Stopped · 1 observation",
    )
    expect(
      RunModel.sessionSubtitle(
        session({ integrity: "tampered", staleness: "stale", observation_count: 1 }),
      ),
    ).toBe("Active · 1 observation · Artifacts tampered · Older snapshot")
    expect(RunModel.formatCommand(alpha)).toBe('bun run "server with space"')
    expect(RunModel.readinessLabel(alpha)).toBe("Log marker: READY")
    expect(
      RunModel.readinessLabel(
        scenario({
          readiness: { kind: "http", target: "http://127.0.0.1:3000/health", timeout_ms: 1 },
        }),
      ),
    ).toBe("HTTP ready: http://127.0.0.1:3000/health")
    expect(RunModel.networkLabel(alpha)).toBe("Loopback only")
    expect(
      RunModel.networkLabel(
        scenario({
          sandbox: { ...alpha.sandbox, network_allowlist: ["api.example.test:443"] },
        }),
      ),
    ).toBe("api.example.test:443")
    expect(RunModel.adapterLabel("cli")).toBe("CLI")
    const link: WorkbenchCaptureObservationLink = {
      observation_id: "OBS-1",
      ref: "SYM-1",
      entry_point_ids: ["ENTRY-1"],
      entry_point_labels: ["GET /orders"],
      component_ids: ["CMP-1"],
      component_labels: ["Orders", "GET /orders"],
      flow_ids: [],
      lineage_path_ids: [],
      boundary_crossing_ids: [],
    }
    expect(RunModel.linkLabels(link)).toEqual(["GET /orders", "Orders"])
    expect(RunModel.confidenceLabel("observed")).toBe("Observed")
    expect(RunModel.confidenceLabel("inferred")).toBe("Static-inferred")
    expect(RunModel.confidenceLabel("ambiguous")).toBe("Static-inferred")
    expect(RunModel.confidenceLabel("unknown")).toBe("Unknown")
    expect(RunModel.stepKindLabel("sink_crossing")).toBe("Sink crossing")
    expect(RunModel.stepKindLabel("weird")).toBe("Unknown")
    expect(RunModel.resultLabel("ok")).toBe("Succeeded")
    expect(RunModel.resultLabel("unknown")).toBe("Unknown outcome")
  })
})
