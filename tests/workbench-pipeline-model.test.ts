import { describe, expect, test } from "bun:test"
import type {
  WorkbenchEntryPoint,
  WorkbenchFlow,
  WorkbenchSystemImplementation,
  WorkbenchSystemNode,
} from "../src/workbench/types"
import { PipelineModel } from "../src/workbench/web/lib/pipeline-model"

function node(overrides: Partial<WorkbenchSystemNode>): WorkbenchSystemNode {
  return {
    id: "node:default",
    label: "Default",
    kind: "component",
    kind_label: "Component",
    parent_id: null,
    child_count: 0,
    confidence: "observed",
    provenance: "test",
    source: "observed",
    file_path: null,
    start_line: null,
    end_line: null,
    signature: null,
    visibility: null,
    exported: null,
    entry_point_kind: null,
    mapping_source: null,
    label_role: null,
    label_anchor: null,
    label_evidence: [],
    summary: null,
    entry_points: [],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
    hypothesis: null,
    ...overrides,
  }
}

const flows: WorkbenchFlow[] = [
  {
    id: "FLOW-ENTRY-cli-src/cli.ts#analyze",
    entryPointId: "ENTRY-cli-src/cli.ts#analyze",
    steps: [
      {
        nodeId: "SYM-analyze",
        filePath: "src/cli.ts",
        line: 79,
        resolution: "resolved",
        confidence: "observed",
        kind: "entry",
      },
      {
        nodeId: "SYM-build",
        filePath: "src/architecture/builder.ts",
        line: 40,
        resolution: "resolved",
        confidence: "observed",
        kind: "call",
      },
    ],
    paths: [
      {
        id: "ENTRY-cli-src/cli.ts#analyze#path-1",
        steps: [
          {
            nodeId: "SYM-analyze",
            filePath: "src/cli.ts",
            line: 79,
            resolution: "resolved",
            confidence: "observed",
            kind: "entry",
          },
        ],
      },
      {
        id: "ENTRY-cli-src/cli.ts#analyze#path-2",
        steps: [
          {
            nodeId: "SYM-analyze",
            filePath: "src/cli.ts",
            line: 79,
            resolution: "resolved",
            confidence: "observed",
            kind: "entry",
          },
          {
            nodeId: "SYM-build",
            filePath: "src/architecture/builder.ts",
            line: 40,
            resolution: "resolved",
            confidence: "observed",
            kind: "call",
          },
        ],
      },
    ],
    sources: [
      { nodeId: "SYM-analyze", channel: "filesystem", source: "Bun.file", line: 26 },
      { nodeId: "SYM-analyze", channel: "environment", source: "process.env", line: 15 },
    ],
    sinks: [
      { nodeId: "SYM-analyze", channel: "standard_stream", source: "console.log", line: 106 },
    ],
    returns: [],
    errors: [],
    evidence: "static",
    confidence: "inferred",
    unknowns: ["src/cli.ts:missing (unresolved)"],
    limitsReached: ["branch"],
  },
  {
    id: "FLOW-ENTRY-http-src/router.ts#GET:/api/source",
    entryPointId: "ENTRY-http-src/router.ts#GET:/api/source",
    steps: [
      {
        nodeId: "SYM-source",
        filePath: "src/router.ts",
        line: 20,
        resolution: "resolved",
        confidence: "observed",
        kind: "entry",
      },
    ],
    sources: [],
    sinks: [],
    returns: [],
    errors: [],
    evidence: "static",
    confidence: "inferred",
    unknowns: [],
    limitsReached: [],
  },
]

const entryPoints: WorkbenchEntryPoint[] = [
  {
    id: "ENTRY-cli-src/cli.ts#analyze",
    node_id: "SYM-analyze",
    kind: "cli",
    label: "analyze",
    provenance: "test",
    confidence: "observed",
    metadata: { path: "src/cli.ts" },
  },
  {
    id: "ENTRY-http-src/router.ts#GET:/api/source",
    node_id: "SYM-source",
    kind: "http_route",
    label: "GET /api/source",
    provenance: "test",
    confidence: "observed",
    metadata: { path: "src/router.ts", method: "GET", route: "/api/source" },
  },
]

const implementation: WorkbenchSystemImplementation = {
  files: [],
  symbols: [
    node({ id: "SYM-analyze", label: "commandAnalyze", kind: "function", file_path: "src/cli.ts" }),
    node({
      id: "SYM-build",
      label: "build",
      kind: "function",
      file_path: "src/architecture/builder.ts",
    }),
    node({ id: "SYM-source", label: "source", kind: "function", file_path: "src/router.ts" }),
  ],
  mappings: [
    {
      id: "map:1",
      conceptual_id: "CMP-cli",
      implementation_id: "SYM-analyze",
      confidence: "observed",
      evidence: [],
      provenance: "test",
    },
    {
      id: "map:2",
      conceptual_id: "CMP-arch",
      implementation_id: "SYM-build",
      confidence: "observed",
      evidence: [],
      provenance: "test",
    },
    {
      id: "map:3",
      conceptual_id: "CMP-http",
      implementation_id: "SYM-source",
      confidence: "observed",
      evidence: [],
      provenance: "test",
    },
  ],
}

