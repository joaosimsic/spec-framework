import { describe, expect, test } from "bun:test"
import {
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureReconciliationEngine,
  type RuntimeObservation,
  type RuntimeObservationStep,
} from "../src/runtime"

function observation(
  sequence: number,
  adapter: "http" | "cli" | "queue",
  summary: string,
  reason: string,
  overrides: Partial<RuntimeObservation> = {},
): RuntimeObservation {
  const digest = RuntimeCaptureHash.sha256(`${adapter}-${sequence}-${reason}`)
  const steps: RuntimeObservationStep[] = [
    {
      kind: "call",
      ref: null,
      linked: false,
      summary: `${adapter} call`,
      unknown_reason: reason,
      timing_ms: 3,
    },
  ]
  return {
    id: RuntimeCaptureIdentity.observation(
      "SCN-reconcile",
      "CAP-0123456789abcdef",
      sequence,
      digest,
    ),
    session_id: "CAP-0123456789abcdef",
    sequence,
    basis: "observed",
    input: { adapter, summary, hash: digest },
    steps,
    result: { status: "unknown", summary: "result" },
    unknowns: [reason],
    redactions: [],
    ...overrides,
  }
}

describe("runtime capture reconciliation", () => {
  test("groups unmatched observations into a scenario-scoped unexpected path finding", () => {
    const first = observation(1, "http", "GET /first", "no static http route matches GET /first")
    const second = observation(2, "http", "GET /first", "no static http route matches GET /first")
    const other = observation(
      3,
      "queue",
      "Event unknown.topic",
      "no static event handler matches topic unknown.topic",
    )
    const engine = new RuntimeCaptureReconciliationEngine()
    const findings = engine.run({
      scenario_id: "SCN-reconcile",
      session_id: "CAP-0123456789abcdef",
      observations: [second, other, first],
    })
    expect(findings).toHaveLength(2)
    const http = findings.find((finding) => finding.affected_ids.includes(first.id))
    expect(http).toBeDefined()
    if (http === undefined) return
    expect(http.id).toStartWith("FIND-REV-004-")
    expect(http.rule_id).toBe("REV-004")
    expect(http.category).toBe("runtime_unexpected_path")
    expect(http.family).toBe("deterministic")
    expect(http.title).toBe("Unexpected runtime path")
    expect(http.severity).toBe("warning")
    expect(http.scope).toEqual({
      entry_point_id: null,
      component_id: null,
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: "SCN-reconcile",
      session_id: "CAP-0123456789abcdef",
    })
    expect(http.affected_ids).toEqual([first.id, second.id].sort())
    expect(http.evidence).toEqual([
      { ref: first.id, anchor: null, note: "no static http route matches GET /first" },
      { ref: second.id, anchor: null, note: "no static http route matches GET /first" },
    ])
    expect(http.explanation).toContain("Observed HTTP input GET /first")
    expect(http.explanation).toContain("no matching static entry point")
    expect(http.recommendation).toContain("Add an explicit static entry point")
    expect(http.confidence).toBe("inferred")
    expect(http.unknowns).toEqual([
      "Runtime evidence covers only the declared capture scenario and session; unobserved behavior remains inferred or unknown.",
      "Static analysis may not detect dynamically registered entry points.",
    ])
    expect(http.comparative).toBeNull()

    const reordered = engine.run({
      scenario_id: "SCN-reconcile",
      session_id: "CAP-0123456789abcdef",
      observations: [first, second, other],
    })
    expect(reordered.map((finding) => finding.id)).toEqual(findings.map((finding) => finding.id))
    const firstBefore = findings.find((finding) => finding.id === http.id)
    expect(reordered.find((finding) => finding.id === http.id)).toEqual(firstBefore)
  })

  test("ignores linked, ambiguous, generic, output-only, and foreign-session observations", () => {
    const linked = observation(
      1,
      "http",
      "GET /orders",
      "no static http route matches GET /orders",
      {
        steps: [
          {
            kind: "call",
            ref: "SYM-handler",
            linked: true,
            summary: "HTTP GET /orders",
            unknown_reason: null,
            timing_ms: 1,
          },
        ],
      },
    )
    const ambiguous = observation(
      2,
      "http",
      "GET /items",
      "multiple static http routes match GET /items: GET /items/:id, GET /items/:slug",
    )
    const generic = observation(
      3,
      "cli",
      "CLI input",
      "sandbox CLI stdin is not linked to a static callable",
    )
    const outputOnly = observation(
      4,
      "queue",
      "Event orders",
      "no static event handler matches topic orders",
      {
        steps: [
          {
            kind: "call",
            ref: "SYM-handler",
            linked: true,
            summary: "queue call",
            unknown_reason: null,
            timing_ms: 1,
          },
          {
            kind: "unknown",
            ref: null,
            linked: false,
            summary: "output",
            unknown_reason: "no static event handler matches topic orders",
            timing_ms: 0,
          },
        ],
      },
    )
    const foreign = observation(
      5,
      "http",
      "GET /other",
      "no static http route matches GET /other",
      {
        session_id: "CAP-ffffffffffffffff",
      },
    )
    const findings = new RuntimeCaptureReconciliationEngine().run({
      scenario_id: "SCN-reconcile",
      session_id: "CAP-0123456789abcdef",
      observations: [linked, ambiguous, generic, outputOnly, foreign],
    })
    expect(findings).toEqual([])
  })
})
