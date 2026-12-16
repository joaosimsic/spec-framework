import { describe, expect, test } from "bun:test"
import type { IrEntryPoint } from "../src/analysis/ir"
import {
  GENERATED_SPEC_VERSION,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "../src/spec"
import {
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureStaticIndex,
  type RuntimeCaptureLinkRequest,
  type RuntimeCaptureSession,
  type RuntimeObservation,
  type RuntimeObservationStep,
} from "../src/runtime"

const validator = new RuntimeCaptureArtifactValidator()

function element(
  id: string,
  type: GeneratedConceptualElement["type"],
  label: string,
): GeneratedConceptualElement {
  return {
    id,
    type,
    label,
    label_role: type === "system" ? "SYSTEM" : "CAPABILITY",
    label_anchor: label.toLowerCase(),
    label_evidence: [],
    parent_id: null,
    summary: label,
    confidence: "inferred",
    status: "inferred",
    provenance: "test",
    evidence: [],
    entry_points: [],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
  }
}

function entryPoint(overrides: Partial<IrEntryPoint> = {}): IrEntryPoint {
  return {
    id: "ENTRY-http-orders-id",
    nodeId: "SYM-src/router.ts#handler",
    kind: "http_route",
    label: "GET /orders/:id",
    provenance: "test",
    confidence: "observed",
    metadata: { method: "GET", route: "/orders/:id" },
    ...overrides,
  }
}

function entryPoints(): IrEntryPoint[] {
  return [
    entryPoint(),
    entryPoint({
      id: "ENTRY-http-orders-create",
      nodeId: "SYM-src/router.ts#create",
      label: "POST /orders",
      metadata: { method: "POST", route: "/orders" },
    }),
    entryPoint({
      id: "ENTRY-http-items-id",
      nodeId: "SYM-src/router.ts#item",
      label: "GET /items/:id",
      metadata: { method: "GET", route: "/items/:id" },
    }),
    entryPoint({
      id: "ENTRY-http-items-slug",
      nodeId: "SYM-src/router.ts#itemSlug",
      label: "GET /items/:slug",
      metadata: { method: "GET", route: "/items/:slug" },
    }),
    entryPoint({
      id: "ENTRY-http-health",
      nodeId: "SYM-src/router.ts#health",
      label: "ANY /health",
      metadata: { method: "ANY", route: "/health" },
    }),
    entryPoint({
      id: "ENTRY-cli-status",
      nodeId: "SYM-src/cli.ts#status",
      kind: "cli",
      label: "status",
      metadata: { name: "status" },
    }),
    entryPoint({
      id: "ENTRY-cli-sync-a",
      nodeId: "SYM-src/cli.ts#syncA",
      kind: "cli",
      label: "sync",
      metadata: { name: "sync" },
    }),
    entryPoint({
      id: "ENTRY-cli-sync-b",
      nodeId: "SYM-src/other.ts#syncB",
      kind: "cli",
      label: "sync",
      metadata: { name: "sync" },
    }),
    entryPoint({
      id: "ENTRY-queue-order",
      nodeId: "SYM-src/queue.ts#onOrder",
      kind: "event_handler",
      label: "orders.created",
      metadata: { topic: "orders.created" },
    }),
    entryPoint({
      id: "ENTRY-queue-duplicate-a",
      nodeId: "SYM-src/queue.ts#duplicateA",
      kind: "event_handler",
      label: "orders.duplicate",
      metadata: { topic: "orders.duplicate" },
    }),
    entryPoint({
      id: "ENTRY-queue-duplicate-b",
      nodeId: "SYM-src/queue.ts#duplicateB",
      kind: "event_handler",
      label: "orders.duplicate",
      metadata: { topic: "orders.duplicate" },
    }),
  ]
}

function spec(): GeneratedSpec {
  const system = element("SYS-app", "system", "App")
  const component = element("CMP-ORDERS", "component", "Orders")
  return {
    version: GENERATED_SPEC_VERSION,
    snapshot: {
      id: "SNAP-1",
      project_id: "PROJ-1",
      commit: "abc",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "2",
      schema_version: GENERATED_SPEC_VERSION,
    },
    project: { id: "PROJ-1", name: "link", root: ".", language: "typescript" },
    architecture: {
      system,
      subsystems: [],
      components: [component],
      interfaces: [],
      data_stores: [],
      external_systems: [],
      relationships: [],
      coverage: {
        mapped: [],
        partial: [],
        unmapped: [],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
    },
    boundaries: {
      endpoints: [],
      crossings: [
        {
          id: "CROSS-ORDERS-READ",
          endpoint_id: "BND-ORDERS",
          role: "source",
          direction: "in",
          owner: {
            component_id: "CMP-ORDERS",
            symbol_id: "SYM-src/router.ts#handler",
            interface_id: null,
          },
          operation: "read",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: [],
          confidence: "observed",
          unknowns: [],
        },
      ],
    },
    lineage: {
      nodes: [],
      paths: [
        {
          id: "LIN-ORDERS",
          entry_point_id: "ENTRY-http-orders-id",
          source_crossing_id: "CROSS-ORDERS-READ",
          sink_crossing_id: null,
          status: "complete",
          steps: [],
          unknowns: [],
          evidence: [],
          confidence: "inferred",
        },
      ],
    },
    implementation: { files: [], symbols: [] },
    mappings: [
      {
        id: "MAP-ORDERS",
        conceptual_id: "CMP-ORDERS",
        implementation_id: "SYM-src/router.ts#handler",
        confidence: "inferred",
        evidence: [],
        provenance: "test",
      },
    ],
    hypotheses: [],
    requirements: [],
    behaviors: [],
    contracts: [],
    verification: [],
    flows: [
      {
        id: "FLOW-ORDERS",
        entryPointId: "ENTRY-http-orders-id",
        steps: [],
        sources: [],
        sinks: [],
        returns: [],
        errors: [],
        evidence: "static",
        confidence: "inferred",
        unknowns: [],
        limitsReached: [],
      },
    ],
    findings: [],
    evidence: [],
    unknowns: [],
  }
}

function index(overrides: { entries?: IrEntryPoint[]; snapshotId?: string } = {}) {
  const input = overrides.entries ?? entryPoints()
  return RuntimeCaptureStaticIndex.build({
    snapshot_id: overrides.snapshotId ?? "SNAP-1",
    entry_points: input,
    spec: spec(),
  })
}

function observation(
  adapter: "http" | "cli" | "queue",
  steps: RuntimeObservationStep[],
  unknowns: string[],
  summary: string,
  resultStatus: "ok" | "error" | "unknown",
): RuntimeObservation {
  const digest = RuntimeCaptureHash.sha256(`${adapter}-raw`)
  return {
    id: RuntimeCaptureIdentity.observation("SCN-link", "CAP-0123456789abcdef", 1, digest),
    session_id: "CAP-0123456789abcdef",
    sequence: 1,
    basis: "observed",
    input: { adapter, summary, hash: digest },
    steps,
    result: { status: resultStatus, summary: "result" },
    unknowns,
    redactions: ["http-request-body"],
  }
}

function httpObservation(): RuntimeObservation {
  return observation(
    "http",
    [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: "HTTP GET /orders/42",
        unknown_reason: "sandbox HTTP request is not linked to a static callable",
        timing_ms: 5,
      },
      {
        kind: "result",
        ref: null,
        linked: false,
        summary: "HTTP response status 200",
        unknown_reason: "sandbox HTTP response is not linked to a static callable",
        timing_ms: 0,
      },
    ],
    [
      "sandbox HTTP request is not linked to static callables",
      "sandbox HTTP response is not attributed to a static callable",
    ],
    "GET /orders/42",
    "ok",
  )
}

describe("runtime capture static linkage", () => {
  test("links a unique parameterized HTTP route and derives static context", () => {
    const original = httpObservation()
    const request: RuntimeCaptureLinkRequest = {
      adapter: "http",
      method: "GET",
      path: "/orders/42",
    }
    const result = index().linkObservation(original, request)
    expect(result.observation.id).toBe(original.id)
    expect(result.observation.input).toEqual(original.input)
    expect(result.observation.result).toEqual(original.result)
    expect(result.observation.redactions).toEqual(original.redactions)
    expect(result.observation.steps.map((step) => [step.kind, step.linked, step.ref])).toEqual([
      ["call", true, "SYM-src/router.ts#handler"],
      ["result", true, "SYM-src/router.ts#handler"],
    ])
    expect(result.observation.steps.every((step) => step.unknown_reason === null)).toBe(true)
    expect(result.observation.unknowns).toEqual([
      "static entry-point linkage does not prove internal callable execution was observed",
    ])
    expect(validator.observation(result.observation)[1]).toBeNull()
    expect(result.link).toEqual({
      observation_id: original.id,
      ref: "SYM-src/router.ts#handler",
      entry_point_ids: ["ENTRY-http-orders-id"],
      entry_point_labels: ["GET /orders/:id"],
      component_ids: ["CMP-ORDERS"],
      component_labels: ["Orders"],
      flow_ids: ["FLOW-ORDERS"],
      lineage_path_ids: ["LIN-ORDERS"],
      boundary_crossing_ids: ["CROSS-ORDERS-READ"],
    })
    expect(original.steps[0]?.linked).toBe(false)

    const trailing = index().linkObservation(original, { ...request, path: "/orders/42/" })
    expect(trailing.observation.steps[0]?.ref).toBe("SYM-src/router.ts#handler")
    const anyMethod = index().linkObservation(original, {
      adapter: "http",
      method: "DELETE",
      path: "/health",
    })
    expect(anyMethod.observation.steps[0]?.ref).toBe("SYM-src/router.ts#health")
  })

  test("keeps unmatched and ambiguous HTTP observations explicitly unlinked", () => {
    const missing = index().linkObservation(httpObservation(), {
      adapter: "http",
      method: "GET",
      path: "/missing",
    })
    expect(missing.link).toBeNull()
    expect(missing.observation.steps.every((step) => !step.linked && step.ref === null)).toBe(true)
    expect(missing.observation.steps[0]?.unknown_reason).toBe(
      "no static http route matches GET /missing",
    )
    expect(missing.observation.unknowns).toEqual(["no static http route matches GET /missing"])
    expect(validator.observation(missing.observation)[1]).toBeNull()

    const wrongMethod = index().linkObservation(httpObservation(), {
      adapter: "http",
      method: "POST",
      path: "/orders/42",
    })
    expect(wrongMethod.link).toBeNull()
    expect(wrongMethod.observation.steps[0]?.unknown_reason).toBe(
      "no static http route matches POST /orders/42",
    )

    const ambiguous = index().linkObservation(httpObservation(), {
      adapter: "http",
      method: "GET",
      path: "/items/42",
    })
    expect(ambiguous.link).toBeNull()
    expect(ambiguous.observation.steps[0]?.unknown_reason).toBe(
      "multiple static http routes match GET /items/42: GET /items/:id, GET /items/:slug",
    )
    expect(validator.observation(ambiguous.observation)[1]).toBeNull()
  })

  test("redacts runtime-derived path and topic values in unlinked reasons", () => {
    const http = index().linkObservation(httpObservation(), {
      adapter: "http",
      method: "GET",
      path: "/missing/token=path-secret",
    })
    expect(http.observation.steps[0]?.unknown_reason).toBe(
      "no static http route matches GET /missing/[REDACTED]",
    )
    expect(JSON.stringify(http.observation)).not.toContain("path-secret")
    expect(validator.observation(http.observation)[1]).toBeNull()

    const queueObservation = observation(
      "queue",
      [
        {
          kind: "call",
          ref: null,
          linked: false,
          summary: "Queue event delivered to sandbox worker input",
          unknown_reason: "sandbox queue event delivery is not linked to a static callable",
          timing_ms: 1,
        },
      ],
      ["sandbox queue event delivery is not linked to a static callable"],
      "Event [REDACTED]",
      "unknown",
    )
    const queue = index().linkObservation(queueObservation, {
      adapter: "queue",
      topic: "orders token=topic-secret",
    })
    expect(queue.observation.steps[0]?.unknown_reason).toBe(
      "no static event handler matches topic orders [REDACTED]",
    )
    expect(JSON.stringify(queue.observation)).not.toContain("topic-secret")
    expect(validator.observation(queue.observation)[1]).toBeNull()
  })

  test("links unique CLI and queue entry surfaces and keeps unobservable work unknown", () => {
    const cli = observation(
      "cli",
      [
        {
          kind: "call",
          ref: null,
          linked: false,
          summary: "CLI input delivered to sandbox stdin (4 chars)",
          unknown_reason: "sandbox CLI stdin is not linked to a static callable",
          timing_ms: 2,
        },
        {
          kind: "unknown",
          ref: null,
          linked: false,
          summary: "Observed sandbox output after CLI input",
          unknown_reason: "sandbox CLI output is not linked to static callables",
          timing_ms: 0,
        },
      ],
      [
        "sandbox CLI execution is not linked to static callables",
        "sandbox output buffer was truncated after this input",
      ],
      "CLI input",
      "unknown",
    )
    const linkedCli = index().linkObservation(cli, {
      adapter: "cli",
      command: "bun",
      args: ["run", "src/cli.ts", "status"],
    })
    expect(linkedCli.link?.entry_point_ids).toEqual(["ENTRY-cli-status"])
    expect(linkedCli.observation.steps[0]).toMatchObject({
      linked: true,
      ref: "SYM-src/cli.ts#status",
      unknown_reason: null,
    })
    expect(linkedCli.observation.steps[1]).toMatchObject({
      linked: false,
      ref: null,
      unknown_reason: "sandbox CLI output is not linked to static callables",
    })
    expect(linkedCli.observation.unknowns).toEqual([
      "sandbox output buffer was truncated after this input",
      "static entry-point linkage does not prove internal callable execution was observed",
    ])
    expect(validator.observation(linkedCli.observation)[1]).toBeNull()

    const ambiguousCli = index().linkObservation(cli, {
      adapter: "cli",
      command: "bun",
      args: ["run", "src/cli.ts", "sync"],
    })
    expect(ambiguousCli.link).toBeNull()
    expect(ambiguousCli.observation.steps[0]?.unknown_reason).toContain(
      "multiple static CLI entry points match the declared scenario command",
    )

    const queue = observation(
      "queue",
      [
        {
          kind: "call",
          ref: null,
          linked: false,
          summary: "Queue event delivered to sandbox worker input",
          unknown_reason: "sandbox queue event delivery is not linked to a static callable",
          timing_ms: 3,
        },
      ],
      [
        "sandbox queue event delivery is not linked to a static callable",
        "sandbox queue worker handling is not observable",
      ],
      "Event orders.created",
      "unknown",
    )
    const linkedQueue = index().linkObservation(queue, {
      adapter: "queue",
      topic: "orders.created",
    })
    expect(linkedQueue.link?.entry_point_ids).toEqual(["ENTRY-queue-order"])
    expect(linkedQueue.observation.steps[0]).toMatchObject({
      linked: true,
      ref: "SYM-src/queue.ts#onOrder",
      unknown_reason: null,
    })
    expect(linkedQueue.observation.unknowns).toEqual([
      "sandbox queue worker handling is not observable",
      "static entry-point linkage does not prove internal callable execution was observed",
    ])
    expect(linkedQueue.observation.result.status).toBe("unknown")

    const missingQueue = index().linkObservation(queue, {
      adapter: "queue",
      topic: "orders.unknown",
    })
    expect(missingQueue.link).toBeNull()
    expect(missingQueue.observation.steps[0]?.unknown_reason).toBe(
      "no static event handler matches topic orders.unknown",
    )
    const ambiguousQueue = index().linkObservation(queue, {
      adapter: "queue",
      topic: "orders.duplicate",
    })
    expect(ambiguousQueue.observation.steps[0]?.unknown_reason).toContain(
      "multiple static event handlers match topic orders.duplicate",
    )
  })

  test("derives observation links deterministically and matches the bound snapshot", () => {
    const source = index()
    expect(source.matchesSnapshot("SNAP-1")).toBe(true)
    expect(source.matchesSnapshot("SNAP-2")).toBe(false)
    const linked = source.linkObservation(httpObservation(), {
      adapter: "http",
      method: "GET",
      path: "/orders/42",
    })
    const first = source.observationLinks([linked.observation])
    const reversed = index({ entries: [...entryPoints()].reverse() })
    const second = reversed.observationLinks([linked.observation])
    expect(first).toHaveLength(1)
    expect(second).toEqual(first)
    expect(first[0]?.component_labels).toEqual(["Orders"])
    expect(first[0]?.flow_ids).toEqual(["FLOW-ORDERS"])
  })

  test("reconciles only observations bound to the indexed snapshot", () => {
    const source = index()
    const unmatched = source.linkObservation(httpObservation(), {
      adapter: "http",
      method: "GET",
      path: "/missing",
    })
    const session: RuntimeCaptureSession = {
      id: "CAP-0123456789abcdef",
      scenario_id: "SCN-link",
      binding: {
        commit: "abc",
        snapshot_id: "SNAP-1",
        analyzer_version: "2",
        scenario_hash: "scenario",
        session_hash: "session",
      },
      status: "completed",
      observations: [unmatched.observation.id],
    }
    const findings = source.reconcile(session, [unmatched.observation])
    expect(findings).toHaveLength(1)
    expect(findings[0]?.rule_id).toBe("REV-004")
    expect(findings[0]?.scope.scenario_id).toBe("SCN-link")
    expect(findings[0]?.scope.session_id).toBe("CAP-0123456789abcdef")
    expect(findings[0]?.affected_ids).toEqual([unmatched.observation.id])
    expect(
      source.reconcile({ ...session, binding: { ...session.binding, snapshot_id: "SNAP-2" } }, [
        unmatched.observation,
      ]),
    ).toEqual([])
    const linked = source.linkObservation(httpObservation(), {
      adapter: "http",
      method: "GET",
      path: "/orders/42",
    })
    expect(source.reconcile(session, [linked.observation])).toEqual([])
  })
})
