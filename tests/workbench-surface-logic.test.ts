import { describe, expect, test } from "bun:test"
import type {
  WorkbenchCaptureOverlay,
  WorkbenchDesignProposal,
  WorkbenchFinding,
  WorkbenchSystemImplementation,
  WorkbenchSystemNode,
  WorkbenchTargetDesign,
} from "../src/workbench/types"
import type { GapFinding } from "../src/gap"
import { CaptureOverlayModel } from "../src/workbench/web/lib/capture-overlay-model"
import { JsonLineDiff } from "../src/workbench/web/lib/json-diff"
import { CodeHighlighter } from "../src/workbench/web/lib/code-highlighter"
import { MapGraphFilter } from "../src/workbench/web/map/scene/map-visibility"
import { MapTreeModel } from "../src/workbench/web/lib/map-tree"
import { NodeImplementation } from "../src/workbench/web/lib/node-implementation"
import { NodeDossierModel } from "../src/workbench/web/node/NodeDossierModel"
import { ProposalChanges } from "../src/workbench/web/lib/proposal-changes"
import { ReviewPresentation } from "../src/workbench/web/lib/review-presentation"
import { ReviewQueueModel } from "../src/workbench/web/lib/review-queue"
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

  test("filters map categories without removing cluster shells", () => {
    const visibleCategories = MapGraphFilter.initial()
    expect(visibleCategories.has("internal")).toBe(true)
    expect(visibleCategories.has("external")).toBe(true)
    expect(MapGraphFilter.visible(node({ kind: "component" }), new Set(["interfaces"]))).toBe(false)
    expect(MapGraphFilter.visible(node({ kind: "interface" }), new Set(["interfaces"]))).toBe(true)
    expect(MapGraphFilter.visible(node({ kind: "system" }), new Set())).toBe(true)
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

describe("node dossier models", () => {
  test("extracts readable inputs and groups relations by kind", () => {
    const target = node({
      id: "target",
      label: "Database",
      kind: "data_store",
      data_access: [{ kind: "read", channel: "database", target: "Database", evidence: [] }],
    })
    const source = node({
      id: "source",
      label: "Workbench",
      data_access: target.data_access,
    })
    const groups = NodeDossierModel.relationGroups(
      "source",
      [
        {
          id: "calls",
          sourceId: "source",
          targetId: "target",
          type: "calls",
          label: "calls",
          resolution: "resolved",
          confidence: "observed",
          provenance: "test",
          evidence: [],
        },
        {
          id: "imports",
          sourceId: "source",
          targetId: "target",
          type: "imports",
          label: "imports",
          resolution: "resolved",
          confidence: "observed",
          provenance: "test",
          evidence: [],
        },
      ],
      new Map([
        ["source", source],
        ["target", target],
      ]),
    )
    expect(NodeDossierModel.inputs(source)).toEqual(["Database"])
    expect(groups.map((group) => group.label)).toEqual(["calls", "imports"])
    expect(groups[0]?.rows[0]?.otherLabel).toBe("Database")
    expect(NodeDossierModel.totals(groups)).toEqual({ incoming: 0, outgoing: 2 })
  })

  test("humanizes relation fallbacks without leaking internal ids", () => {
    const sourceNode = node({ id: "source", label: "Workbench" })
    const groups = NodeDossierModel.relationGroups(
      "source",
      [
        {
          id: "edge-external",
          sourceId: "source",
          targetId: "CMP-ghost",
          type: "uses_external",
          label: "uses_external",
          resolution: "resolved",
          confidence: "observed",
          provenance: "test",
          evidence: [],
        },
      ],
      new Map([["source", sourceNode]]),
    )

    expect(groups[0]?.label).toBe("uses external")
    expect(groups[0]?.rows[0]?.otherLabel).toBe("ghost")
    expect(groups[0]?.rows[0]?.otherLabel).not.toContain("CMP-")
    expect(groups[0]?.rows[0]?.otherId).toBe("CMP-ghost")
  })
})

describe("review models", () => {
  test("keeps only pending proposals and open or investigating findings in the queue", () => {
    const queue = ReviewQueueModel.build(
      [
        proposal({}),
        proposal({ id: "PROP-2", status: "accepted" }),
        proposal({ id: "PROP-3", status: "rejected" }),
      ],
      [gap({})],
      [
        finding({}),
        finding({ id: "FIND-2", status: "confirmed" }),
        finding({ id: "FIND-3", status: "rejected" }),
        finding({ id: "FIND-4", status: "needs_investigation" }),
      ],
    )
    expect(queue.proposals.map((item) => item.id)).toEqual(["PROP-1"])
    expect(queue.gaps.map((item) => item.id)).toEqual(["GAP-1"])
    expect(queue.findings.map((item) => item.id)).toEqual(["FIND-1", "FIND-4"])
    expect(ReviewQueueModel.firstSelection(queue)).toEqual({ kind: "proposal", id: "PROP-1" })
    expect(ReviewQueueModel.resolveSelection(queue, { kind: "finding", id: "FIND-2" })).toEqual({
      kind: "proposal",
      id: "PROP-1",
    })
  })

  test("searches rows and summarizes proposal changes", () => {
    const rows = ReviewPresentation.rows(
      { proposals: [proposal({ title: "Add workspace" })], gaps: [gap({})], findings: [] },
      nodes,
      design,
    )
    expect(ReviewQueueModel.search(rows, "workspace")).toHaveLength(1)
    expect(ReviewQueueModel.search(rows, "navigator")).toHaveLength(1)
    const changes = ProposalChanges.of(
      proposal({
        operation: {
          kind: "add_element",
          element: {
            id: "element:workspace",
            name: "Workspace",
            kind: "component",
            parent_id: null,
            responsibility: "One surface.",
            notes: "",
            anchors: [],
          },
        },
      }),
      design,
    )
    expect(changes).toEqual([
      {
        action: "ADD",
        kind: "Component",
        label: "Workspace",
        detail: "One surface.",
        reference: "element:workspace",
      },
    ])
    const removedRelation = ProposalChanges.of(
      proposal({
        operation: {
          kind: "remove_relation",
          relation_id: "REL-orders-uses-db",
        },
      }),
      design,
    )
    expect(removedRelation[0]?.label).toBe("orders-uses-db")
    expect(removedRelation[0]?.label).not.toContain("REL-")
    expect(removedRelation[0]?.reference).toBe("REL-orders-uses-db")
    const removedElement = ProposalChanges.of(
      proposal({
        operation: { kind: "remove_element", element_id: "element:legacy-orders" },
      }),
      design,
    )
    expect(removedElement[0]?.label).toBe("legacy-orders")
    expect(removedElement[0]?.reference).toBe("element:legacy-orders")
    const addedRelation = ProposalChanges.of(
      proposal({
        operation: {
          kind: "add_relation",
          relation: {
            id: "REL-new",
            source_id: "element:orders",
            target_id: "element:db",
            kind: "uses",
            note: "Reads orders.",
          },
        },
      }),
      design,
    )
    expect(addedRelation[0]?.label).toBe("orders uses db")
    expect(addedRelation[0]?.label).not.toContain("element:")
    expect(addedRelation[0]?.reference).toBe("REL-new")
  })

  test("labels runtime capture findings without observation identifiers", () => {
    const runtimeFinding = finding({
      id: "FIND-REV-004-runtime",
      rule_id: "REV-004",
      category: "runtime_unexpected_path",
      title: "Unexpected runtime path",
      severity: "warning",
      evidence: [{ ref: "OBS-0123456789abcdef", anchor: null, note: "no static route" }],
      capture: {
        source: "local",
        scenario_id: "SCN-review",
        scenario_name: "Review capture",
        session_id: "CAP-0123456789abcdef",
      },
    })
    const rows = ReviewPresentation.rows(
      { proposals: [], gaps: [], findings: [runtimeFinding] },
      nodes,
      design,
    )
    expect(rows).toEqual([
      {
        selection: { kind: "finding", id: "FIND-REV-004-runtime" },
        title: "Unexpected runtime path",
        subtitle: "Observed capture · Review capture · warning",
      },
    ])
    expect(rows[0]?.subtitle).not.toContain("OBS-")
    const findingRows = ReviewPresentation.rows(
      {
        proposals: [],
        gaps: [],
        findings: [
          finding({ id: "FIND-SI" }),
          finding({
            id: "HYP-1",
            family: "ai_hypothesis",
            confidence: "observed",
          }),
        ],
      },
      nodes,
      design,
    )
    expect(findingRows.map((row) => row.subtitle)).toEqual([
      "Static-inferred · error",
      "AI hypothesis · error",
    ])
  })

  test("keeps every finding evidence anchor, reference, and note reachable", () => {
    const multiEvidence = finding({
      evidence: [
        {
          ref: "BEH-SYM-src/a.ts#repeat",
          anchor: { file: "src/a.ts", line: 4 },
          note: "first duplicate",
        },
        {
          ref: "BEH-SYM-src/a.ts#repeat",
          anchor: { file: "src/a.ts", line: 5 },
          note: "second duplicate",
        },
        { ref: "CMP-orders", anchor: null, note: "owning component" },
        { ref: null, anchor: null, note: "note-only evidence" },
      ],
    })
    const rows = ReviewPresentation.findingEvidence(multiEvidence)
    expect(rows.map((row) => row.location)).toEqual(["src/a.ts:4", "src/a.ts:5", null, null])
    expect(rows.map((row) => row.reference)).toEqual([
      "BEH-SYM-src/a.ts#repeat",
      "BEH-SYM-src/a.ts#repeat",
      "CMP-orders",
      null,
    ])
    expect(rows.map((row) => row.note)).toEqual([
      "first duplicate",
      "second duplicate",
      "owning component",
      "note-only evidence",
    ])
    expect(rows.map((row) => row.detail)).toEqual([
      "src/a.ts:4 — BEH-SYM-src/a.ts#repeat — first duplicate",
      "src/a.ts:5 — BEH-SYM-src/a.ts#repeat — second duplicate",
      "CMP-orders — owning component",
      "note-only evidence",
    ])
    expect(ReviewPresentation.findingEvidenceNotes(multiEvidence)).toEqual([
      "first duplicate",
      "second duplicate",
      "owning component",
      "note-only evidence",
    ])
    expect(ReviewPresentation.findingEvidence(finding({ evidence: [] }))).toEqual([])
  })

  test("shows runtime evidence notes in the primary surface without observation identifiers", () => {
    const runtimeFinding = finding({
      id: "FIND-REV-004-runtime",
      category: "runtime_unexpected_path",
      evidence: [
        { ref: "OBS-0123456789abcdef", anchor: null, note: "no static http route matches" },
        { ref: "OBS-fedcba9876543210", anchor: null, note: "no static http route matches" },
      ],
      capture: {
        source: "local",
        scenario_id: "SCN-review",
        scenario_name: "Review capture",
        session_id: "CAP-0123456789abcdef",
      },
    })
    const notes = ReviewPresentation.findingEvidenceNotes(runtimeFinding)
    expect(notes).toEqual(["no static http route matches"])
    expect(notes.join(" ")).not.toContain("OBS-")
    const rows = ReviewPresentation.findingEvidence(runtimeFinding)
    expect(rows.map((row) => row.detail)).toEqual([
      "OBS-0123456789abcdef — no static http route matches",
      "OBS-fedcba9876543210 — no static http route matches",
    ])
  })

  test("maps capture overlay evidence to monitored nodes and flows", () => {
    const overlay: WorkbenchCaptureOverlay = {
      snapshot_id: "SNAP-1",
      selected_session_id: null,
      sessions: [
        {
          id: "CAP-0123456789abcdef",
          scenario_id: "SCN-review",
          scenario_name: "Review capture",
          source: "local",
          observation_count: 2,
          linked_observation_count: 1,
          unlinked_observation_count: 1,
          finding_count: 1,
        },
      ],
      entry_points: [
        {
          entry_point_id: "ENTRY-http-src/http.ts#get:/orders/:id",
          label: "GET /orders/:id",
          symbol_ref: "SYM-src/http.ts#registerOrders",
          component_ids: ["CMP-orders"],
          flow_ids: ["FLOW-orders"],
          lineage_path_ids: [],
          boundary_crossing_ids: [],
          observation_ids: ["OBS-1"],
          observation_summaries: ["GET /orders/42"],
          session_ids: ["CAP-0123456789abcdef"],
          scenario_names: ["Review capture"],
        },
      ],
      linked_context: {
        component_ids: ["CMP-orders"],
        flow_ids: ["FLOW-orders"],
        lineage_path_ids: [],
        boundary_crossing_ids: [],
      },
      unlinked: [
        {
          session_id: "CAP-0123456789abcdef",
          observation_id: "OBS-2",
          input_summary: "GET /missing",
          reason: "no static http route matches GET /missing",
          finding_ids: ["FIND-REV-004-1"],
        },
      ],
      finding_count: 1,
      input_count: 2,
      linked_input_count: 1,
      unlinked_input_count: 1,
      unknowns: ["Entry-surface links only."],
    }
    expect([...CaptureOverlayModel.nodeIds(overlay)]).toEqual(["CMP-orders"])
    expect(CaptureOverlayModel.nodeIds(null)).toEqual(new Set())
    expect(CaptureOverlayModel.nodeEntryPoints(overlay, "CMP-orders")).toHaveLength(1)
    expect(CaptureOverlayModel.nodeEntryPoints(overlay, "CMP-other")).toEqual([])
    expect(CaptureOverlayModel.flowEntryPoints(overlay, "FLOW-orders")).toHaveLength(1)
    expect(CaptureOverlayModel.flowEntryPoints(overlay, "FLOW-other")).toEqual([])
    expect(CaptureOverlayModel.nodeInputCount(overlay.entry_points)).toBe(1)
    expect(CaptureOverlayModel.sessionLabel(overlay.sessions[0]!)).toBe("Review capture · 2 inputs")
    expect(CaptureOverlayModel.scopeLabel(overlay)).toBe(
      "1 capture · 2 inputs · 1 linked · 1 unmatched",
    )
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
