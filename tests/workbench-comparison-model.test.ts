import { describe, expect, test } from "bun:test"
import { ComparisonPresentation } from "../src/workbench/web/lib/comparison-presentation"
import type { WorkbenchSnapshotComparison, WorkbenchSnapshotSummary } from "../src/workbench/types"

type ComparisonFinding = WorkbenchSnapshotComparison["findings"]["comparative"][number]

function finding(
  id: string,
  title: string,
  change: "new" | "persisted" | "changed" | "resolved",
  evidenceDelta: NonNullable<ComparisonFinding["comparative"]>["evidence_delta"] = [],
): ComparisonFinding {
  return {
    id,
    rule_id: "REV-001",
    category: "duplicate_behavior",
    family: "deterministic",
    title,
    severity: "warning",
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
    recommendation: "Recommendation.",
    confidence: "inferred",
    unknowns: [],
    comparative: {
      base_snapshot_id: "SNAP-base",
      base_finding_id: id,
      change,
      evidence_delta: evidenceDelta,
    },
  }
}

function comparison(): WorkbenchSnapshotComparison {
  return {
    from: "SNAP-base",
    to: "SNAP-current",
    elements: { added: [], removed: [], changed: [] },
    relationships: { added: [], removed: [] },
    flows: { added: [], removed: [], changed: [] },
    findings: {
      added: ["FIND-new"],
      resolved: ["FIND-old"],
      changed: ["FIND-changed"],
      persisted: ["FIND-same"],
      comparative: [
        finding("FIND-new", "New finding", "new"),
        finding("FIND-changed", "Changed finding", "changed", [
          {
            change: "added",
            evidence: {
              ref: "CMP-1",
              anchor: { file: "src/a.ts", line: 12 },
              note: "new evidence",
            },
          },
        ]),
        finding("FIND-same", "Same finding", "persisted"),
        finding("FIND-old", "Old finding", "resolved", [
          {
            change: "removed",
            evidence: { ref: "CMP-2", anchor: null, note: "old evidence" },
          },
        ]),
      ],
    },
    boundaries: {
      endpoints: { added: ["BND-1"], removed: [], changed: ["BND-2"] },
      crossings: { added: [], removed: ["CROSS-1"], changed: [] },
    },
    lineage: {
      paths: { added: [], removed: [], changed: ["LIN-1"] },
    },
    entryPoints: { added: [], removed: [] },
    coverage: { newlyMapped: [], newlyUnmapped: [], newlyStale: [] },
  }
}

describe("comparison presentation", () => {
  test("summarizes finding, boundary, and lineage changes", () => {
    const summary = ComparisonPresentation.summary(comparison())
    expect(summary.findings).toEqual({ new: 1, persisted: 1, changed: 1, resolved: 1 })
    expect(summary.findingChanges).toBe(3)
    expect(summary.boundaryAndLineageChanges).toBe(4)
    expect(summary.hasChanges).toBe(true)
    expect(summary.impact.map((row) => [row.label, row.added, row.removed, row.changed])).toEqual([
      ["Boundary endpoints", 1, 0, 1],
      ["Boundary crossings", 0, 1, 0],
      ["Lineage paths", 0, 0, 1],
    ])
    expect(summary.impact[0]?.ids).toEqual({
      added: ["BND-1"],
      removed: [],
      changed: ["BND-2"],
    })
  })

  test("labels finding changes and formats evidence deltas", () => {
    const rows = ComparisonPresentation.findingRows(comparison())
    expect(rows.map((row) => [row.id, row.changeLabel, row.note])).toEqual([
      ["FIND-new", "New", "Introduced in this snapshot."],
      ["FIND-changed", "Changed", "Finding details changed."],
      ["FIND-same", "Persisted", "Unchanged from the base snapshot."],
      ["FIND-old", "Resolved", "No longer present in the current snapshot."],
    ])
    expect(rows.every((row) => row.evidenceLabel === "Static-inferred")).toBe(true)
    const aiComparison = comparison()
    aiComparison.findings.comparative[0] = {
      ...finding("HYP-1", "AI finding", "new"),
      family: "ai_hypothesis",
      confidence: "unknown",
    }
    expect(ComparisonPresentation.findingRows(aiComparison)[0]?.evidenceLabel).toBe("AI hypothesis")
    expect(rows[1]?.evidence).toEqual([
      {
        change: "added",
        label: "Added evidence",
        detail: "src/a.ts:12 — new evidence",
        reference: "CMP-1",
      },
    ])
    expect(rows[3]?.evidence).toEqual([
      {
        change: "removed",
        label: "Removed evidence",
        detail: "old evidence",
        reference: "CMP-2",
      },
    ])
    const detailsOnly = comparison()
    detailsOnly.findings.comparative[1] = finding("FIND-changed", "Changed finding", "changed")
    expect(ComparisonPresentation.findingRows(detailsOnly)[1]?.note).toBe(
      "Details changed; evidence is unchanged.",
    )
  })

  test("formats snapshot labels with short commit and dirty marker", () => {
    const snapshot: WorkbenchSnapshotSummary = {
      id: "SNAP-1",
      project_id: "PROJ-1",
      run_id: "RUN-1",
      commit: "abcdef123456",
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
    expect(ComparisonPresentation.snapshotLabel(snapshot)).toBe("abcdef1")
    expect(ComparisonPresentation.snapshotLabel({ ...snapshot, dirty: true })).toBe(
      "abcdef1 (dirty)",
    )
    expect(ComparisonPresentation.snapshotLabel({ ...snapshot, commit: "" })).toBe("Snapshot")
  })
})
