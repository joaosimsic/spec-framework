import { describe, expect, test } from "bun:test"
import { DiagnosticsEngine } from "../src/diagnostics/engine"
import { DEFAULT_DIAGNOSTICS, DiagnosticsConfigFactory } from "../src/diagnostics/config"
import type { IrElement, IrRelationship } from "../src/analysis/ir"
import type {
  GeneratedArchitecture,
  GeneratedConceptualElement,
  GeneratedImplementation,
  GeneratedMapping,
  GeneratedRelationship,
} from "../src/spec"

function element(filePath: string, name: string, type: IrElement["type"] = "function"): IrElement {
  return {
    id: type === "module" ? `FILE-${filePath}` : `SYM-${filePath}#${name}`,
    type,
    language: "typescript",
    name,
    qualifiedName: name,
    filePath,
    startLine: 1,
    endLine: type === "module" ? 10 : 2,
    parentId: type === "module" ? null : `FILE-${filePath}`,
    signature: name,
    visibility: type === "module" ? "internal" : "public",
    exported: false,
    references: [],
    calls: [],
    imports: [],
    inheritance: [],
    dataAccess: [],
    confidence: "observed",
    provenance: "test",
  }
}

function relationship(
  sourceId: string,
  targetId: string,
  type: IrRelationship["type"],
): IrRelationship {
  return {
    id: `REL-${sourceId}-${type}-${targetId}`,
    sourceId,
    targetId,
    type,
    resolution: "resolved",
    confidence: "observed",
    provenance: "test",
    resolvedBy: "test",
  }
}

function generatedRelationship(
  sourceId: string,
  targetId: string,
  type: GeneratedRelationship["type"] = "calls",
  file = "src/a.ts",
  line = 1,
): GeneratedRelationship {
  return {
    id: `REL-${sourceId}-${type}-${targetId}`,
    source_id: sourceId,
    target_id: targetId,
    type,
    resolution: "resolved",
    confidence: "observed",
    provenance: "test",
    evidence: [{ kind: "source", reference: type, file, line }],
  }
}

function generatedArchitecture(
  components: GeneratedConceptualElement[],
  relationships: GeneratedRelationship[],
): GeneratedArchitecture {
  return {
    system: component("SYS-TEST", {
      type: "system",
      label: "Test system",
      label_role: "SYSTEM",
    }),
    subsystems: [],
    components,
    interfaces: [],
    data_stores: [],
    external_systems: [],
    relationships,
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
  }
}

function component(
  id: string,
  overrides: Partial<GeneratedConceptualElement> = {},
): GeneratedConceptualElement {
  return {
    id,
    type: "component",
    label: "HTTP /orders",
    label_role: "HTTP",
    label_anchor: "/orders",
    label_evidence: ["http:/orders"],
    parent_id: null,
    summary: "Observed entry points: GET /orders.",
    confidence: "observed",
    status: "observed",
    provenance: "test",
    evidence: ["ENTRY-http-GET-/orders"],
    entry_points: ["ENTRY-http-GET-/orders"],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
    ...overrides,
  }
}