const graphNodes = [
  node({ id: "CMP-cli", label: "CLI", summary: "Runs commands." }),
  node({ id: "CMP-arch", label: "Architecture", summary: "Builds the model." }),
  node({ id: "CMP-http", label: "HTTP", summary: "Serves requests.", kind: "component" }),
]

describe("pipeline model", () => {
  test("builds capabilities, channel groups, and entry labels", () => {
    const items = PipelineModel.build(flows, entryPoints, implementation, graphNodes)
    const analyze = items.find((item) => item.label === "analyze")
    expect(analyze?.kindLabel).toBe("CLI")
    expect(analyze?.steps.map((step) => step.label)).toEqual(["CLI", "Architecture"])
    expect(analyze?.capabilityCount).toBe(2)
    expect(analyze?.pathCount).toBe(2)
    expect(analyze?.inputs.map((group) => group.label).sort()).toEqual([
      "Environment",
      "Filesystem",
    ])
    expect(analyze?.outputs[0]?.label).toBe("Standard stream")
    expect(analyze?.sourcePath).toBe("src/cli.ts")
  })

  test("retains bounded path alternatives with resolved labels and node ids in order", () => {
    const items = PipelineModel.build(flows, entryPoints, implementation, graphNodes)
    const analyze = items.find((item) => item.label === "analyze")

    expect(analyze?.paths).toEqual([
      { id: "ENTRY-cli-src/cli.ts#analyze#path-1", steps: [{ label: "CLI", nodeId: "CMP-cli" }] },
      {
        id: "ENTRY-cli-src/cli.ts#analyze#path-2",
        steps: [
          { label: "CLI", nodeId: "CMP-cli" },
          { label: "Architecture", nodeId: "CMP-arch" },
        ],
      },
    ])
    expect(analyze?.steps.map((step) => step.label)).toEqual(["CLI", "Architecture"])
  })

  test("keeps primary chain behavior for flows without paths", () => {
    const items = PipelineModel.build(flows, entryPoints, implementation, graphNodes)
    const http = items.find((item) => item.label === "GET /api/source")

    expect(http?.paths).toEqual([])
    expect(http?.pathCount).toBe(1)
    expect(http?.steps.map((step) => step.label)).toEqual(["HTTP"])
  })

  test("matches pipeline steps by exact node ref without guessing", () => {
    const items = PipelineModel.build(flows, entryPoints, implementation, graphNodes)
    const analyze = items.find((item) => item.label === "analyze")!
    const firstStep = analyze.steps[0]!

    expect(firstStep.symbolId).toBe("SYM-analyze")
    expect(firstStep.nodeId).toBe("CMP-cli")
    expect(PipelineModel.stepByNodeRef(analyze, "CMP-cli")?.id).toBe(firstStep.id)
    expect(PipelineModel.stepByNodeRef(analyze, "SYM-analyze")?.id).toBe(firstStep.id)
    expect(PipelineModel.stepByNodeRef(analyze, "SYM-source")).toBeNull()
    expect(PipelineModel.stepByNodeRef(analyze, null)).toBeNull()
  })

  test("classifies event-handler flows without a resolved entry point", () => {
    const eventFlow: WorkbenchFlow = {
      id: "FLOW-ENTRY-event_handler-src/events.ts#orders.created:onOrderCreated",
      entryPointId: "ENTRY-event_handler-src/events.ts#orders.created:onOrderCreated",
      steps: [],
      sources: [],
      sinks: [],
      returns: [],
      errors: [],
      evidence: "static",
      confidence: "inferred",
      unknowns: [],
      limitsReached: [],
    }
    const items = PipelineModel.build([eventFlow], [], implementation, graphNodes)
    expect(items[0]?.kind).toBe("event_handler")
    expect(items[0]?.kindLabel).toBe("Event handler")
    expect(PipelineModel.grouped(items).map((group) => group.key)).toEqual(["event_handler"])
  })

  test("groups, searches, and resolves items", () => {
    const items = PipelineModel.build(flows, entryPoints, implementation, graphNodes)
    const groups = PipelineModel.grouped(items)
    expect(groups.map((group) => group.label)).toEqual(["CLI", "HTTP"])
    expect(PipelineModel.filter(items, "architecture")).toHaveLength(1)
    expect(PipelineModel.resolve(items, "missing")?.label).toBe("analyze")
    expect(PipelineModel.sourceTarget(items[0]!, null)?.line).toBe(79)
  })
})
