import { describe, expect, test } from "bun:test"
import { PipelineLineageModel } from "../src/workbench/web/lib/pipeline-lineage-model"
import type { WorkbenchBoundaries, WorkbenchLineage } from "../src/workbench/types"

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
  ],
}

const lineage: WorkbenchLineage = {
  nodes: [
    {
      id: "LN-cross-env",
      kind: "crossing",
      ref: "CROSS-env",
      label: "source read environment TARGET",
      evidence: ["EVD-1"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "LN-call",
      kind: "callable",
      ref: "SYM-relay",
      label: "relay",
      evidence: ["EVD-3"],
      confidence: "observed",
      unknowns: [],
    },
    {
      id: "LN-cond",
      kind: "condition",
      ref: "target.length === 0",
      label: "target.length === 0",
      evidence: ["EVD-3"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "LN-state",
      kind: "state",
      ref: "SYM-relay",
      label: "declare preferred",
      evidence: ["EVD-3"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "LN-cross-fs",
      kind: "crossing",
      ref: "CROSS-fs",
      label: "sink write filesystem out.txt",
      evidence: ["EVD-2"],
      confidence: "inferred",
      unknowns: [],
    },
    {
      id: "LN-unknown",
      kind: "unknown",
      ref: "handlers",
      label: "Unresolved call handlers",
      evidence: ["EVD-4"],
      confidence: "ambiguous",
      unknowns: ["handlers[input]"],
    },
  ],
  paths: [
    {
      id: "LIN-2",
      entry_point_id: "ENTRY-run",
      source_crossing_id: "CROSS-env",
      sink_crossing_id: null,
      status: "unresolved",
      steps: [
        {
          node_id: "LN-unknown",
          branch: { condition: null, case: null, edge: null },
          state: null,
        },
      ],
      unknowns: [{ kind: "unresolved-call", node_id: "LN-unknown", detail: "handlers[input]" }],
      evidence: ["CROSS-env"],
      confidence: "ambiguous",
    },
    {
      id: "LIN-3",
      entry_point_id: "ENTRY-run",
      source_crossing_id: "CROSS-env",
      sink_crossing_id: "CROSS-fs",
      status: "truncated",
      steps: [
        {
          node_id: "LN-call",
          branch: { condition: "target.length === 0", case: "empty", edge: "then" },
          state: { operation: "write", target: "preferred", ref: "SYM-relay" },
        },
        {
          node_id: "LN-state",
          branch: { condition: null, case: null, edge: "cutoff-limit" },
          state: null,
        },
      ],
      unknowns: [{ kind: "cutoff-limit", node_id: null, detail: "lineage step limit 40 reached" }],
      evidence: ["CROSS-env", "CROSS-fs"],
      confidence: "inferred",
    },
    {
      id: "LIN-1",
      entry_point_id: "ENTRY-run",
      source_crossing_id: "CROSS-env",
      sink_crossing_id: "CROSS-fs",
      status: "complete",
      steps: [
        {
          node_id: "LN-cross-env",
          branch: { condition: null, case: null, edge: null },
          state: null,
        },
        {
          node_id: "LN-call",
          branch: { condition: null, case: null, edge: null },
          state: null,
        },
        {
          node_id: "LN-cond",
          branch: { condition: "target.length === 0", case: null, edge: null },
          state: null,
        },
        {
          node_id: "LN-state",
          branch: { condition: null, case: null, edge: null },
          state: { operation: "declare", target: "preferred", ref: "SYM-relay" },
        },
        {
          node_id: "LN-cross-fs",
          branch: { condition: null, case: null, edge: null },
          state: null,
        },
      ],
      unknowns: [],
      evidence: ["CROSS-env", "CROSS-fs"],
      confidence: "inferred",
    },
  ],
}

describe("pipeline lineage model", () => {
  test("projects source-to-sink paths with branch, state, and unknowns", () => {
    const paths = PipelineLineageModel.build(lineage, boundaries, "ENTRY-run")
    expect(paths.map((path) => path.id)).toEqual(["LIN-1", "LIN-2", "LIN-3"])
    const complete = paths[0]!
    expect(complete.status).toBe("complete")
    expect(complete.source).toEqual({
      id: "BND-env",
      label: "environment TARGET",
      channel: "environment",
      target: "TARGET",
      role: "source",
    })
    expect(complete.sink).toEqual({
      id: "BND-fs",
      label: "filesystem out.txt",
      channel: "filesystem",
      target: "out.txt",
      role: "sink",
    })
    expect(complete.steps.map((step) => [step.label, step.kind, step.branch, step.state])).toEqual([
      ["source read environment TARGET", "crossing", null, null],
      ["relay", "callable", null, null],
      ["target.length === 0", "condition", "if target.length === 0", null],
      ["declare preferred", "state", null, "declare preferred"],
      ["sink write filesystem out.txt", "crossing", null, null],
    ])
    expect(complete.unknowns).toEqual([])
    expect(complete.evidenceLabel).toBe("Static-inferred")
    const unresolved = paths[1]!
    expect(unresolved.status).toBe("unresolved")
    expect(unresolved.confidence).toBe("ambiguous")
    expect(unresolved.evidenceLabel).toBe("Static-inferred")
    expect(unresolved.sink).toBeNull()
    expect(unresolved.steps[0]?.label).toBe("Unresolved call handlers")
    expect(unresolved.unknowns).toEqual(["Unresolved call: handlers[input]"])
    expect(unresolved.technicalUnknowns).toEqual(["unresolved-call: handlers[input] (LN-unknown)"])
    expect(complete.steps[1]?.ref).toBe("SYM-relay")
    expect(complete.steps[0]?.ref).toBe("CROSS-env")
    expect(complete.steps.map((step) => step.kindLabel)).toEqual([
      "Crossing",
      "Callable",
      "Condition",
      "State",
      "Crossing",
    ])
    expect(complete.steps.map((step) => step.nodeId)).toEqual([
      "LN-cross-env",
      "LN-call",
      "LN-cond",
      "LN-state",
      "LN-cross-fs",
    ])
  })

  test("presents every branch value and state on a truncated path with cutoff unknowns", () => {
    const paths = PipelineLineageModel.build(lineage, boundaries, "ENTRY-run")
    const truncated = paths.find((path) => path.id === "LIN-3")!

    expect(truncated.status).toBe("truncated")
    expect(PipelineLineageModel.statusLabel(truncated.status)).toBe("Truncated path")
    expect(truncated.steps.map((step) => [step.branch, step.state])).toEqual([
      ["if target.length === 0 · case empty · edge then", "write preferred"],
      ["limit reached", null],
    ])
    expect(truncated.steps[0]?.ref).toBe("SYM-relay")
    expect(truncated.unknowns).toEqual(["lineage step limit 40 reached"])
    expect(truncated.technicalUnknowns).toEqual(["cutoff-limit: lineage step limit 40 reached"])
    expect(truncated.source?.target).toBe("TARGET")
    expect(truncated.sink?.target).toBe("out.txt")
  })

  test("labels steps with missing lineage nodes without leaking node ids", () => {
    const missingLineage: WorkbenchLineage = {
      nodes: [],
      paths: [
        {
          id: "LIN-missing",
          entry_point_id: "ENTRY-run",
          source_crossing_id: "CROSS-env",
          sink_crossing_id: null,
          status: "unresolved",
          steps: [
            {
              node_id: "LN-missing-step",
              branch: { condition: null, case: null, edge: null },
              state: null,
            },
          ],
          unknowns: [{ kind: "unresolved-target", node_id: "LN-missing-step", detail: "target()" }],
          evidence: ["CROSS-env"],
          confidence: "ambiguous",
        },
      ],
    }
    const paths = PipelineLineageModel.build(missingLineage, boundaries, "ENTRY-run")

    expect(paths[0]?.steps[0]?.label).toBe("Unknown step")
    expect(paths[0]?.steps[0]?.kindLabel).toBe("Unknown step")
    expect(paths[0]?.steps[0]?.nodeId).toBe("LN-missing-step")
    expect(paths[0]?.unknowns).toEqual(["Unresolved target: target()"])
    expect(paths[0]?.technicalUnknowns).toEqual(["unresolved-target: target() (LN-missing-step)"])
    expect(PipelineLineageModel.kindLabel("loop")).toBe("Loop")
    expect(PipelineLineageModel.kindLabel("endpoint")).toBe("Source or sink")
    expect(PipelineLineageModel.kindLabel("mystery")).toBe("Step")
  })

  test("filters by entry point and labels path status", () => {
    expect(PipelineLineageModel.build(lineage, boundaries, "ENTRY-other")).toEqual([])
    expect(PipelineLineageModel.statusLabel("complete")).toBe("Complete path")
    expect(PipelineLineageModel.statusLabel("unresolved")).toBe("Unresolved path")
    expect(PipelineLineageModel.statusLabel("truncated")).toBe("Truncated path")
    expect(PipelineLineageModel.statusLabel("other")).toBe("Unknown path")
  })
})
