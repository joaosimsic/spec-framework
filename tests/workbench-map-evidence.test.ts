import { describe, expect, test } from "bun:test"
import { MapReviewEvidenceModel } from "../src/workbench/web/lib/map-review-evidence"
import type {
  WorkbenchBehavior,
  WorkbenchBoundaries,
  WorkbenchLineage,
  WorkbenchSystemImplementation,
} from "../src/workbench/types"

const boundaries: WorkbenchBoundaries = {
  endpoints: [
    {
      id: "BND-env",
      kind: "configuration",
      channel: "environment",
      target: { status: "resolved", identity: "TARGET", reason: null },
      roles: ["source"],
      label: "environment TARGET",
      evidence: ["EVD-1"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "BND-fs",
      kind: "storage",
      channel: "filesystem",
      target: { status: "resolved", identity: "out.txt", reason: null },
      roles: ["sink"],
      label: "filesystem out.txt",
      evidence: ["EVD-2"],
      confidence: "inferred",
      unknowns: ["unresolved-target: out.txt"],
    },
    {
      id: "BND-other",
      kind: "network",
      channel: "http",
      target: { status: "unresolved", identity: null, reason: "dynamic" },
      roles: ["source"],
      label: "network dynamic",
      evidence: ["EVD-3"],
      confidence: "ambiguous",
      unknowns: [],
    },
  ],
  crossings: [
    {
      id: "CROSS-env",
      endpoint_id: "BND-env",
      role: "source",
      direction: "in",
      owner: { component_id: "CMP-relay", symbol_id: "SYM-relay", interface_id: null },
      operation: "read",
      resolution: "resolved",
      basis: "static-inferred",
      evidence: ["EVD-1"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "CROSS-fs",
      endpoint_id: "BND-fs",
      role: "sink",
      direction: "out",
      owner: { component_id: "CMP-relay", symbol_id: "SYM-relay", interface_id: null },
      operation: "write",
      resolution: "resolved",
      basis: "static-inferred",
      evidence: ["EVD-2"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "CROSS-missing",
      endpoint_id: "BND-missing",
      role: "source",
      direction: "in",
      owner: { component_id: "CMP-relay", symbol_id: "SYM-relay", interface_id: null },
      operation: "read",
      resolution: "unresolved",
      basis: "static-inferred",
      evidence: ["EVD-4"],
      confidence: "unknown",
      unknowns: ["missing endpoint"],
    },
    {
      id: "CROSS-other",
      endpoint_id: "BND-other",
      role: "source",
      direction: "in",
      owner: { component_id: "CMP-other", symbol_id: "SYM-other", interface_id: null },
      operation: "send",
      resolution: "unresolved",
      basis: "static-inferred",
      evidence: ["EVD-3"],
      confidence: "ambiguous",
      unknowns: [],
    },
  ],
}

const behaviors: WorkbenchBehavior[] = [
  {
    id: "BEH-relay",
    symbol_id: "SYM-relay",
    owner: "CMP-relay",
    entry_points: ["ENTRY-relay"],
    parameters: [],
    returns: [],
    throws: [],
    side_effects: [],
    data_access: [],
    external_calls: [],
    nodes: [],
    edges: [],
    tests: [],
    unknowns: [],
    confidence: "observed",
    evidence: [],
  },
]

const implementation: WorkbenchSystemImplementation = {
  files: [],
  symbols: [],
  mappings: [
    {
      id: "MAP-relay",
      conceptual_id: "CMP-relay",
      implementation_id: "SYM-relay",
      confidence: "observed",
      evidence: [],
      provenance: "test",
    },
  ],
}

const lineage: WorkbenchLineage = {
  nodes: [
    {
      id: "LN-env",
      kind: "crossing",
      ref: "CROSS-env",
      label: "source environment TARGET",
      evidence: ["EVD-1"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "LN-call",
      kind: "callable",
      ref: "BEH-relay",
      label: "relay",
      evidence: ["EVD-5"],
      confidence: "observed",
      unknowns: [],
    },
    {
      id: "LN-fs",
      kind: "crossing",
      ref: "CROSS-fs",
      label: "sink filesystem out.txt",
      evidence: ["EVD-2"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "LN-other",
      kind: "crossing",
      ref: "CROSS-other",
      label: "source network dynamic",
      evidence: ["EVD-3"],
      confidence: "ambiguous",
      unknowns: [],
    },
  ],
  paths: [
    {
      id: "LIN-cross",
      entry_point_id: "ENTRY-relay",
      source_crossing_id: "CROSS-env",
      sink_crossing_id: "CROSS-fs",
      status: "complete",
      steps: [
        { node_id: "LN-env", branch: { condition: null, case: null, edge: null }, state: null },
        { node_id: "LN-call", branch: { condition: null, case: null, edge: null }, state: null },
        { node_id: "LN-fs", branch: { condition: null, case: null, edge: null }, state: null },
      ],
      unknowns: [],
      evidence: ["CROSS-env", "CROSS-fs"],
      confidence: "inferred",
    },
    {
      id: "LIN-behavior",
      entry_point_id: "ENTRY-other",
      source_crossing_id: "CROSS-other",
      sink_crossing_id: null,
      status: "unresolved",
      steps: [
        {
          node_id: "LN-call",
          branch: { condition: 'target === ""', case: null, edge: null },
          state: null,
        },
      ],
      unknowns: [{ kind: "unresolved-call", node_id: "LN-call", detail: "handler()" }],
      evidence: ["CROSS-other"],
      confidence: "ambiguous",
    },
    {
      id: "LIN-unrelated",
      entry_point_id: "ENTRY-other",
      source_crossing_id: "CROSS-other",
      sink_crossing_id: null,
      status: "unresolved",
      steps: [
        { node_id: "LN-other", branch: { condition: null, case: null, edge: null }, state: null },
      ],
      unknowns: [],
      evidence: ["CROSS-other"],
      confidence: "ambiguous",
    },
  ],
}

describe("map review evidence", () => {
  test("projects component crossings and touching lineage paths", () => {
    const evidence = MapReviewEvidenceModel.build({
      nodeId: "CMP-relay",
      boundaries,
      lineage,
      behaviors,
      implementation,
    })
    expect(evidence.crossings.map((crossing) => [crossing.label, crossing.role])).toEqual([
      ["environment TARGET", "source"],
      ["filesystem out.txt", "sink"],
    ])
    expect(evidence.crossings[1]?.unknowns).toEqual(["Unresolved target: out.txt"])
    expect(evidence.crossings[1]?.technicalUnknowns).toEqual(["unresolved-target: out.txt"])
    expect(evidence.crossings.map((crossing) => crossing.evidenceLabel)).toEqual([
      "Static-inferred",
      "Static-inferred",
    ])
    expect(evidence.crossings[0]?.basis).toBe("static-inferred")
    expect(evidence.crossings.map((crossing) => crossing.resolutionLabel)).toEqual([
      "Resolved",
      "Resolved",
    ])
    expect(evidence.crossings.map((crossing) => crossing.resolution)).toEqual([
      "resolved",
      "resolved",
    ])
    expect(MapReviewEvidenceModel.resolutionLabel("unresolved")).toBe("Unresolved")
    expect(MapReviewEvidenceModel.resolutionLabel("mystery")).toBe("Unknown resolution")
    expect(evidence.lineagePaths.map((path) => path.id)).toEqual(["LIN-behavior", "LIN-cross"])
    const behaviorPath = evidence.lineagePaths[0]!
    expect(behaviorPath.steps[0]?.branch).toBe('if target === ""')
    expect(behaviorPath.unknowns).toEqual(["Unresolved call: handler()"])
    expect(behaviorPath.technicalUnknowns).toEqual(["unresolved-call: handler() (LN-call)"])
    const crossPath = evidence.lineagePaths[1]!
    expect(crossPath.source?.label).toBe("environment TARGET")
    expect(crossPath.sink?.label).toBe("filesystem out.txt")
    expect(crossPath.steps.map((step) => step.label)).toEqual([
      "source environment TARGET",
      "relay",
      "sink filesystem out.txt",
    ])
  })

  test("returns no evidence for an unrelated node", () => {
    expect(
      MapReviewEvidenceModel.build({
        nodeId: "CMP-none",
        boundaries,
        lineage,
        behaviors,
        implementation,
      }),
    ).toEqual({ crossings: [], lineagePaths: [] })
  })
})
