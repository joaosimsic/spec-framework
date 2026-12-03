import { describe, expect, test } from "bun:test"
import type {
  WorkbenchDesignProposal,
  WorkbenchFinding,
  WorkbenchSystemEdge,
  WorkbenchSystemImplementation,
  WorkbenchSystemNode,
  WorkbenchTargetDesign,
} from "../src/workbench/types"
import type { GapFinding } from "../src/gap"
import { JsonLineDiff } from "../src/workbench/web/lib/json-diff"
import { CodeHighlighter } from "../src/workbench/web/lib/code-highlighter"
import { MapFocus } from "../src/workbench/web/lib/map-focus"
import { MapGraphFilter } from "../src/workbench/web/lib/map-filter"
import { MapTreeModel } from "../src/workbench/web/lib/map-tree"
import { MapCanvasGraph } from "../src/workbench/web/map/MapCanvas"
import { NodeImplementation } from "../src/workbench/web/lib/node-implementation"
import { ReviewPresentation, ReviewQueueModel } from "../src/workbench/web/lib/review"
import { WorkbenchNavigation } from "../src/workbench/web/state/navigation"
import { WorkbenchStaleness } from "../src/workbench/staleness"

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
    sourceId: "system",
    targetId: "component",
    type: "contains",
    label: "contains",
    resolution: "static",
    confidence: "observed",
    provenance: "test",
    ...overrides,
  }
}

function proposal(overrides: Partial<WorkbenchDesignProposal>): WorkbenchDesignProposal {
  return {
    id: "PROP-1",
    operation: { kind: "remove_element", element_id: "element:old" },
    rationale: "Remove the old element.",
    status: "pending",
    created_at: "2026-11-30T00:00:00Z",
    decided_at: null,
    ...overrides,
  }
}

function finding(overrides: Partial<WorkbenchFinding>): WorkbenchFinding {
  return {
    id: "FIND-1",
    ruleId: "ARC-001",
    family: "deterministic",
    title: "Finding",
    severity: "error",
    status: "open",
    affectedElements: [],
    evidence: [],
    explanation: "Explanation.",
    recommendation: "Suggestion.",
    confidence: 1,
    ...overrides,
  }
}

function gap(overrides: Partial<GapFinding>): GapFinding {
  return {
    id: "GAP-1",
    kind: "unplanned_behavior",
    statement: "The code shows Navigator, but the design does not give it a place.",
    target_element_id: null,
    derived_element_id: "node:navigator",
    ...overrides,
  }
}

const nodes = [
  node({ id: "system", label: "System", kind: "system", child_count: 1 }),
  node({ id: "component", label: "Workbench", parent_id: "system" }),
  node({ id: "node:navigator", label: "Navigator", kind: "component", parent_id: "component" }),
  node({ id: "external", label: "Git", kind: "external_system" }),
]

const edges = [
  edge({ id: "contains-system", sourceId: "system", targetId: "component" }),
  edge({ id: "contains-component", sourceId: "component", targetId: "node:navigator" }),
  edge({ id: "calls", sourceId: "component", targetId: "external", type: "calls", label: "calls" }),
]

const design: WorkbenchTargetDesign = {
  version: 1,
  name: "sample",
  elements: [
    {
      id: "element:workbench",
      name: "Workbench",
      kind: "component",
      parent_id: null,
      responsibility: "Shows the architecture.",
      notes: "",
      anchors: ["workbench"],
    },
  ],
  relations: [],
}

describe("workbench surface navigation", () => {
  test("moves between map, node, and source while preserving selection", () => {
    const map = WorkbenchNavigation.initialMap()
    const selected = WorkbenchNavigation.selectNode(map, "component")
    const detail = WorkbenchNavigation.openNode(selected, "component")
    const source = WorkbenchNavigation.openSource(detail, "component", "src/a.ts", 12)
    const nodeAgain = WorkbenchNavigation.back(source)

    expect(detail).toEqual({ kind: "node", selectedId: "component" })
    expect(source).toEqual({
      kind: "source",
      selectedId: "component",
      path: "src/a.ts",
      line: 12,
    })
    expect(nodeAgain).toEqual({ kind: "node", selectedId: "component" })
    expect(WorkbenchNavigation.back(nodeAgain)).toEqual({ kind: "map", selectedId: "component" })
  })
})

describe("snapshot staleness", () => {
  test("only reports workspace changes after the snapshot", () => {
    expect(
      WorkbenchStaleness.isStale({ commit: "aaa", dirty: false }, { commit: "aaa", clean: true }),
    ).toBe(false)
    expect(
      WorkbenchStaleness.isStale({ commit: "aaa", dirty: false }, { commit: "bbb", clean: true }),
    ).toBe(true)
    expect(
      WorkbenchStaleness.isStale({ commit: "aaa", dirty: false }, { commit: "aaa", clean: false }),
    ).toBe(true)
    expect(
      WorkbenchStaleness.isStale({ commit: "aaa", dirty: true }, { commit: "aaa", clean: false }),
    ).toBe(false)
    expect(
      WorkbenchStaleness.isStale({ commit: "aaa", dirty: true }, { commit: "aaa", clean: true }),
    ).toBe(true)
  })
})

