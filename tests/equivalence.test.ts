import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { EquivalenceMatrix, EquivalenceReportWriter } from "../src/equivalence"
import type { EquivalenceReport, EquivalenceSource } from "../src/equivalence"
import type { RuntimeEvidence } from "../src/runtime"
import { GENERATED_SPEC_VERSION, type GeneratedSpec } from "../src/spec"

function spec(): GeneratedSpec {
  return {
    version: GENERATED_SPEC_VERSION,
    snapshot: {
      id: "SNAP-1",
      project_id: "PROJ-1",
      commit: "abc",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "1",
      schema_version: 3,
    },
    project: { id: "PROJ-1", name: "sample", root: ".", language: "typescript" },
    architecture: {
      system: {
        id: "SYS-SAMPLE",
        type: "system",
        label: "Sample",
        label_role: "SYSTEM",
        label_anchor: "sample",
        label_evidence: ["test"],
        parent_id: null,
        summary: "",
        confidence: "observed",
        status: "observed",
        provenance: "test",
        evidence: ["test"],
        entry_points: [],
        public_surface: [],
        data_access: [],
        tests: [],
        unknowns: [],
      },
      subsystems: [],
      components: [],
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
    boundaries: { endpoints: [], crossings: [] },
    lineage: { nodes: [], paths: [] },
    implementation: { files: [], symbols: [] },
    mappings: [],
    hypotheses: [],
    requirements: [],
    behaviors: [
      {
        id: "BEH-1",
        symbol_id: "SYM-src/a.ts#run",
        owner: null,
        entry_points: [],
        parameters: [
          { name: "input", type: "number", optional: false, rest: false, default_value: null },
        ],
        returns: [
          {
            text: '"ok"',
            anchor: {
              file: "src/a.ts",
              start_line: 2,
              start_column: 10,
              end_line: 2,
              end_column: 14,
            },
            fingerprint: "hash",
            redacted: false,
          },
        ],
        throws: [],
        side_effects: [],
        data_access: [],
        external_calls: [],
        nodes: [
          {
            id: "BEH-1#0",
            kind: "entry",
            text: null,
            anchor: {
              file: "src/a.ts",
              start_line: 1,
              start_column: 1,
              end_line: 3,
              end_column: 2,
            },
          },
          {
            id: "BEH-1#1",
            kind: "return",
            text: null,
            anchor: {
              file: "src/a.ts",
              start_line: 2,
              start_column: 3,
              end_line: 2,
              end_column: 14,
            },
          },
        ],
        edges: [{ source_id: "BEH-1#0", target_id: "BEH-1#1", label: null }],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [],
      },
    ],
    contracts: [],
    verification: [],
    flows: [],
    findings: [],
    evidence: [],
    unknowns: [],
  }
}

function source(): EquivalenceSource {
  return {
    hash: "source-hash",
    inventory_hash: "inventory-hash",
    snapshot_id: "SNAP-1",
    commit: "abc",
    nodes: [],
    edges: [],
    flows: [],
    callables: [
      {
        id: "SYM-src/a.ts#run",
        symbolId: "SYM-src/a.ts#run",
        ownerId: null,
        name: "run",
        qualifiedName: "run",
        kind: "function",
        scope: "production",
        filePath: "src/a.ts",
        startLine: 1,
        startColumn: 1,
        endLine: 3,
        endColumn: 2,
      },
    ],
    behaviors: [
      {
        id: "SRC-BEH-1",
        symbolId: "SYM-src/a.ts#run",
        ownerId: null,
        entryPointIds: [],
        parameters: [
          { name: "input", type: "number", optional: false, rest: false, defaultValue: null },
        ],
        returns: [
          {
            text: '"ok"',
            anchor: {
              filePath: "src/a.ts",
              startLine: 2,
              startColumn: 10,
              endLine: 2,
              endColumn: 14,
            },
            fingerprint: "hash",
            redacted: false,
          },
        ],
        throws: [],
        sideEffects: [],
        dataAccess: [],
        externalCalls: [],
        nodes: [
          {
            id: "BEH-1#0",
            kind: "entry",
            text: null,
            anchor: {
              filePath: "src/a.ts",
              startLine: 1,
              startColumn: 1,
              endLine: 3,
              endColumn: 2,
            },
          },
          {
            id: "BEH-1#1",
            kind: "return",
            text: null,
            anchor: {
              filePath: "src/a.ts",
              startLine: 2,
              startColumn: 3,
              endLine: 2,
              endColumn: 14,
            },
          },
        ],
        edges: [{ sourceId: "BEH-1#0", targetId: "BEH-1#1", label: null }],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [
          {
            filePath: "src/a.ts",
            startLine: 1,
            startColumn: 1,
            endLine: 1,
            endColumn: 1,
          },
        ],
      },
    ],
  }
}

function runtime(): RuntimeEvidence {
  return {
    version: 1,
    snapshot_id: "SNAP-1",
    source_hash: "source-hash",
    inventory_hash: "inventory-hash",
    scenario: {
      id: "tests",
      coverage_hash: "coverage-hash",
      hit_files: 1,
      hit_lines: 2,
    },
    files: [{ path: "src/a.ts", hit_lines: [1, 2] }],
    callables: [
      {
        id: "SYM-src/a.ts#run",
        symbol_id: "SYM-src/a.ts#run",
        owner_id: null,
        scope: "production",
        observed: true,
      },
    ],
    behavior_nodes: [
      {
        id: "SRC-BEH-1#BEH-1#0",
        behavior_id: "SRC-BEH-1",
        owner_id: null,
        scope: "production",
        kind: "entry",
        observed: true,
      },
      {
        id: "SRC-BEH-1#BEH-1#1",
        behavior_id: "SRC-BEH-1",
        owner_id: null,
        scope: "production",
        kind: "return",
        observed: false,
      },
    ],
    metrics: {
      callables_total: 1,
      callables_observed: 1,
      callables_unobserved: 0,
      behavior_nodes_total: 2,
      behavior_nodes_observed: 1,
      behavior_nodes_unobserved: 1,
    },
  }
}

describe("equivalence matrix", () => {
  test("builds A and B2 rows with deterministic metrics", () => {
    const report = EquivalenceMatrix.build(spec(), source())
    expect(report.metrics.by_level.A.total).toBe(1)
    expect(report.metrics.by_level.B2.total).toBeGreaterThan(0)
    expect(report.metrics.missing).toBe(0)
    expect(report.rows.some((row) => row.level === "B2" && row.category === "callable")).toBe(true)
    expect(report.rows.some((row) => row.level === "B2" && row.category === "parameter")).toBe(true)
    expect(report.version).toBe(4)
    expect(report.areas.some((area) => area.id === "B2:returns")).toBe(true)
    expect(report.areas.some((area) => area.id === "B2:control-flow")).toBe(true)
    expect(report.thresholds.passed).toBe(true)
    expect(new Set(report.rows.map((row) => row.id)).size).toBe(report.rows.length)
  })

  test("adds level C runtime rows and thresholds", () => {
    const report = EquivalenceMatrix.build(spec(), source(), runtime())
    expect(report.metrics.by_level.C.total).toBe(3)
    expect(report.metrics.by_level.C.represented).toBe(2)
    expect(report.metrics.by_level.C.missing).toBe(0)
    expect(report.rows.some((row) => row.level === "C" && row.status === "unknown")).toBe(true)
    expect(report.areas.some((area) => area.id === "C:runtime-family:unowned")).toBe(true)
    expect(report.areas.some((area) => area.id === "C:runtime-behavior-family:unowned")).toBe(true)
    expect(report.thresholds.runtime_callable_classification).toBe(100)
    expect(report.thresholds.runtime_behavior_classification).toBe(100)
    expect(report.thresholds.runtime_mismatch).toBe(0)
    expect(report.thresholds.runtime_passed).toBe(true)
    expect(report.thresholds.passed).toBe(true)
    expect(report.runtime?.scenario_id).toBe("tests")
    expect(report.runtime?.callables_observed).toBe(1)
    expect(report.runtime?.behavior_nodes_observed).toBe(1)
  })

  test("reports source/output mismatches as wrong and keeps row ids unique", () => {
    const altered = source()
    altered.behaviors[0] = {
      ...altered.behaviors[0],
      returns: [
        ...altered.behaviors[0]!.returns,
        { ...altered.behaviors[0]!.returns[0]!, text: "a - b", fingerprint: "different" },
      ],
    }
    const report = EquivalenceMatrix.build(spec(), altered)
    expect(report.rows.some((row) => row.status === "wrong")).toBe(true)
    expect(report.thresholds.passed).toBe(false)
    expect(new Set(report.rows.map((row) => row.id)).size).toBe(report.rows.length)
  })

  test("anchors external rows to the external call node", () => {
    const output = spec()
    const input = source()
    output.behaviors[0]!.external_calls = ["fetch"]
    output.behaviors[0]!.nodes.push({
      id: "BEH-1#external",
      kind: "external",
      text: {
        text: "fetch(input)",
        anchor: {
          file: "src/a.ts",
          start_line: 2,
          start_column: 3,
          end_line: 2,
          end_column: 15,
        },
        fingerprint: "external-hash",
        redacted: false,
      },
      anchor: {
        file: "src/a.ts",
        start_line: 2,
        start_column: 3,
        end_line: 2,
        end_column: 15,
      },
    })
    input.behaviors[0]!.externalCalls = ["fetch"]
    input.behaviors[0]!.nodes.push({
      id: "BEH-1#external",
      kind: "external",
      text: {
        text: "fetch(input)",
        anchor: {
          filePath: "src/a.ts",
          startLine: 2,
          startColumn: 3,
          endLine: 2,
          endColumn: 15,
        },
        fingerprint: "external-hash",
        redacted: false,
      },
      anchor: {
        filePath: "src/a.ts",
        startLine: 2,
        startColumn: 3,
        endLine: 2,
        endColumn: 15,
      },
    })
    const report = EquivalenceMatrix.build(output, input)
    const external = report.rows.find(
      (row) => row.category === "external" && row.expected === "fetch",
    )
    expect(external?.source_anchor?.file).toBe("src/a.ts")
    expect(external?.source_anchor?.start_line).toBe(2)
    expect(external?.source_anchor?.end_line).toBe(2)
  })

  test("adds missing callables from the source inventory", () => {
    const altered = source()
    altered.callables.push({
      id: "CALL-extra",
      symbolId: null,
      ownerId: null,
      name: "callback",
      qualifiedName: null,
      kind: "arrow",
      scope: "production",
      filePath: "src/a.ts",
      startLine: 4,
      startColumn: 1,
      endLine: 4,
      endColumn: 10,
    })
    const report = EquivalenceMatrix.build(spec(), altered)
    const missing = report.rows.find((row) => row.output_id === "CALL-extra")
    expect(missing?.status).toBe("missing")
    expect(report.thresholds.passed).toBe(false)
  })

  test("computes required-area coverage from cited rows", () => {
    const report = EquivalenceMatrix.build(spec(), source())
    const first = report.areas[0]
    if (first === undefined) throw new Error("area missing")
    const covered = EquivalenceMatrix.coverage(report, first.row_ids)
    expect(covered.covered_areas).toBe(1)
    expect(covered.required_areas).toBe(report.areas.length)
    expect(covered.passed).toBe(false)
    const all = EquivalenceMatrix.coverage(
      report,
      report.rows.map((row) => row.id),
    )
    expect(all.passed).toBe(true)
    expect(all.uncovered).toEqual([])
  })

  test("bounds the source review sample and keeps discrepancies", () => {
    const rows = Array.from({ length: 200 }, (_, index) => ({
      id: `ROW-${index.toString().padStart(3, "0")}`,
      level: "A" as const,
      category: `category-${index % 10}`,
      source_anchor: {
        file: "src/a.ts",
        start_line: index + 1,
        start_column: 1,
        end_line: index + 1,
        end_column: 1,
      },
      output_id: `OUT-${index}`,
      expected: `expected-${index}`,
      actual: `actual-${index}`,
      status: index === 0 ? ("missing" as const) : ("represented" as const),
      redacted: false,
      scope: "production" as const,
      anchor_precision: "exact" as const,
    }))
    const report = {
      rows,
      areas: rows.map((row, index) => ({
        id: `AREA-${index}`,
        level: "A" as const,
        category: row.category,
        label: row.category,
        required: true,
        row_ids: [row.id],
      })),
    } as unknown as EquivalenceReport
    const first = EquivalenceMatrix.reviewRows(report)
    const second = EquivalenceMatrix.reviewRows(report)
    expect(first.length).toBeLessThanOrEqual(EquivalenceMatrix.sourceReviewSampleLimit)
    expect(first.some((row) => row.status === "missing")).toBe(true)
    expect(first.length).toBeGreaterThan(0)
    expect(first.map((row) => row.id)).toEqual(second.map((row) => row.id))
  })

  test("writes the report artifacts", async () => {
    const root = await mkdtemp(join(tmpdir(), "equivalence-report-"))
    const [path, error] = await new EquivalenceReportWriter(root).write(spec(), source(), "run")
    expect(error).toBeNull()
    expect(path).toBe(join(root, ".spec", "equivalence", "run", "report.json"))
    expect(await Bun.file(path ?? "").exists()).toBe(true)
    expect(await Bun.file(join(root, ".spec", "equivalence", "run", "report.md")).exists()).toBe(
      true,
    )
  })
})
