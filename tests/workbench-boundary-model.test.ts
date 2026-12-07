import { describe, expect, test } from "bun:test"
import type {
  WorkbenchEntryPoint,
  WorkbenchFlow,
  WorkbenchSystemEdge,
  WorkbenchSystemNode,
} from "../src/workbench/types"
import { MapBoundaryModel } from "../src/workbench/web/map/scene/map-boundary-model"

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

function edge(overrides: Partial<WorkbenchSystemEdge>): WorkbenchSystemEdge {
  return {
    id: "edge:default",
    sourceId: "cmp:a",
    targetId: "cmp:b",
    type: "calls",
    label: "calls",
    resolution: "resolved",
    confidence: "observed",
    provenance: "test",
    evidence: [],
    ...overrides,
  }
}

const nodes = [
  node({ id: "SYS", label: "System", kind: "system" }),
  node({ id: "SUB", label: "Workbench", kind: "subsystem", parent_id: "SYS" }),
  node({ id: "cmp:a", label: "Alpha", parent_id: "SUB" }),
  node({ id: "cmp:b", label: "Beta", parent_id: "SUB" }),
  node({
    id: "iface:cli",
    label: "Spec framework CLI plugin interface",
    kind: "interface",
    parent_id: "cmp:a",
  }),
  node({
    id: "data:db",
    label: "Database",
    kind: "data_store",
    parent_id: "SYS",
    label_anchor: "database",
    data_access: [{ kind: "read", channel: "database", target: "query", evidence: ["SYM-1"] }],
  }),
  node({
    id: "data:fs",
    label: "Filesystem",
    kind: "data_store",
    parent_id: "SYS",
    label_anchor: "filesystem",
    data_access: [{ kind: "write", channel: "filesystem", target: "a.json", evidence: ["SYM-2"] }],
  }),
  node({
    id: "data:env",
    label: "Environment",
    kind: "data_store",
    parent_id: "SYS",
    label_anchor: "environment",
    data_access: [{ kind: "read", channel: "environment", target: "TOKEN", evidence: ["SYM-3"] }],
  }),
  node({
    id: "data:net",
    label: "Network",
    kind: "data_store",
    parent_id: "SYS",
    label_anchor: "network",
    data_access: [
      { kind: "read", channel: "network", target: "https://api.example", evidence: ["SYM-4"] },
    ],
  }),
  node({
    id: "ext:git",
    label: "Git",
    kind: "external_system",
    parent_id: "SYS",
    provenance: "analysis:external-process",
  }),
  node({
    id: "ext:opencode",
    label: "OpenCode AI plugin",
    kind: "external_system",
    parent_id: "SYS",
    provenance: "analysis:external-import",
  }),
  node({
    id: "ext:react",
    label: "React",
    kind: "external_system",
    parent_id: "SYS",
    provenance: "analysis:external-import",
  }),
]

const edges = [
  edge({
    id: "read:db",
    sourceId: "cmp:a",
    targetId: "data:db",
    type: "reads",
    evidence: [{ kind: "source", reference: "query", file: "src/db.ts", line: 12 }],
  }),
  edge({
    id: "write:db",
    sourceId: "cmp:b",
    targetId: "data:db",
    type: "writes",
    evidence: [{ kind: "source", reference: "insert", file: "src/db.ts", line: 20 }],
  }),
  edge({
    id: "write:fs",
    sourceId: "cmp:a",
    targetId: "data:fs",
    type: "writes",
    evidence: [{ kind: "source", reference: "Bun.write", file: "src/io.ts", line: 4 }],
  }),
  edge({
    id: "read:env",
    sourceId: "cmp:a",
    targetId: "data:env",
    type: "reads",
    evidence: [{ kind: "source", reference: "process.env", file: "src/env.ts", line: 2 }],
  }),
  edge({
    id: "read:net",
    sourceId: "cmp:b",
    targetId: "data:net",
    type: "reads",
    evidence: [{ kind: "source", reference: "fetch", file: "src/net.ts", line: 8 }],
  }),
  edge({
    id: "use:git",
    sourceId: "cmp:a",
    targetId: "ext:git",
    type: "uses_external",
    evidence: [{ kind: "source", reference: "spawn", file: "src/git.ts", line: 3 }],
  }),
  edge({
    id: "use:opencode",
    sourceId: "cmp:a",
    targetId: "ext:opencode",
    type: "uses_external",
    evidence: [{ kind: "source", reference: "opencode", file: "src/plugin.ts", line: 1 }],
  }),
  edge({
    id: "use:react",
    sourceId: "cmp:a",
    targetId: "ext:react",
    type: "uses_external",
    evidence: [{ kind: "source", reference: "react", file: "src/ui.tsx", line: 1 }],
  }),
]