describe("map models", () => {
  test("flattens architecture, searches, and lists repository files", () => {
    const expanded = new Set(["system", "component"])
    const rows = MapTreeModel.architectureRows(nodes, expanded, "")
    expect(rows.map((row) => row.node.id)).toEqual([
      "system",
      "component",
      "node:navigator",
      "external",
    ])
    expect(MapTreeModel.architectureRows(nodes, expanded, "navigator")).toHaveLength(1)
    expect(MapTreeModel.ancestors(nodes, "node:navigator")).toEqual(["component", "system"])
    const file = node({ id: "file:a", label: "src/a.ts", kind: "file", file_path: "src/a.ts" })
    expect(MapTreeModel.repositoryRows([file], "a.ts")).toHaveLength(1)
  })

  test("filters graph kinds and focuses a selected node", () => {
    const visibleKinds = MapGraphFilter.initial()
    expect(visibleKinds.has("system")).toBe(false)
    expect(visibleKinds.has("subsystem")).toBe(false)
    expect(visibleKinds.has("component")).toBe(true)
    expect(visibleKinds.has("external_system")).toBe(false)
    expect(visibleKinds.has("interface")).toBe(false)
    expect(visibleKinds.has("data_store")).toBe(false)
    const filtered = MapGraphFilter.filter(nodes, edges, visibleKinds)
    expect(filtered.nodes.map((item) => item.id)).not.toContain("external")
    expect(filtered.edges.map((item) => item.id)).not.toContain("calls")

    const focused = MapFocus.visibleNodes(nodes, edges, "component")
    expect(focused.map((item) => item.id).sort()).toEqual([
      "component",
      "external",
      "node:navigator",
      "system",
    ])
  })

  test("shows capability interactions by default and narrows them on selection", () => {
    const links = [
      {
        ref: "contains:a",
        sourceRef: "system",
        targetRef: "a",
        label: "contains",
        type: "contains",
      },
      { ref: "calls:a-b", sourceRef: "a", targetRef: "b", label: "calls", type: "calls" },
      { ref: "reads:a-data", sourceRef: "a", targetRef: "data", label: "reads", type: "reads" },
    ]

    expect(MapCanvasGraph.visibleLinks(links, null, false).map((link) => link.ref)).toEqual([
      "contains:a",
      "calls:a-b",
      "reads:a-data",
    ])
    expect(MapCanvasGraph.visibleLinks(links, "unrelated", false).map((link) => link.ref)).toEqual([
      "contains:a",
    ])
    expect(MapCanvasGraph.visibleLinks(links, "unrelated", true)).toHaveLength(3)
  })

  test("resolves mapped files and the source target", () => {
    const implementation: WorkbenchSystemImplementation = {
      files: [
        node({
          id: "file:src/a.ts",
          label: "src/a.ts",
          kind: "file",
          file_path: "src/a.ts",
        }),
      ],
      symbols: [
        node({
          id: "symbol:a",
          label: "a",
          kind: "function",
          parent_id: "file:src/a.ts",
          file_path: "src/a.ts",
          start_line: 12,
        }),
      ],
      mappings: [
        {
          id: "map:1",
          conceptual_id: "component",
          implementation_id: "symbol:a",
          confidence: "observed",
          evidence: [],
          provenance: "test",
        },
      ],
    }

    expect(NodeImplementation.filesFor("component", implementation).map((file) => file.id)).toEqual(
      ["file:src/a.ts"],
    )
    expect(NodeImplementation.sourceTarget("component", implementation)).toEqual({
      path: "src/a.ts",
      line: 12,
    })
  })
})

describe("review models", () => {
  test("keeps pending proposals and open findings in the queue", () => {
    const queue = ReviewQueueModel.build(
      [proposal({}), proposal({ id: "PROP-2", status: "accepted" })],
      [gap({})],
      [finding({}), finding({ id: "FIND-2", status: "confirmed" })],
    )
    expect(queue.proposals.map((item) => item.id)).toEqual(["PROP-1"])
    expect(queue.findings.map((item) => item.id)).toEqual(["FIND-1"])
    expect(ReviewQueueModel.firstSelection(queue)).toEqual({ kind: "proposal", id: "PROP-1" })
  })

  test("uses proposal title and deterministic gap wording", () => {
    expect(ReviewPresentation.proposalTitle(proposal({ title: "One review surface" }))).toBe(
      "One review surface",
    )
    expect(ReviewPresentation.proposalTitle(proposal({}))).toBe("Remove design element")
    const detail = ReviewPresentation.gapDetail(
      gap({}),
      new Map(nodes.map((item) => [item.id, item] as const)),
      new Map(design.elements.map((element) => [element.id, element] as const)),
    )
    expect(detail.title).toBe("Navigator has no target element")
    expect(detail.derived?.label).toBe("Navigator")
    expect(detail.derivedElementId).toBe("node:navigator")
  })
})

describe("code presentation", () => {
  test("diffs JSON and highlights code tokens", () => {
    const diff = JsonLineDiff.compare({ value: 1 }, { value: 2 })
    expect(diff.some((line) => line.kind === "removal")).toBe(true)
    expect(diff.some((line) => line.kind === "addition")).toBe(true)

    const tokens = CodeHighlighter.tokenize('const path = "src/a.ts"', "typescript")
    expect(tokens.some((token) => token.kind === "keyword" && token.text === "const")).toBe(true)
    expect(tokens.some((token) => token.kind === "string")).toBe(true)
  })
})
