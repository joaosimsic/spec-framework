import { describe, expect, test } from "bun:test"
import type {
  WorkbenchBehavior,
  WorkbenchCaptureObservationLink,
  WorkbenchCaptureScenario,
  WorkbenchCaptureSessionSummary,
  WorkbenchFinding,
  WorkbenchFlow,
  WorkbenchSnapshotSummary,
  WorkbenchSystemImplementation,
  WorkbenchTargetDesign,
} from "../src/workbench/types"
import { BehaviorOutlinePresentation } from "../src/workbench/web/lib/behavior-outline-presentation"
import { ComparisonPresentation } from "../src/workbench/web/lib/comparison-presentation"
import { HumanLabel } from "../src/workbench/web/lib/human-label"
import { PipelineModel } from "../src/workbench/web/lib/pipeline-model"
import { ReviewPresentation } from "../src/workbench/web/lib/review-presentation"
import { RunModel } from "../src/workbench/web/lib/run-model"

const INTERNAL_ID_PATTERN =
  /\b(?:SYS|SUB|CMP|SYM|BEH|FIND|EVD|OBS|CAP|SCN|LN|CROSS|BND|SNAP|FLOW|ENTRY|LIN|MAP|PROP|GAP|REV|ARC|HYP)-/
const RAW_TOKEN_PATTERN =
  /analysis:|typescript:|package\.json#|analyzer_version|(?:^|[\s:(])(?:inferred|ambiguous|deterministic|ai_hypothesis|static-inferred)(?=$|[\s:),.])|unresolved-call:|unresolved-target:|unresolved-branch:|cutoff-limit:/

function expectPrimaryClean(value: string): void {
  expect(value).not.toMatch(INTERNAL_ID_PATTERN)
  expect(value).not.toMatch(RAW_TOKEN_PATTERN)
}

function sourceAnchor() {
  return { file: "src/orders.ts", start_line: 1, start_column: 1, end_line: 1, end_column: 10 }
}

function behaviorExpression(textValue: string) {
  return {
    text: textValue,
    anchor: sourceAnchor(),
    fingerprint: `fp-${textValue}`,
    redacted: false,
  }
}

function behavior(): WorkbenchBehavior {
  const behaviorId = "BEH-SYM-src/orders.ts#repeatOrder"
  return {
    id: behaviorId,
    symbol_id: "SYM-src/orders.ts#repeatOrder",
    owner: "CMP-orders",
    entry_points: ["ENTRY-cli-src/cli.ts#repeat"],
    parameters: [
      { name: "orderId", type: "string", optional: false, rest: false, default_value: null },
    ],
    returns: [behaviorExpression("order")],
    throws: [],
    side_effects: [behaviorExpression("order.count")],
    data_access: [{ kind: "read", channel: "database", target: "Orders", evidence: [] }],
    external_calls: ["console.log"],
    nodes: [
      { id: `${behaviorId}#0`, kind: "entry", text: null, anchor: sourceAnchor() },
      {
        id: `${behaviorId}#1`,
        kind: "call",
        text: behaviorExpression("checkStock()"),
        anchor: sourceAnchor(),
        callee_id: "SYM-src/stock.ts#checkStock",
      },
      {
        id: `${behaviorId}#10`,
        kind: "if",
        text: behaviorExpression("count > 2"),
        anchor: sourceAnchor(),
      },
      { id: `${behaviorId}#2`, kind: "exit", text: null, anchor: sourceAnchor() },
    ],
    edges: [
      { source_id: `${behaviorId}#0`, target_id: `${behaviorId}#1`, label: null },
      { source_id: `${behaviorId}#1`, target_id: `${behaviorId}#10`, label: "again" },
      { source_id: `${behaviorId}#10`, target_id: `${behaviorId}#99`, label: "missing" },
    ],
    tests: [],
    unknowns: ["stock service may be unavailable"],
    confidence: "inferred",
    evidence: ["EVD-1"],
  }
}

function finding(overrides: Partial<WorkbenchFinding>): WorkbenchFinding {
  return {
    id: "FIND-1",
    rule_id: "ARC-001",
    category: "logic_inefficiency",
    family: "deterministic",
    title: "Finding",
    severity: "error",
    status: "open",
    annotation: null,
    scope: {
      entry_point_id: null,
      component_id: null,
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: null,
      session_id: null,
    },
    affected_ids: [],
    evidence: [],
    explanation: "Explanation.",
    recommendation: "Suggestion.",
    confidence: "inferred",
    unknowns: [],
    comparative: null,
    ...overrides,
  }
}