const entryPoints: WorkbenchEntryPoint[] = [
  {
    id: "ENTRY-cli",
    node_id: "cmp:a",
    kind: "cli",
    label: "tool",
    provenance: "test",
    confidence: "observed",
    metadata: {},
  },
]

const flows: WorkbenchFlow[] = [
  {
    id: "FLOW-cli",
    entryPointId: "ENTRY-cli",
    steps: [
      {
        nodeId: "cmp:a",
        filePath: "src/cli.ts",
        line: 5,
        kind: "entry",
        resolution: "resolved",
        confidence: "observed",
      },
    ],
    sources: [],
    sinks: [],
    returns: [],
    errors: [],
    evidence: "test",
    confidence: "observed",
    unknowns: [],
    limitsReached: [],
  },
]

describe("map boundary model", () => {
  test("classifies internal, interface, and external layers", () => {
    const model = MapBoundaryModel.build({ nodes, edges, flows, entryPoints })
    expect(model.points.map((point) => point.label).sort()).toEqual([
      "Database",
      "Environment",
      "Filesystem",
      "Git",
      "Network",
      "OpenCode",
      "User / terminal",
    ])
    expect(model.points.some((point) => point.label === "React")).toBe(false)
    expect(model.interfaces).toHaveLength(1)
    expect(model.ports.some((port) => port.label === "STORAGE")).toBe(true)
    expect(model.ports.some((port) => port.label === "FILE")).toBe(true)
  })

  test("attaches exact evidence and directions to crossings", () => {
    const model = MapBoundaryModel.build({ nodes, edges, flows, entryPoints })
    const database = model.points.find((point) => point.label === "Database")
    expect(database).toBeDefined()
    const port = model.ports.find((candidate) => candidate.pointId === database?.id)
    expect(port).toBeDefined()
    expect(port?.inCount).toBe(1)
    expect(port?.outCount).toBe(1)
    const crossing = model.crossingForPort(port?.id ?? "")
    expect(crossing[0]?.evidence).toContainEqual({
      kind: "source",
      reference: "query",
      file: "src/db.ts",
      line: 12,
    })
    const rows = model.pointRows(database?.id ?? "")
    expect(rows.map((row) => row.componentLabel).sort()).toEqual(["Alpha", "Beta"])
    expect(model.crossings.every((item) => item.evidence.length > 0)).toBe(true)
  })

  test("keeps interface ports separate from external points", () => {
    const model = MapBoundaryModel.build({ nodes, edges, flows, entryPoints })
    const item = model.interfaces[0]
    expect(item).toBeDefined()
    const port = model.port(item?.portId ?? "")
    expect(port?.pointId).toBeNull()
    expect(model.point(item?.label ?? "")).toBeNull()
  })

  test("marks unresolved generic channels without inventing names", () => {
    const unresolved = node({
      id: "data:other",
      label: "External channel",
      kind: "data_store",
      parent_id: "SYS",
      label_anchor: "external",
      public_surface: ["unresolved"],
      confidence: "inferred",
    })
    const model = MapBoundaryModel.build({
      nodes: [...nodes, unresolved],
      edges: [
        ...edges,
        edge({ id: "write:other", sourceId: "cmp:a", targetId: "data:other", type: "writes" }),
      ],
      flows,
      entryPoints,
    })
    const point = model.points.find((candidate) => candidate.id === "other:external")
    expect(point).toBeDefined()
    expect(point?.label).toBe("Other I/O")
    expect(point?.unresolved).toBe(true)
  })
})