describe("architectural diagnostics", () => {
  test("parses boundary ownership policy and ignores invalid entries", () => {
    const config = DiagnosticsConfigFactory.fromRecord({
      "REV-006": {
        forbid: [
          { component: " Orders ", channel: " database ", role: "sink" },
          { component: "", channel: "database", role: "sink" },
          { component: "Orders", channel: "database", role: "read" },
          { component: "Orders", channel: 3, role: "source" },
          "invalid",
        ],
      },
    })
    expect(config.boundaryOwnership).toEqual([
      { component: "Orders", channel: "database", role: "sink" },
    ])
    const sourceSink = DiagnosticsConfigFactory.fromRecord({
      "REV-007": {
        forbid: [
          { source_channel: " environment ", sink_channel: " filesystem " },
          { source_channel: "", sink_channel: "filesystem" },
          { source_channel: "environment", sink_channel: 2 },
          "invalid",
        ],
      },
    })
    expect(sourceSink.sourceSinkPolicy).toEqual([
      { sourceChannel: "environment", sinkChannel: "filesystem" },
    ])
    expect(DiagnosticsConfigFactory.fromRecord({}).boundaryOwnership).toEqual([])
    expect(DiagnosticsConfigFactory.fromRecord({}).sourceSinkPolicy).toEqual([])
  })

  test("detects a circular component dependency", () => {
    const components = [
      component("CMP-ORDERS", { label: "Orders" }),
      component("CMP-BILLING", { label: "Billing" }),
    ]
    const findings = new DiagnosticsEngine().run({
      elements: [],
      relationships: [],
      entryPoints: [],
      coverage: generatedArchitecture(components, []).coverage,
      architecture: generatedArchitecture(components, [
        generatedRelationship("CMP-ORDERS", "CMP-BILLING", "calls", "src/orders.ts", 4),
        generatedRelationship("CMP-BILLING", "CMP-ORDERS", "calls", "src/billing.ts", 7),
      ]),
    })
    const cycle = findings.find((finding) => finding.rule_id === "ARC-001")
    expect(cycle).toBeDefined()
    expect(cycle?.affected_ids).toEqual(["CMP-BILLING", "CMP-ORDERS"])
    expect(cycle?.evidence.map((item) => item.note)).toEqual([
      "edge CMP-BILLING -> CMP-ORDERS",
      "edge CMP-ORDERS -> CMP-BILLING",
    ])
    expect(cycle?.evidence[0]?.anchor?.file).toBe("src/billing.ts")
    expect(cycle?.confidence).toBe("inferred")
    expect(cycle?.category).toBe("logic_inefficiency")
  })

  test("emits separate component-scoped fan findings", () => {
    const components = [
      component("CMP-HUB", { label: "Hub" }),
      component("CMP-SECOND", { label: "Second hub" }),
      component("CMP-A", { label: "Caller A" }),
      component("CMP-B", { label: "Caller B" }),
      component("CMP-C", { label: "Caller C" }),
    ]
    const relationships = [
      generatedRelationship("CMP-A", "CMP-HUB"),
      generatedRelationship("CMP-B", "CMP-HUB"),
      generatedRelationship("CMP-C", "CMP-HUB"),
      generatedRelationship("CMP-A", "CMP-SECOND"),
      generatedRelationship("CMP-B", "CMP-SECOND"),
      generatedRelationship("CMP-C", "CMP-SECOND"),
    ]
    const findings = new DiagnosticsEngine().run({
      elements: [],
      relationships: [],
      entryPoints: [],
      coverage: generatedArchitecture(components, []).coverage,
      architecture: generatedArchitecture(components, relationships),
      config: { ...DEFAULT_DIAGNOSTICS, fanInThreshold: 2 },
    })
    const fanIn = findings.filter((finding) => finding.rule_id === "ARC-002")
    expect(fanIn).toHaveLength(2)
    expect(
      fanIn
        .map((finding) => finding.affected_ids)
        .flat()
        .sort(),
    ).toEqual(["CMP-HUB", "CMP-SECOND"])
    expect(fanIn.every((finding) => finding.affected_ids.length === 1)).toBe(true)
  })

  test("counts runtime symbols separately for large component findings", () => {
    const large = component("CMP-LARGE", { label: "Large capability" })
    const symbols: GeneratedImplementation["symbols"] = [
      {
        id: "SYM-src/large.ts#first",
        file_id: "FILE-src/large.ts",
        type: "function",
        name: "first",
        qualified_name: "first",
        signature: "first()",
        start_line: 1,
        end_line: 2,
        visibility: "public",
        exported: true,
      },
      {
        id: "SYM-src/large.ts#second",
        file_id: "FILE-src/large.ts",
        type: "function",
        name: "second",
        qualified_name: "second",
        signature: "second()",
        start_line: 3,
        end_line: 4,
        visibility: "public",
        exported: true,
      },
      {
        id: "SYM-src/large.ts#third",
        file_id: "FILE-src/large.ts",
        type: "class",
        name: "Third",
        qualified_name: "Third",
        signature: "class Third",
        start_line: 5,
        end_line: 8,
        visibility: "public",
        exported: true,
      },
      {
        id: "SYM-src/large.ts#Options",
        file_id: "FILE-src/large.ts",
        type: "interface",
        name: "Options",
        qualified_name: "Options",
        signature: "interface Options",
        start_line: 9,
        end_line: 12,
        visibility: "public",
        exported: true,
      },
    ]
    const implementation: GeneratedImplementation = {
      files: [{ id: "FILE-src/large.ts", path: "src/large.ts", language: "typescript" }],
      symbols,
    }
    const mappings: GeneratedMapping[] = symbols.map((symbol) => ({
      id: `MAP-${symbol.id}`,
      conceptual_id: large.id,
      implementation_id: symbol.id,
      confidence: "observed",
      evidence: [],
      provenance: "test",
    }))
    const findings = new DiagnosticsEngine().run({
      elements: [],
      relationships: [],
      entryPoints: [],
      coverage: generatedArchitecture([large], []).coverage,
      architecture: generatedArchitecture([large], []),
      implementation,
      mappings,
      config: { ...DEFAULT_DIAGNOSTICS, maxSymbols: 2 },
    })
    const largeFinding = findings.find((finding) => finding.rule_id === "ARC-004")
    expect(largeFinding).toBeDefined()
    expect(largeFinding?.affected_ids).toEqual([large.id])
    expect(largeFinding?.explanation).toContain("3 runtime symbols")
    expect(largeFinding?.explanation).toContain("1 type declaration")
    expect(largeFinding?.evidence[0]?.anchor?.file).toBe("src/large.ts")
  })

  test("respects thresholds and boundary configuration", () => {
    const elements = [
      element("src/adapters/a.ts", "a", "module"),
      element("src/workbench/b.ts", "b", "module"),
    ]
    const findings = new DiagnosticsEngine().run({
      elements,
      relationships: [relationship("FILE-src/adapters/a.ts", "FILE-src/workbench/b.ts", "imports")],
      entryPoints: [],
      coverage: {
        mapped: [],
        partial: [],
        unmapped: ["CMP-UNMAPPED"],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
      config: {
        ...DEFAULT_DIAGNOSTICS,
        boundaries: [{ from: "src/adapters/**", forbid: ["src/workbench/**"] }],
      },
    })
    expect(findings.some((finding) => finding.rule_id === "ARC-008")).toBe(true)
    const ownership = findings.find((finding) => finding.rule_id === "ARC-012")
    expect(ownership).not.toBeUndefined()
    expect(ownership?.evidence[0]?.ref).toBe("CMP-UNMAPPED")
    expect(ownership?.confidence).toBe("unknown")
    expect(ownership?.recommendation).not.toContain("mapping selector")
  })

  test("flags behavior-bearing components without test evidence", () => {
    const findings = new DiagnosticsEngine().run({
      elements: [],
      relationships: [],
      entryPoints: [],
      coverage: {
        mapped: ["CMP-UNTESTED", "CMP-TESTED", "CMP-NO-BEHAVIOR"],
        partial: [],
        unmapped: [],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
      components: [
        component("CMP-UNTESTED"),
        component("CMP-TESTED", { tests: ["tests/orders.test.ts"] }),
        component("CMP-NO-BEHAVIOR", { entry_points: [], public_surface: [] }),
      ],
    })
    const missing = findings.filter((finding) => finding.rule_id === "ARC-011")
    expect(missing).toHaveLength(1)
    expect(missing[0]?.affected_ids).toEqual(["CMP-UNTESTED"])
    expect(missing[0]?.evidence[0]?.ref).toBe("CMP-UNTESTED")
  })

  test("does not flag member declarations as unused code", () => {
    const member = element("src/a.ts", "value", "property")
    const findings = new DiagnosticsEngine().run({
      elements: [element("src/a.ts", "src/a.ts", "module"), member],
      relationships: [],
      entryPoints: [],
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
    })
    expect(findings.some((finding) => finding.rule_id === "ARC-007")).toBe(false)
  })

  test("does not flag exported or locally referenced constants as unused", () => {
    const exported = { ...element("src/a.ts", "VERSION", "constant"), exported: true }
    const local = { ...element("src/a.ts", "local", "constant") }
    const module = element("src/a.ts", "src/a.ts", "module")
    const findings = new DiagnosticsEngine().run({
      elements: [module, exported, local],
      relationships: [relationship(module.id, local.id, "references")],
      entryPoints: [],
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
    })
    expect(findings.some((finding) => finding.rule_id === "ARC-007")).toBe(false)
  })

  test("does not emit AI-assisted rules deterministically", () => {
    const findings = new DiagnosticsEngine().run({
      elements: [element("src/a.ts", "a")],
      relationships: [],
      entryPoints: [],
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
    })
    expect(findings.every((finding) => finding.family === "deterministic")).toBe(true)
  })
})