function scenario(overrides: Partial<WorkbenchCaptureScenario> = {}): WorkbenchCaptureScenario {
  return {
    id: "SCN-alpha",
    name: "Alpha service",
    kind: "start",
    command: "bun",
    args: ["run", "server"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "log", target: "READY", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["cli"],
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

describe("primary surface identity hygiene", () => {
  test("humanizes ids and unknown tokens for primary labels", () => {
    expect(HumanLabel.fromId("SYM-src/orders.ts#repeatOrder", "Behavior")).toBe("repeatOrder")
    expect(HumanLabel.fromId("CMP-orders", "Unknown element")).toBe("orders")
    expect(HumanLabel.fromId("BEH-SYM-src/orders.ts#repeatOrder#3", "Unknown step")).toBe(
      "repeatOrder",
    )
    expect(HumanLabel.fromId("BEH-#3", "Unknown step")).toBe("Unknown step")
    expect(HumanLabel.unknown("unresolved-branch: flag()")).toBe("Unresolved branch: flag()")
    expect(HumanLabel.unknown("cutoff-limit: depth limit reached")).toBe("depth limit reached")
    expect(HumanLabel.unknown("traversal limit reached: max_depth")).toBe("Depth limit reached")
    expect(HumanLabel.unknown("traversal limit reached: max_steps")).toBe("Step limit reached")
    expect(HumanLabel.unknown("unknown: handler()")).toBe("Unknown: handler()")
    expect(HumanLabel.limit("max_paths")).toBe("Path limit reached")
    expect(HumanLabel.limit("some_limit")).toBe("some limit")
    expect(HumanLabel.unknown("plain unknown text")).toBe("plain unknown text")
  })

  test("shows a human behavior label and outline in the dossier primary surface", () => {
    const contract = behavior()
    contract.unknowns = ["unresolved-call: stock()", "cutoff-limit: depth limit reached"]
    const label = BehaviorOutlinePresentation.label(contract)
    const outline = BehaviorOutlinePresentation.outline(contract)

    expect(label).toBe("repeatOrder")
    expect(outline).toBe(
      [
        "repeatOrder(orderId: string)",
        "- call: checkStock() -> checkStock",
        "- if: count > 2",
        '- when next: entry -> call "checkStock()"',
        '- when again: call "checkStock()" -> if "count > 2"',
        '- when missing: if "count > 2" -> Unknown step',
        "- returns: order",
        "- changes state: order.count",
        "- reads database: Orders",
        "- external: console.log",
        "- unknown: Unresolved call: stock()",
        "- unknown: depth limit reached",
      ].join("\n"),
    )
    expectPrimaryClean(`${label}\n${outline}`)

    const rawOutline = BehaviorOutlinePresentation.rawOutline(contract)
    expect(rawOutline).toContain("SYM-src/orders.ts#repeatOrder")
    expect(rawOutline).toContain("BEH-SYM-src/orders.ts#repeatOrder#1")
    expect(rawOutline).toContain("SYM-src/stock.ts#checkStock")
    expect(rawOutline).toContain("BEH-SYM-src/orders.ts#repeatOrder#99")
    expect(BehaviorOutlinePresentation.technicalDetails(contract)).toEqual([
      { label: "Behavior", value: "BEH-SYM-src/orders.ts#repeatOrder" },
      { label: "Symbol", value: "SYM-src/orders.ts#repeatOrder" },
      { label: "Owner", value: "CMP-orders" },
      { label: "Confidence", value: "inferred" },
    ])
  })

  test("keeps finding evidence references and raw unknowns behind technical details", () => {
    const multiEvidence = finding({
      evidence: [
        {
          ref: "BEH-SYM-src/a.ts#repeat",
          anchor: { file: "src/a.ts", line: 4 },
          note: "first duplicate",
        },
        { ref: "CMP-orders", anchor: null, note: "owning component" },
        { ref: "OBS-0123456789abcdef", anchor: null, note: "" },
        { ref: null, anchor: null, note: "note only evidence" },
      ],
      unknowns: [
        "unresolved-call: handlers[input]",
        "cutoff-limit: depth limit reached",
        "plain unknown",
      ],
    })

    const primaryRows = ReviewPresentation.findingPrimaryEvidence(multiEvidence)
    expect(primaryRows.map((row) => row.location)).toEqual(["src/a.ts:4", null, null])
    expect(primaryRows.map((row) => row.reference)).toEqual([null, null, null])
    expect(primaryRows.map((row) => row.detail)).toEqual([
      "src/a.ts:4 — first duplicate",
      "owning component",
      "note only evidence",
    ])
    expectPrimaryClean(primaryRows.map((row) => row.detail).join(" "))

    const technicalRows = ReviewPresentation.findingEvidence(multiEvidence)
    expect(technicalRows.map((row) => row.detail)).toEqual([
      "src/a.ts:4 — BEH-SYM-src/a.ts#repeat — first duplicate",
      "CMP-orders — owning component",
      "OBS-0123456789abcdef",
      "note only evidence",
    ])

    expect(ReviewPresentation.findingUnknowns(multiEvidence)).toEqual([
      "Unresolved call: handlers[input]",
      "depth limit reached",
      "plain unknown",
    ])
    expect(multiEvidence.unknowns).toEqual([
      "unresolved-call: handlers[input]",
      "cutoff-limit: depth limit reached",
      "plain unknown",
    ])

    const design: WorkbenchTargetDesign = {
      version: 1,
      name: "sample",
      elements: [],
      relations: [],
    }
    const refOnly = finding({
      evidence: [{ ref: "CMP-orders", anchor: null, note: "owning component" }],
    })
    const queueRows = ReviewPresentation.rows(
      { proposals: [], gaps: [], findings: [refOnly] },
      [],
      design,
    )
    expect(queueRows[0]?.subtitle).toBe("Static-inferred · error")
    expectPrimaryClean(queueRows[0]?.subtitle ?? "")
  })

  test("humanizes pipeline fallbacks without leaking flow or symbol ids", () => {
    const implementation: WorkbenchSystemImplementation = {
      files: [],
      symbols: [],
      mappings: [],
    }
    const ghostFlow: WorkbenchFlow = {
      id: "FLOW-ENTRY-empty",
      entryPointId: "ENTRY-",
      steps: [
        {
          nodeId: "SYM-src/ghost.ts#buildThing",
          filePath: "src/ghost.ts",
          line: 3,
          resolution: "resolved",
          confidence: "observed",
          kind: "call",
        },
      ],
      paths: [],
      sources: [],
      sinks: [],
      returns: [],
      errors: [],
      evidence: "static",
      confidence: "inferred",
      unknowns: ["traversal limit reached: max_depth", "src/ghost.ts:buildThing (call)"],
      limitsReached: ["max_depth", "max_steps"],
    }
    const analyzedFlow: WorkbenchFlow = {
      ...ghostFlow,
      id: "FLOW-ENTRY-cli-src/cli.ts#analyze",
      entryPointId: "ENTRY-cli-src/cli.ts#analyze",
    }

    const items = PipelineModel.build([ghostFlow, analyzedFlow], [], implementation, [])
    const ghostItem = items.find((item) => item.entryPointId === "ENTRY-")
    expect(ghostItem?.label).toBe("Untitled pipeline")
    expect(ghostItem?.steps[0]?.label).toBe("buildThing")
    expect(ghostItem?.steps[0]?.symbolId).toBe("SYM-src/ghost.ts#buildThing")
    expect(items.find((item) => item.entryPointId === "ENTRY-cli-src/cli.ts#analyze")?.label).toBe(
      "analyze",
    )
    expectPrimaryClean([ghostItem?.label ?? "", ghostItem?.steps[0]?.label ?? ""].join(" "))
    expect(ghostItem?.unknowns).toEqual(["Depth limit reached", "src/ghost.ts:buildThing (call)"])
    expect(ghostItem?.limits).toEqual(["max_depth", "max_steps"])
    expectPrimaryClean(
      [...(ghostItem?.unknowns ?? []), ...(ghostItem?.limits.map(HumanLabel.limit) ?? [])].join(
        " ",
      ),
    )
  })

  test("keeps run session, scenario, and snapshot labels human on primary surfaces", () => {
    const alpha = scenario()
    const capturedSession = session()
    const link: WorkbenchCaptureObservationLink = {
      observation_id: "OBS-1",
      ref: "SYM-1",
      entry_point_ids: ["ENTRY-1"],
      entry_point_labels: ["GET /orders"],
      component_ids: ["CMP-1"],
      component_labels: ["Orders"],
      flow_ids: [],
      lineage_path_ids: [],
      boundary_crossing_ids: [],
    }
    const primaryText = [
      RunModel.sessionTitle(capturedSession, [alpha]),
      RunModel.sessionSubtitle(capturedSession),
      RunModel.stepKindLabel("sink_crossing"),
      RunModel.stepKindLabel("weird"),
      RunModel.confidenceLabel("observed"),
      RunModel.unknownLabel("unresolved-call: handlers[input]"),
      ...RunModel.linkLabels(link),
    ].join(" ")

    expect(primaryText).toBe(
      "Alpha service Active · 2 observations Sink crossing Unknown Observed Unresolved call: handlers[input] GET /orders Orders",
    )
    expectPrimaryClean(primaryText)
    expect(capturedSession.id).toBe("CAP-0123456789abcdef")
    expect(alpha.id).toBe("SCN-alpha")

    const snapshot: WorkbenchSnapshotSummary = {
      id: "SNAP-0123456789abcdef0123456789abcdef",
      project_id: "PROJ-1",
      run_id: "RUN-1",
      commit: "abcdef1234567890",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "2",
      schema_version: 3,
      rule_version: "1",
      prompt_version: "1",
      model_version: "none",
      fingerprint: "fixture",
      node_count: 1,
      edge_count: 0,
      flow_count: 0,
      finding_count: 0,
      created_at: "2026-01-01T00:00:00.000Z",
    }
    const snapshotLabel = ComparisonPresentation.snapshotLabel(snapshot)
    expect(snapshotLabel).toBe("abcdef1")
    expect(snapshotLabel).not.toContain("SNAP-")
    expect(snapshotLabel).not.toContain("abcdef1234567890")
  })
})
