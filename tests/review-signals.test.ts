import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import type {
  IrBehaviorContract,
  IrBoundaries,
  IrElement,
  IrEntryPoint,
  IrLineage,
} from "../src/analysis"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { DiagnosticsConfigFactory } from "../src/diagnostics/config"
import { DiagnosticsEngine } from "../src/diagnostics/engine"
import { ReviewSignalEngine } from "../src/diagnostics/review-engine"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import {
  GeneratedSpecValidator,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "../src/spec"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixture = join(import.meta.dir, "fixtures", "repositories", "review-signals")

function element(id: string, filePath: string, name: string, startLine = 1): IrElement {
  return {
    id,
    type: "function",
    language: "typescript",
    name,
    qualifiedName: name,
    filePath,
    startLine,
    endLine: startLine + 4,
    parentId: null,
    signature: name,
    visibility: "public",
    exported: true,
    references: [],
    calls: [],
    imports: [],
    inheritance: [],
    dataAccess: [],
    confidence: "observed",
    provenance: "test",
  }
}

function behavior(
  symbolId: string,
  overrides: Partial<IrBehaviorContract> = {},
): IrBehaviorContract {
  const anchor = { filePath: "src/a.ts", startLine: 1, startColumn: 1, endLine: 1, endColumn: 5 }
  return {
    id: `BEH-${symbolId}`,
    symbolId,
    ownerId: null,
    entryPointIds: [],
    parameters: [
      {
        name: "input",
        type: "string",
        optional: false,
        rest: false,
        defaultValue: null,
      },
    ],
    returns: [{ text: "input.trim()", anchor, fingerprint: "return", redacted: false }],
    throws: [],
    sideEffects: [],
    dataAccess: [],
    externalCalls: [],
    nodes: [
      { id: "n0", kind: "entry", text: null, anchor },
      {
        id: "n1",
        kind: "call",
        text: { text: "input.trim()", anchor, fingerprint: "call", redacted: false },
        anchor,
      },
      { id: "n2", kind: "exit", text: null, anchor },
    ],
    edges: [
      { sourceId: "n0", targetId: "n1", label: null },
      { sourceId: "n1", targetId: "n2", label: null },
    ],
    tests: [],
    unknowns: [],
    confidence: "observed",
    evidence: [anchor],
    ...overrides,
  }
}

function mapping(implementationId: string, conceptualId: string) {
  return {
    id: `MAP-${conceptualId}-${implementationId}`,
    conceptual_id: conceptualId,
    implementation_id: implementationId,
    confidence: "observed" as const,
    evidence: [],
    provenance: "test",
  }
}

function component(id: string, label: string): GeneratedConceptualElement {
  return {
    id,
    type: "component",
    label,
    label_role: "CAPABILITY",
    label_anchor: label,
    label_evidence: [],
    parent_id: null,
    summary: `${label} component.`,
    confidence: "inferred",
    status: "inferred",
    provenance: "test",
    evidence: [],
    entry_points: [],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
  }
}

function boundaryEndpoint(
  id: string,
  channel: IrBoundaries["endpoints"][number]["channel"],
  role: "source" | "sink",
  identity: string,
): IrBoundaries["endpoints"][number] {
  let kind: IrBoundaries["endpoints"][number]["kind"] = "stream"
  if (channel === "environment") kind = "configuration"
  if (channel === "filesystem") kind = "storage"
  return {
    id,
    kind,
    channel,
    target: { status: "resolved", identity, reason: null },
    roles: [role],
    label: `${channel} ${identity}`,
    evidence: ["anchor"],
    confidence: "inferred",
    unknowns: [],
    expressionFingerprint: identity,
  }
}

function boundaryCrossing(
  id: string,
  endpointId: string,
  role: "source" | "sink",
  ownerId: string,
  line: number,
  operation: IrBoundaries["crossings"][number]["operation"],
): IrBoundaries["crossings"][number] {
  return {
    id,
    endpointId,
    role,
    direction: role === "source" ? "in" : "out",
    owner: { implementationId: ownerId, symbolId: ownerId },
    operation,
    resolution: "resolved",
    basis: "static-inferred",
    evidence: ["anchor"],
    confidence: "inferred",
    unknowns: [],
    source: operation,
    provenance: `analysis:src/io.ts:${line}`,
    line,
    expressionFingerprint: operation,
  }
}

function lineageNode(
  id: string,
  kind: IrLineage["nodes"][number]["kind"],
  ref: string | null,
  label: string,
): IrLineage["nodes"][number] {
  return {
    id,
    kind,
    ref,
    label,
    evidence: [ref ?? id],
    provenance: "test",
    confidence: "inferred",
    unknowns: [],
  }
}

function lineageStep(
  nodeId: string,
  state: IrLineage["paths"][number]["steps"][number]["state"] = null,
): IrLineage["paths"][number]["steps"][number] {
  return {
    node_id: nodeId,
    branch: { condition: null, case: null, edge: null },
    state,
  }
}

describe("deterministic review signals", () => {
  test("detects duplicated nontrivial behavior and ignores tests and trivial contracts", () => {
    const alpha = behavior("SYM-src/a.ts#first", {
      parameters: [
        { name: "input", type: "string", optional: false, rest: false, defaultValue: null },
      ],
    })
    const beta = behavior("SYM-src/b.ts#second", {
      parameters: [
        { name: "value", type: "string", optional: false, rest: false, defaultValue: null },
      ],
      returns: [
        {
          text: "value.trim()",
          anchor: {
            filePath: "src/b.ts",
            startLine: 10,
            startColumn: 1,
            endLine: 10,
            endColumn: 5,
          },
          fingerprint: "return",
          redacted: false,
        },
      ],
      nodes: [
        {
          id: "n0",
          kind: "entry",
          text: null,
          anchor: {
            filePath: "src/b.ts",
            startLine: 10,
            startColumn: 1,
            endLine: 10,
            endColumn: 5,
          },
        },
        {
          id: "n1",
          kind: "call",
          text: {
            text: "value.trim()",
            anchor: {
              filePath: "src/b.ts",
              startLine: 10,
              startColumn: 1,
              endLine: 10,
              endColumn: 5,
            },
            fingerprint: "call",
            redacted: false,
          },
          anchor: {
            filePath: "src/b.ts",
            startLine: 10,
            startColumn: 1,
            endLine: 10,
            endColumn: 5,
          },
        },
        {
          id: "n2",
          kind: "exit",
          text: null,
          anchor: {
            filePath: "src/b.ts",
            startLine: 10,
            startColumn: 1,
            endLine: 10,
            endColumn: 5,
          },
        },
      ],
      evidence: [
        { filePath: "src/b.ts", startLine: 10, startColumn: 1, endLine: 10, endColumn: 5 },
      ],
    })
    const testCopy = behavior("SYM-src/a.test.ts#firstTest", { tests: ["src/a.test.ts"] })
    const trivialA = behavior("SYM-src/a.ts#idA", {
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor: alpha.evidence[0]! },
        { id: "n1", kind: "return", text: null, anchor: alpha.evidence[0]! },
        { id: "n2", kind: "exit", text: null, anchor: alpha.evidence[0]! },
      ],
      returns: [],
    })
    const trivialB = behavior("SYM-src/b.ts#idB", {
      nodes: trivialA.nodes,
      edges: trivialA.edges,
      returns: [],
    })
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [
        element("SYM-src/a.ts#first", "src/a.ts", "first"),
        element("SYM-src/b.ts#second", "src/b.ts", "second"),
      ],
      behaviors: [beta, testCopy, alpha, trivialA, trivialB],
      mappings: [mapping("SYM-src/a.ts#first", "CMP-A"), mapping("SYM-src/b.ts#second", "CMP-A")],
    })
    const duplicates = findings.filter((finding) => finding.rule_id === "REV-001")
    expect(duplicates).toHaveLength(1)
    const finding = duplicates[0]!
    expect(finding.category).toBe("duplicate_behavior")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-001-")
    expect(finding.affected_ids).toEqual(["SYM-src/a.ts#first", "SYM-src/b.ts#second"])
    expect(finding.scope.component_id).toBe("CMP-A")
    expect(finding.evidence.map((item) => item.ref)).toEqual([
      "BEH-SYM-src/a.ts#first",
      "BEH-SYM-src/b.ts#second",
    ])
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Normalized structural similarity does not prove identical intent.",
    ])
    const reordered = engine.run({
      elements: [],
      behaviors: [alpha, beta],
      mappings: [mapping("SYM-src/b.ts#second", "CMP-A"), mapping("SYM-src/a.ts#first", "CMP-A")],
    })[0]!
    expect(reordered.id).toBe(finding.id)
    expect(reordered.scope.component_id).toBe("CMP-A")
    const unscoped = engine.run({ behaviors: [alpha, beta] })[0]!
    expect(unscoped.scope.component_id).toBeNull()
    expect(unscoped.id).not.toBe(finding.id)
  })

  test("reports configured boundary ownership violations with crossing evidence", () => {
    const anchor = { file: "src/io.ts", line: 12 }
    const ownership = component("CMP-INGEST", "Ingest")
    const boundaries: IrBoundaries = {
      endpoints: [
        {
          id: "BND-env",
          kind: "configuration",
          channel: "environment",
          target: { status: "resolved", identity: "TARGET", reason: null },
          roles: ["source"],
          label: "environment TARGET",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          expressionFingerprint: "process.env.TARGET",
        },
      ],
      crossings: [
        {
          id: "CROSS-env",
          endpointId: "BND-env",
          role: "source",
          direction: "in",
          owner: { implementationId: "SYM-src/io.ts#ingest", symbolId: "SYM-src/io.ts#ingest" },
          operation: "read",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          source: "process.env.TARGET",
          provenance: "analysis:src/io.ts:12",
          line: 12,
          expressionFingerprint: "process.env.TARGET",
        },
      ],
    }
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [element("SYM-src/io.ts#ingest", "src/io.ts", "ingest", 10)],
      boundaries,
      components: [ownership],
      mappings: [
        mapping("SYM-src/io.ts#ingest", "CMP-INGEST"),
        mapping("SYM-src/io.ts#ingest", "DATA-ENV"),
      ],
      boundaryOwnership: [{ component: "Ingest", channel: "environment", role: "source" }],
    })
    const violations = findings.filter((finding) => finding.rule_id === "REV-006")
    expect(violations).toHaveLength(1)
    const finding = violations[0]!
    expect(finding.category).toBe("boundary_violation")
    expect(finding.id).toStartWith("FIND-REV-006-")
    expect(finding.scope.component_id).toBe("CMP-INGEST")
    expect(finding.affected_ids).toEqual(["CROSS-env"])
    expect(finding.evidence).toEqual([
      {
        ref: "CROSS-env",
        anchor,
        note: "resolved environment source crossing forbidden for Ingest",
      },
    ])
    expect(finding.explanation).toContain("Ingest")
    expect(finding.recommendation).toContain("boundary access")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Configured boundary ownership is review policy, not proof of runtime behavior.",
    ])
    const noMatch = engine
      .run({
        elements: [element("SYM-src/io.ts#ingest", "src/io.ts", "ingest", 10)],
        boundaries,
        components: [ownership],
        mappings: [mapping("SYM-src/io.ts#ingest", "CMP-INGEST")],
        boundaryOwnership: [{ component: "CMP-INGEST", channel: "database", role: "sink" }],
      })
      .filter((item) => item.rule_id === "REV-006")
    expect(noMatch).toEqual([])
  })

  test("detects scattered behavior across distinct components without duplicating it", () => {
    const alpha = behavior("SYM-src/a.ts#first")
    const beta = behavior("SYM-src/b.ts#second")
    const gamma = behavior("SYM-src/c.ts#third")
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [
        element("SYM-src/a.ts#first", "src/a.ts", "first"),
        element("SYM-src/b.ts#second", "src/b.ts", "second"),
      ],
      behaviors: [gamma, beta, alpha],
      components: [component("CMP-ORDERS", "Orders"), component("CMP-BILLING", "Billing")],
      mappings: [
        mapping("SYM-src/a.ts#first", "CMP-ORDERS"),
        mapping("SYM-src/b.ts#second", "CMP-BILLING"),
        mapping("SYM-src/b.ts#second", "IFACE-API-billing"),
      ],
    })
    expect(findings.some((finding) => finding.rule_id === "REV-001")).toBe(false)
    const scattered = findings.filter((finding) => finding.rule_id === "REV-005")
    expect(scattered).toHaveLength(1)
    const finding = scattered[0]!
    expect(finding.category).toBe("scattered_behavior")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-005-")
    expect(finding.scope.component_id).toBeNull()
    expect(finding.affected_ids).toEqual([
      "SYM-src/a.ts#first",
      "SYM-src/b.ts#second",
      "SYM-src/c.ts#third",
    ])
    expect(finding.explanation).toContain("Orders")
    expect(finding.explanation).toContain("Billing")
    expect(finding.evidence.map((item) => item.note)).toContain(
      "normalized behavior structure matches this group in Orders",
    )
    expect(finding.evidence.map((item) => item.note)).toContain(
      "normalized behavior structure matches this group; owner is unmapped",
    )
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Normalized structural similarity does not prove identical intent.",
      "Separate component ownership is inferred from the derived architecture and does not prove unrelated human ownership.",
      "Some duplicated symbols have no conceptual component mapping.",
    ])
    const reordered = engine.run({
      behaviors: [alpha, beta],
      components: [component("CMP-BILLING", "Billing"), component("CMP-ORDERS", "Orders")],
      mappings: [
        mapping("SYM-src/b.ts#second", "CMP-BILLING"),
        mapping("SYM-src/a.ts#first", "CMP-ORDERS"),
      ],
    })[0]!
    expect(reordered.id).toStartWith("FIND-REV-005-")
    expect(reordered.explanation).not.toContain("Orders, Billing")
    expect(reordered.explanation).toContain("Billing, Orders")
  })

  test("reports shared boundary ownership across distinct components", () => {
    const boundaries: IrBoundaries = {
      endpoints: [
        {
          id: "BND-env",
          kind: "configuration",
          channel: "environment",
          target: { status: "resolved", identity: "SHARED", reason: null },
          roles: ["source"],
          label: "environment SHARED",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          expressionFingerprint: "process.env.SHARED",
        },
      ],
      crossings: [
        {
          id: "CROSS-a",
          endpointId: "BND-env",
          role: "source",
          direction: "in",
          owner: { implementationId: "SYM-src/a.ts#readA", symbolId: "SYM-src/a.ts#readA" },
          operation: "read",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          source: "process.env.SHARED",
          provenance: "analysis:src/a.ts:12",
          line: 12,
          expressionFingerprint: "process.env.SHARED",
        },
        {
          id: "CROSS-b",
          endpointId: "BND-env",
          role: "source",
          direction: "in",
          owner: { implementationId: "SYM-src/b.ts#readB", symbolId: "SYM-src/b.ts#readB" },
          operation: "read",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          source: "process.env.SHARED",
          provenance: "analysis:src/b.ts:9",
          line: 9,
          expressionFingerprint: "process.env.SHARED",
        },
      ],
    }
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [
        element("SYM-src/a.ts#readA", "src/a.ts", "readA", 10),
        element("SYM-src/b.ts#readB", "src/b.ts", "readB", 8),
      ],
      boundaries,
      components: [component("CMP-A", "Orders"), component("CMP-B", "Billing")],
      mappings: [mapping("SYM-src/a.ts#readA", "CMP-A"), mapping("SYM-src/b.ts#readB", "CMP-B")],
    })
    const shared = findings.filter((finding) => finding.rule_id === "REV-009")
    expect(shared).toHaveLength(1)
    const finding = shared[0]!
    expect(finding.category).toBe("boundary_violation")
    expect(finding.id).toStartWith("FIND-REV-009-")
    expect(finding.scope.component_id).toBeNull()
    expect(finding.affected_ids).toEqual(["CROSS-a", "CROSS-b"])
    expect(finding.evidence).toEqual([
      {
        ref: "CROSS-a",
        anchor: { file: "src/a.ts", line: 12 },
        note: "resolved environment source crossing owned by Orders",
      },
      {
        ref: "CROSS-b",
        anchor: { file: "src/b.ts", line: 9 },
        note: "resolved environment source crossing owned by Billing",
      },
    ])
    expect(finding.explanation).toContain("Billing, Orders")
    expect(finding.explanation).toContain("environment SHARED")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toContain(
      "Shared boundary access is derived from component mappings and may be intentional through a shared interface or capability.",
    )
    const sameOwner = engine
      .run({
        elements: [
          element("SYM-src/a.ts#readA", "src/a.ts", "readA", 10),
          element("SYM-src/b.ts#readB", "src/b.ts", "readB", 8),
        ],
        boundaries,
        components: [component("CMP-A", "Orders")],
        mappings: [mapping("SYM-src/a.ts#readA", "CMP-A"), mapping("SYM-src/b.ts#readB", "CMP-A")],
      })
      .filter((item) => item.rule_id === "REV-009")
    expect(sameOwner).toEqual([])
  })

  test("detects mixed source and sink boundary responsibility without policy", () => {
    const boundaries: IrBoundaries = {
      endpoints: [
        boundaryEndpoint("BND-env", "environment", "source", "TARGET"),
        boundaryEndpoint("BND-file", "filesystem", "sink", "out.txt"),
      ],
      crossings: [
        boundaryCrossing("CROSS-sink", "BND-file", "sink", "SYM-src/io.ts#relay", 13, "write"),
        boundaryCrossing("CROSS-source", "BND-env", "source", "SYM-src/io.ts#relay", 12, "read"),
      ],
    }
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [element("SYM-src/io.ts#relay", "src/io.ts", "relay", 10)],
      boundaries,
      components: [component("CMP-RELAY", "Relay")],
      mappings: [mapping("SYM-src/io.ts#relay", "CMP-RELAY")],
    })
    const mixed = findings.filter((finding) => finding.rule_id === "REV-010")
    expect(mixed).toHaveLength(1)
    const finding = mixed[0]!
    expect(finding.category).toBe("boundary_violation")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-010-")
    expect(finding.scope.symbol_id).toBe("SYM-src/io.ts#relay")
    expect(finding.affected_ids).toEqual(["CROSS-sink", "CROSS-source"])
    expect(finding.evidence).toEqual([
      {
        ref: "CROSS-sink",
        anchor: { file: "src/io.ts", line: 13 },
        note: "resolved filesystem sink crossing handled by relay",
      },
      {
        ref: "CROSS-source",
        anchor: { file: "src/io.ts", line: 12 },
        note: "resolved environment source crossing handled by relay",
      },
    ])
    expect(finding.explanation).toContain("relay")
    expect(finding.explanation).toContain("environment")
    expect(finding.explanation).toContain("filesystem")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Mixed source and sink boundary responsibilities are static structure and may be intentional for a focused adapter or relay.",
    ])
    const reordered = engine.run({
      elements: [element("SYM-src/io.ts#relay", "src/io.ts", "relay", 10)],
      boundaries: {
        endpoints: [...boundaries.endpoints].reverse(),
        crossings: [...boundaries.crossings].reverse(),
      },
      components: [component("CMP-RELAY", "Relay")],
      mappings: [mapping("SYM-src/io.ts#relay", "CMP-RELAY")],
    })[0]!
    expect(reordered.id).toBe(finding.id)
    const sourceOnly = engine
      .run({
        elements: [element("SYM-src/io.ts#relay", "src/io.ts", "relay", 10)],
        boundaries: {
          endpoints: [boundaries.endpoints[0]!],
          crossings: [boundaries.crossings[1]!],
        },
        components: [component("CMP-RELAY", "Relay")],
        mappings: [mapping("SYM-src/io.ts#relay", "CMP-RELAY")],
      })
      .filter((item) => item.rule_id === "REV-010")
    expect(sourceOnly).toEqual([])
  })

  test("detects single-owner source-to-sink boundary bypass on complete lineage paths", () => {
    const relayId = "SYM-src/io.ts#relay"
    const relayBehavior = "BEH-SYM-src/io.ts#relay"
    const boundaries: IrBoundaries = {
      endpoints: [
        boundaryEndpoint("BND-env", "environment", "source", "TARGET"),
        boundaryEndpoint("BND-file", "filesystem", "sink", "out.txt"),
      ],
      crossings: [
        boundaryCrossing("CROSS-source", "BND-env", "source", relayId, 12, "read"),
        boundaryCrossing("CROSS-sink", "BND-file", "sink", relayId, 13, "write"),
      ],
    }
    const lineage: IrLineage = {
      nodes: [
        lineageNode("LN-source", "crossing", "CROSS-source", "source read TARGET"),
        lineageNode("LN-relay", "callable", relayBehavior, "relay"),
        lineageNode("LN-declare", "state", "relay#1", "declare target"),
        lineageNode("LN-sink", "crossing", "CROSS-sink", "sink write out.txt"),
      ],
      paths: [
        {
          id: "LIN-relay",
          entry_point_id: "ENTRY-cli-relay",
          source_crossing_id: "CROSS-source",
          sink_crossing_id: "CROSS-sink",
          status: "complete",
          steps: [
            lineageStep("LN-source"),
            lineageStep("LN-relay"),
            lineageStep("LN-declare", { operation: "declare", target: "target", ref: relayId }),
            lineageStep("LN-sink"),
          ],
          unknowns: [],
          evidence: ["CROSS-source", "CROSS-sink"],
          confidence: "inferred",
        },
      ],
    }
    const entryPoints: IrEntryPoint[] = [
      {
        id: "ENTRY-cli-relay",
        nodeId: relayId,
        kind: "cli",
        label: "relay",
        provenance: "test",
        confidence: "observed",
        metadata: {},
      },
    ]
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [element(relayId, "src/io.ts", "relay", 10)],
      entryPoints,
      behaviors: [behavior(relayId)],
      boundaries,
      lineage,
      components: [component("CMP-RELAY", "Relay")],
      mappings: [mapping(relayId, "CMP-RELAY")],
    })
    const bypassed = findings.filter((finding) => finding.rule_id === "REV-011")
    expect(bypassed).toHaveLength(1)
    const finding = bypassed[0]!
    expect(finding.category).toBe("boundary_bypass")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-011-")
    expect(finding.scope.entry_point_id).toBe("ENTRY-cli-relay")
    expect(finding.affected_ids).toEqual(["LIN-relay"])
    expect(finding.evidence).toEqual([
      {
        ref: "LIN-relay",
        anchor: { file: "src/io.ts", line: 12 },
        note: "complete lineage path environment -> filesystem stays within Relay",
      },
    ])
    expect(finding.explanation).toContain("relay")
    expect(finding.explanation).toContain("Relay")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Single-owner source-to-sink pass-through is static evidence and may be an intentional adapter, relay, or interface implementation.",
    ])
    const otherId = "SYM-src/other.ts#other"
    const withOtherCallable: IrLineage = {
      nodes: [
        ...lineage.nodes,
        lineageNode("LN-other", "callable", "BEH-SYM-src/other.ts#other", "other"),
      ],
      paths: [
        {
          ...lineage.paths[0]!,
          steps: [
            lineageStep("LN-source"),
            lineageStep("LN-relay"),
            lineageStep("LN-other"),
            lineageStep("LN-sink"),
          ],
        },
      ],
    }
    const crossed = engine
      .run({
        elements: [
          element(relayId, "src/io.ts", "relay", 10),
          element(otherId, "src/other.ts", "other", 1),
        ],
        entryPoints,
        behaviors: [behavior(relayId), behavior(otherId)],
        boundaries,
        lineage: withOtherCallable,
        components: [component("CMP-RELAY", "Relay"), component("CMP-OTHER", "Other")],
        mappings: [mapping(relayId, "CMP-RELAY"), mapping(otherId, "CMP-OTHER")],
      })
      .filter((item) => item.rule_id === "REV-011")
    expect(crossed).toEqual([])
    const incomplete = engine
      .run({
        elements: [element(relayId, "src/io.ts", "relay", 10)],
        entryPoints,
        behaviors: [behavior(relayId)],
        boundaries,
        lineage: {
          nodes: lineage.nodes,
          paths: [{ ...lineage.paths[0]!, status: "unresolved" }],
        },
        components: [component("CMP-RELAY", "Relay")],
        mappings: [mapping(relayId, "CMP-RELAY")],
      })
      .filter((item) => item.rule_id === "REV-011")
    expect(incomplete).toEqual([])
  })

  test("detects direct cross-component boundary leaks without observed processing", () => {
    const leakId = "SYM-src/leak.ts#leak"
    const forwardId = "SYM-src/forward.ts#printValue"
    const leakBehavior = "BEH-SYM-src/leak.ts#leak"
    const forwardBehavior = "BEH-SYM-src/forward.ts#printValue"
    const boundaries: IrBoundaries = {
      endpoints: [
        boundaryEndpoint("BND-env", "environment", "source", "TARGET"),
        boundaryEndpoint("BND-stdout", "stdout", "sink", "stdout"),
      ],
      crossings: [
        boundaryCrossing("CROSS-source", "BND-env", "source", leakId, 4, "read"),
        boundaryCrossing("CROSS-sink", "BND-stdout", "sink", forwardId, 3, "write"),
      ],
    }
    const lineage: IrLineage = {
      nodes: [
        lineageNode("LN-source", "crossing", "CROSS-source", "source read TARGET"),
        lineageNode("LN-leak", "callable", leakBehavior, "leak"),
        lineageNode("LN-declare-a", "state", "leak#1", "declare value"),
        lineageNode("LN-forward", "callable", forwardBehavior, "printValue"),
        lineageNode("LN-declare-b", "state", "forward#1", "declare payload"),
        lineageNode("LN-sink", "crossing", "CROSS-sink", "sink write stdout"),
      ],
      paths: [
        {
          id: "LIN-leak",
          entry_point_id: "ENTRY-cli-leak",
          source_crossing_id: "CROSS-source",
          sink_crossing_id: "CROSS-sink",
          status: "complete",
          steps: [
            lineageStep("LN-source"),
            lineageStep("LN-leak"),
            lineageStep("LN-declare-a", { operation: "declare", target: "value", ref: leakId }),
            lineageStep("LN-forward"),
            lineageStep("LN-declare-b", {
              operation: "declare",
              target: "payload",
              ref: forwardId,
            }),
            lineageStep("LN-sink"),
          ],
          unknowns: [],
          evidence: ["CROSS-source", "CROSS-sink"],
          confidence: "inferred",
        },
      ],
    }
    const entryPoints: IrEntryPoint[] = [
      {
        id: "ENTRY-cli-leak",
        nodeId: leakId,
        kind: "cli",
        label: "leak",
        provenance: "test",
        confidence: "observed",
        metadata: {},
      },
    ]
    const engine = new ReviewSignalEngine()
    const input = {
      elements: [
        element(leakId, "src/leak.ts", "leak", 1),
        element(forwardId, "src/forward.ts", "printValue", 1),
      ],
      entryPoints,
      behaviors: [behavior(leakId), behavior(forwardId)],
      boundaries,
      lineage,
      components: [component("CMP-LEAK", "Leak"), component("CMP-FORWARD", "Forward")],
      mappings: [mapping(leakId, "CMP-LEAK"), mapping(forwardId, "CMP-FORWARD")],
    }
    const findings = engine.run(input)
    const leaks = findings.filter((finding) => finding.rule_id === "REV-012")
    expect(leaks).toHaveLength(1)
    const finding = leaks[0]!
    expect(finding.category).toBe("boundary_violation")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-012-")
    expect(finding.scope.entry_point_id).toBe("ENTRY-cli-leak")
    expect(finding.affected_ids).toEqual(["LIN-leak"])
    expect(finding.evidence).toEqual([
      {
        ref: "LIN-leak",
        anchor: { file: "src/leak.ts", line: 4 },
        note: "complete lineage path environment -> stdout passes from Leak to Forward without observed processing",
      },
    ])
    expect(finding.explanation).toContain("Leak")
    expect(finding.explanation).toContain("Forward")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Direct cross-component source-to-sink flow is static evidence; component decomposition may differ from intended boundaries and delegation may be intentional.",
    ])
    const withCondition = engine
      .run({
        ...input,
        lineage: {
          nodes: [
            ...lineage.nodes,
            lineageNode("LN-condition", "condition", "leak#2", "value.length === 0"),
          ],
          paths: [
            {
              ...lineage.paths[0]!,
              steps: [
                lineageStep("LN-source"),
                lineageStep("LN-leak"),
                lineageStep("LN-condition"),
                lineageStep("LN-forward"),
                lineageStep("LN-sink"),
              ],
            },
          ],
        },
      })
      .filter((item) => item.rule_id === "REV-012")
    expect(withCondition).toEqual([])
    const withWrite = engine
      .run({
        ...input,
        lineage: {
          nodes: lineage.nodes,
          paths: [
            {
              ...lineage.paths[0]!,
              steps: [
                lineageStep("LN-source"),
                lineageStep("LN-leak"),
                lineageStep("LN-declare-a", {
                  operation: "write",
                  target: "value",
                  ref: leakId,
                }),
                lineageStep("LN-forward"),
                lineageStep("LN-sink"),
              ],
            },
          ],
        },
      })
      .filter((item) => item.rule_id === "REV-012")
    expect(withWrite).toEqual([])
    const sameComponent = engine
      .run({
        ...input,
        mappings: [mapping(leakId, "CMP-LEAK"), mapping(forwardId, "CMP-LEAK")],
      })
      .filter((item) => item.rule_id === "REV-012")
    expect(sameComponent).toEqual([])
  })

  test("reports repeated boundary work within one callable with access evidence", () => {
    const anchor = { filePath: "src/a.ts", startLine: 1, startColumn: 1, endLine: 1, endColumn: 5 }
    const repeated = behavior("SYM-src/a.ts#repeat", {
      parameters: [
        { name: "path", type: "string", optional: false, rest: false, defaultValue: null },
      ],
      dataAccess: [
        { kind: "read", channel: "filesystem", source: "readFile", target: "config.json", line: 4 },
        { kind: "read", channel: "filesystem", source: "readFile", target: "config.json", line: 5 },
        { kind: "write", channel: "filesystem", source: "writeFile", target: "out.txt", line: 6 },
      ],
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        {
          id: "n1",
          kind: "declaration",
          text: {
            text: 'first = await readFile("config.json")',
            anchor,
            fingerprint: "a",
            redacted: false,
          },
          anchor: { ...anchor, startLine: 4, endLine: 4 },
        },
        {
          id: "n2",
          kind: "declaration",
          text: {
            text: 'second = await readFile("config.json")',
            anchor,
            fingerprint: "b",
            redacted: false,
          },
          anchor: { ...anchor, startLine: 5, endLine: 5 },
        },
        { id: "n3", kind: "exit", text: null, anchor },
      ],
      edges: [
        { sourceId: "n0", targetId: "n1", label: null },
        { sourceId: "n1", targetId: "n2", label: null },
        { sourceId: "n2", targetId: "n3", label: null },
      ],
    })
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({
        elements: [element("SYM-src/a.ts#repeat", "src/a.ts", "repeat", 1)],
        behaviors: [repeated],
      })
      .filter((finding) => finding.rule_id === "REV-008")
    expect(findings).toHaveLength(1)
    const finding = findings[0]!
    expect(finding.category).toBe("logic_inefficiency")
    expect(finding.id).toStartWith("FIND-REV-008-")
    expect(finding.scope.symbol_id).toBe("SYM-src/a.ts#repeat")
    expect(finding.affected_ids).toEqual(["BEH-SYM-src/a.ts#repeat"])
    expect(finding.evidence.map((item) => item.anchor?.line)).toEqual([4, 5])
    expect(finding.evidence.every((item) => item.ref === "BEH-SYM-src/a.ts#repeat")).toBe(true)
    expect(finding.explanation).toContain("repeat")
    expect(finding.explanation).toContain("filesystem")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Repeated static access does not prove redundant runtime work; branches, retries, or intentional freshness may justify it.",
    ])
    const distinct = behavior("SYM-src/a.ts#distinct", {
      dataAccess: [
        { kind: "read", channel: "filesystem", source: "readFile", target: "a.txt", line: 4 },
        { kind: "read", channel: "filesystem", source: "readFile", target: "b.txt", line: 5 },
      ],
      nodes: repeated.nodes,
      edges: repeated.edges,
    })
    expect(
      engine
        .run({
          elements: [element("SYM-src/a.ts#distinct", "src/a.ts", "distinct")],
          behaviors: [distinct],
        })
        .filter((item) => item.rule_id === "REV-008"),
    ).toEqual([])
  })

  test("reports configured unexpected source-to-sink paths with lineage evidence", () => {
    const anchor = { file: "src/io.ts", line: 12 }
    const boundaries: IrBoundaries = {
      endpoints: [
        {
          id: "BND-source",
          kind: "configuration",
          channel: "environment",
          target: { status: "resolved", identity: "TARGET", reason: null },
          roles: ["source"],
          label: "environment TARGET",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          expressionFingerprint: "process.env.TARGET",
        },
        {
          id: "BND-sink",
          kind: "storage",
          channel: "filesystem",
          target: { status: "resolved", identity: "out.txt", reason: null },
          roles: ["sink"],
          label: "filesystem out.txt",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          expressionFingerprint: "writeFile",
        },
      ],
      crossings: [
        {
          id: "CROSS-source",
          endpointId: "BND-source",
          role: "source",
          direction: "in",
          owner: { implementationId: "SYM-src/io.ts#ingest", symbolId: "SYM-src/io.ts#ingest" },
          operation: "read",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          source: "process.env.TARGET",
          provenance: "analysis:src/io.ts:12",
          line: 12,
          expressionFingerprint: "process.env.TARGET",
        },
        {
          id: "CROSS-sink",
          endpointId: "BND-sink",
          role: "sink",
          direction: "out",
          owner: { implementationId: "SYM-src/io.ts#ingest", symbolId: "SYM-src/io.ts#ingest" },
          operation: "write",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          source: "writeFile",
          provenance: "analysis:src/io.ts:13",
          line: 13,
          expressionFingerprint: "writeFile",
        },
      ],
    }
    const lineage: IrLineage = {
      nodes: [],
      paths: [
        {
          id: "LIN-env-fs",
          entry_point_id: "ENTRY-cli-run",
          source_crossing_id: "CROSS-source",
          sink_crossing_id: "CROSS-sink",
          status: "complete",
          steps: [],
          unknowns: [],
          evidence: ["CROSS-source", "CROSS-sink"],
          confidence: "inferred",
        },
      ],
    }
    const entryPoints: IrEntryPoint[] = [
      {
        id: "ENTRY-cli-run",
        nodeId: "SYM-src/io.ts#ingest",
        kind: "cli",
        label: "run",
        provenance: "test",
        confidence: "observed",
        metadata: {},
      },
    ]
    const engine = new ReviewSignalEngine()
    const findings = engine.run({
      elements: [element("SYM-src/io.ts#ingest", "src/io.ts", "ingest", 10)],
      entryPoints,
      boundaries,
      lineage,
      sourceSinkPolicy: [{ sourceChannel: "environment", sinkChannel: "filesystem" }],
    })
    const unexpected = findings.filter((finding) => finding.rule_id === "REV-007")
    expect(unexpected).toHaveLength(1)
    const finding = unexpected[0]!
    expect(finding.category).toBe("unexpected_lineage")
    expect(finding.id).toStartWith("FIND-REV-007-")
    expect(finding.scope.entry_point_id).toBe("ENTRY-cli-run")
    expect(finding.affected_ids).toEqual(["LIN-env-fs"])
    expect(finding.evidence).toEqual([
      {
        ref: "LIN-env-fs",
        anchor,
        note: "complete lineage path environment -> filesystem",
      },
    ])
    expect(finding.explanation).toContain("run")
    expect(finding.explanation).toContain("environment to filesystem")
    expect(finding.recommendation).toContain("source-to-sink policy")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Configured source-to-sink policy is review intent, not proof of runtime behavior.",
    ])
    const noMatch = engine
      .run({
        elements: [element("SYM-src/io.ts#ingest", "src/io.ts", "ingest", 10)],
        entryPoints,
        boundaries,
        lineage,
        sourceSinkPolicy: [{ sourceChannel: "environment", sinkChannel: "http" }],
      })
      .filter((item) => item.rule_id === "REV-007")
    expect(noMatch).toEqual([])
  })

  test("groups unresolved boundary crossings by owner and channel", () => {
    const anchor = { file: "src/io.ts", line: 12 }
    const boundaries: IrBoundaries = {
      endpoints: [
        {
          id: "BND-unknown",
          kind: "network",
          channel: "unknown",
          target: { status: "unresolved", identity: null, reason: "dynamic" },
          roles: ["source"],
          label: "dynamic network source",
          evidence: ["anchor"],
          confidence: "ambiguous",
          unknowns: ["unresolved network target (dynamic)"],
          expressionFingerprint: "fetch(target)",
        },
        {
          id: "BND-env",
          kind: "configuration",
          channel: "environment",
          target: { status: "resolved", identity: "TARGET", reason: null },
          roles: ["source"],
          label: "environment TARGET",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          expressionFingerprint: null,
        },
      ],
      crossings: [
        {
          id: "CROSS-unresolved",
          endpointId: "BND-unknown",
          role: "source",
          direction: "in",
          owner: { implementationId: "SYM-src/io.ts#ingest", symbolId: "SYM-src/io.ts#ingest" },
          operation: "send",
          resolution: "unresolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "ambiguous",
          unknowns: ["unresolved network target (dynamic)"],
          source: "fetch",
          provenance: "analysis:src/io.ts:12",
          line: 12,
          expressionFingerprint: "fetch(target)",
        },
        {
          id: "CROSS-resolved",
          endpointId: "BND-env",
          role: "source",
          direction: "in",
          owner: { implementationId: "SYM-src/io.ts#ingest", symbolId: "SYM-src/io.ts#ingest" },
          operation: "read",
          resolution: "resolved",
          basis: "static-inferred",
          evidence: ["anchor"],
          confidence: "inferred",
          unknowns: [],
          source: "process.env.TARGET",
          provenance: "analysis:src/io.ts:11",
          line: 11,
          expressionFingerprint: "process.env.TARGET",
        },
      ],
    }
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({
        elements: [element("SYM-src/io.ts#ingest", "src/io.ts", "ingest", 10)],
        boundaries,
        mappings: [mapping("SYM-src/io.ts#ingest", "CMP-IO")],
      })
      .filter((finding) => finding.rule_id === "REV-002")
    expect(findings).toHaveLength(1)
    const finding = findings[0]!
    expect(finding.category).toBe("unknown_boundary")
    expect(finding.scope.component_id).toBe("CMP-IO")
    expect(finding.affected_ids).toEqual(["CROSS-unresolved"])
    expect(finding.evidence).toEqual([
      {
        ref: "CROSS-unresolved",
        anchor,
        note: "unresolved unknown source crossing",
      },
    ])
    expect(finding.confidence).toBe("ambiguous")
    expect(finding.unknowns).toContain("unresolved network target (dynamic)")
    expect(finding.unknowns).toContain("target unresolved: dynamic")
    expect(finding.explanation).toContain("ingest")
  })

  test("reports direct pass-through wrappers as unnecessary indirection", () => {
    const anchor = {
      filePath: "src/a.ts",
      startLine: 8,
      startColumn: 1,
      endLine: 8,
      endColumn: 5,
    }
    const helperId = "SYM-src/a.ts#helper"
    const wrapperId = "SYM-src/a.ts#wrapper"
    const wrapper = behavior(wrapperId, {
      parameters: [
        { name: "value", type: "string", optional: false, rest: false, defaultValue: null },
      ],
      returns: [{ text: "helper(value)", anchor, fingerprint: "return", redacted: false }],
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        {
          id: "n1",
          kind: "return",
          text: { text: "helper(value)", anchor, fingerprint: "return", redacted: false },
          anchor,
        },
        { id: "n2", kind: "exit", text: null, anchor },
      ],
      edges: [{ sourceId: "n0", targetId: "n1", label: null }],
      evidence: [anchor],
    })
    const helperElement = element(helperId, "src/a.ts", "helper", 1)
    const wrapperElement = {
      ...element(wrapperId, "src/a.ts", "wrapper", 8),
      calls: [
        {
          target: helperId,
          name: "helper",
          state: "resolved" as const,
          confidence: "observed" as const,
          provenance: "test",
        },
      ],
    }
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({ elements: [helperElement, wrapperElement], behaviors: [wrapper] })
      .filter((finding) => finding.rule_id === "REV-013")
    expect(findings).toHaveLength(1)
    const finding = findings[0]!
    expect(finding.category).toBe("logic_inefficiency")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-013-")
    expect(finding.scope.symbol_id).toBe(wrapperId)
    expect(finding.affected_ids).toEqual([wrapper.id])
    expect(finding.evidence).toEqual([
      {
        ref: wrapper.id,
        anchor: { file: "src/a.ts", line: 8 },
        note: "direct pass-through call to helper",
      },
    ])
    expect(finding.explanation).toContain("wrapper")
    expect(finding.explanation).toContain("helper")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Static pass-through structure does not prove the wrapper is unnecessary; interface conformance, dependency inversion, framework hooks, or instrumentation may require it.",
    ])
    const transformed = {
      ...wrapper,
      returns: [{ text: "helper(value.trim())", anchor, fingerprint: "return", redacted: false }],
      nodes: [
        wrapper.nodes[0]!,
        {
          id: "n1",
          kind: "return" as const,
          text: {
            text: "helper(value.trim())",
            anchor,
            fingerprint: "return",
            redacted: false,
          },
          anchor,
        },
        wrapper.nodes[2]!,
      ],
    }
    expect(
      engine
        .run({ elements: [helperElement, wrapperElement], behaviors: [transformed] })
        .filter((item) => item.rule_id === "REV-013"),
    ).toEqual([])
    const testWrapper = { ...wrapper, id: "BEH-test-wrapper", tests: ["src/a.test.ts"] }
    expect(
      engine
        .run({ elements: [helperElement, wrapperElement], behaviors: [testWrapper] })
        .filter((item) => item.rule_id === "REV-013"),
    ).toEqual([])
  })

  test("reports repeated control conditions within one callable", () => {
    const anchor = { filePath: "src/a.ts", startLine: 3, startColumn: 1, endLine: 3, endColumn: 5 }
    const conditionNode = (
      id: string,
      kind: "if" | "loop",
      text: string,
      line: number,
    ): IrBehaviorContract["nodes"][number] => ({
      id,
      kind,
      text: {
        text,
        anchor: { ...anchor, startLine: line, endLine: line },
        fingerprint: text,
        redacted: false,
      },
      anchor: { ...anchor, startLine: line, endLine: line },
    })
    const elementAnchor = {
      filePath: "src/a.ts",
      startLine: 1,
      startColumn: 1,
      endLine: 9,
      endColumn: 2,
    }
    const repeated = behavior("SYM-src/a.ts#decide", {
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor: elementAnchor },
        conditionNode("n1", "if", "value > 10", 3),
        conditionNode("n2", "if", "value > 10", 6),
        { id: "n3", kind: "exit", text: null, anchor: elementAnchor },
      ],
      edges: [
        { sourceId: "n0", targetId: "n1", label: null },
        { sourceId: "n2", targetId: "n3", label: null },
      ],
      evidence: [elementAnchor],
    })
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({
        elements: [element("SYM-src/a.ts#decide", "src/a.ts", "decide", 1)],
        behaviors: [repeated],
      })
      .filter((finding) => finding.rule_id === "REV-014")
    expect(findings).toHaveLength(1)
    const finding = findings[0]!
    expect(finding.category).toBe("logic_inefficiency")
    expect(finding.id).toStartWith("FIND-REV-014-")
    expect(finding.scope.symbol_id).toBe("SYM-src/a.ts#decide")
    expect(finding.affected_ids).toEqual([repeated.id])
    expect(finding.evidence.map((item) => item.anchor?.line)).toEqual([3, 6])
    expect(finding.evidence.every((item) => item.ref === repeated.id)).toBe(true)
    expect(finding.explanation).toContain("decide")
    expect(finding.explanation).toContain("value > 10")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Repeated static conditions do not prove redundant runtime evaluation; state mutation, retries, or separate branches may justify rechecking.",
    ])
    const distinct = {
      ...repeated,
      nodes: [
        repeated.nodes[0]!,
        repeated.nodes[1]!,
        conditionNode("n2", "if", "value < 0", 6),
        repeated.nodes[3]!,
      ],
    }
    expect(
      engine
        .run({
          elements: [element("SYM-src/a.ts#decide", "src/a.ts", "decide", 1)],
          behaviors: [distinct],
        })
        .filter((item) => item.rule_id === "REV-014"),
    ).toEqual([])
    const testCondition = { ...repeated, id: "BEH-test-decide", tests: ["src/a.test.ts"] }
    expect(
      engine
        .run({
          elements: [element("SYM-src/a.ts#decide", "src/a.ts", "decide", 1)],
          behaviors: [testCondition],
        })
        .filter((item) => item.rule_id === "REV-014"),
    ).toEqual([])
  })

  test("reports conditionals whose immediate branches produce identical outcomes", () => {
    const anchor = { filePath: "src/a.ts", startLine: 3, startColumn: 1, endLine: 3, endColumn: 5 }
    const returnNode = (
      id: string,
      text: string,
      line: number,
    ): IrBehaviorContract["nodes"][number] => ({
      id,
      kind: "return",
      text: {
        text,
        anchor: { ...anchor, startLine: line, endLine: line },
        fingerprint: text,
        redacted: false,
      },
      anchor: { ...anchor, startLine: line, endLine: line },
    })
    const elementAnchor = {
      filePath: "src/a.ts",
      startLine: 1,
      startColumn: 1,
      endLine: 9,
      endColumn: 2,
    }
    const redundant = behavior("SYM-src/a.ts#status", {
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor: elementAnchor },
        {
          id: "n1",
          kind: "if",
          text: {
            text: "value > 10",
            anchor,
            fingerprint: "condition",
            redacted: false,
          },
          anchor,
        },
        returnNode("n2", "high", 4),
        returnNode("n3", "high", 6),
        { id: "n4", kind: "exit", text: null, anchor: elementAnchor },
      ],
      edges: [
        { sourceId: "n0", targetId: "n1", label: null },
        { sourceId: "n1", targetId: "n2", label: "true" },
        { sourceId: "n1", targetId: "n3", label: "false" },
      ],
      evidence: [elementAnchor],
    })
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({
        elements: [element("SYM-src/a.ts#status", "src/a.ts", "status", 1)],
        behaviors: [redundant],
      })
      .filter((finding) => finding.rule_id === "REV-015")
    expect(findings).toHaveLength(1)
    const finding = findings[0]!
    expect(finding.category).toBe("logic_inefficiency")
    expect(finding.id).toStartWith("FIND-REV-015-")
    expect(finding.scope.symbol_id).toBe("SYM-src/a.ts#status")
    expect(finding.affected_ids).toEqual([redundant.id])
    expect(finding.evidence.map((item) => item.anchor?.line)).toEqual([3, 4, 6])
    expect(finding.evidence.every((item) => item.ref === redundant.id)).toBe(true)
    expect(finding.explanation).toContain("status")
    expect(finding.explanation).toContain("high")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Static equality of immediate branch outcomes does not prove the condition or outcome expressions are free of side effects.",
    ])
    const distinct = {
      ...redundant,
      nodes: [
        redundant.nodes[0]!,
        redundant.nodes[1]!,
        redundant.nodes[2]!,
        returnNode("n3", "low", 6),
        redundant.nodes[4]!,
      ],
    }
    expect(
      engine
        .run({
          elements: [element("SYM-src/a.ts#status", "src/a.ts", "status", 1)],
          behaviors: [distinct],
        })
        .filter((item) => item.rule_id === "REV-015"),
    ).toEqual([])
    const nonTerminal = {
      ...redundant,
      nodes: [
        redundant.nodes[0]!,
        redundant.nodes[1]!,
        { id: "n-other", kind: "statement" as const, text: null, anchor: elementAnchor },
        redundant.nodes[2]!,
        redundant.nodes[3]!,
        redundant.nodes[4]!,
      ],
      edges: [
        { sourceId: "n0", targetId: "n1", label: null },
        { sourceId: "n1", targetId: "n-other", label: "true" },
        { sourceId: "n1", targetId: "n3", label: "false" },
      ],
    }
    expect(
      engine
        .run({
          elements: [element("SYM-src/a.ts#status", "src/a.ts", "status", 1)],
          behaviors: [nonTerminal],
        })
        .filter((item) => item.rule_id === "REV-015"),
    ).toEqual([])
  })

  test("groups unresolved lineage paths per entry point", () => {
    const lineage: IrLineage = {
      nodes: [],
      paths: [
        {
          id: "LIN-unresolved-1",
          entry_point_id: "ENTRY-cli-run",
          source_crossing_id: "CROSS-1",
          sink_crossing_id: null,
          status: "unresolved",
          steps: [],
          unknowns: [{ kind: "unresolved-call", node_id: null, detail: "handlers[input]" }],
          evidence: ["CROSS-1"],
          confidence: "ambiguous",
        },
        {
          id: "LIN-unresolved-2",
          entry_point_id: "ENTRY-cli-run",
          source_crossing_id: "CROSS-2",
          sink_crossing_id: null,
          status: "truncated",
          steps: [],
          unknowns: [{ kind: "cutoff-limit", node_id: null, detail: "depth limit reached" }],
          evidence: ["CROSS-2"],
          confidence: "unknown",
        },
        {
          id: "LIN-complete",
          entry_point_id: "ENTRY-cli-other",
          source_crossing_id: "CROSS-3",
          sink_crossing_id: "CROSS-4",
          status: "complete",
          steps: [],
          unknowns: [],
          evidence: ["CROSS-3"],
          confidence: "inferred",
        },
      ],
    }
    const entryPoints: IrEntryPoint[] = [
      {
        id: "ENTRY-cli-run",
        nodeId: "SYM-run",
        kind: "cli",
        label: "run",
        provenance: "test",
        confidence: "observed",
        metadata: {},
      },
    ]
    const finding = new ReviewSignalEngine()
      .run({ entryPoints, lineage })
      .find((item) => item.rule_id === "REV-003")
    expect(finding).toBeDefined()
    expect(finding?.category).toBe("unknown_boundary")
    expect(finding?.scope.entry_point_id).toBe("ENTRY-cli-run")
    expect(finding?.affected_ids).toEqual(["LIN-unresolved-1", "LIN-unresolved-2"])
    expect(finding?.evidence.map((item) => item.ref)).toEqual([
      "LIN-unresolved-1",
      "LIN-unresolved-2",
    ])
    expect(finding?.confidence).toBe("unknown")
    expect(finding?.unknowns).toEqual([
      "cutoff-limit: depth limit reached",
      "unresolved-call: handlers[input]",
    ])
    expect(finding?.explanation).toContain("run")
    expect(finding?.evidence.some((item) => item.ref === "LIN-complete")).toBe(false)
  })

  test("reports inconsistent error handling across comparable callables", () => {
    const anchor = { filePath: "src/a.ts", startLine: 3, startColumn: 1, endLine: 3, endColumn: 5 }
    const condition = {
      text: "input.length === 0",
      anchor,
      fingerprint: "condition",
      redacted: false,
    }
    const thrown = { text: 'new Error("bad")', anchor, fingerprint: "throw", redacted: false }
    const strictId = "SYM-src/a.ts#strict"
    const lenientId = "SYM-src/a.ts#lenient"
    const strict = behavior(strictId, {
      ownerId: "FILE-src/a.ts",
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        { id: "n1", kind: "if", text: condition, anchor },
        { id: "n2", kind: "throw", text: thrown, anchor },
        { id: "n3", kind: "exit", text: null, anchor },
      ],
      edges: [
        { sourceId: "n0", targetId: "n1", label: null },
        { sourceId: "n1", targetId: "n2", label: "true" },
        { sourceId: "n1", targetId: "n3", label: "false" },
      ],
      throws: [thrown],
      returns: [],
    })
    const lenient = behavior(lenientId, {
      ownerId: "FILE-src/a.ts",
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        { id: "n1", kind: "if", text: condition, anchor },
        {
          id: "n2",
          kind: "return",
          text: { text: '""', anchor, fingerprint: "return", redacted: false },
          anchor,
        },
        { id: "n3", kind: "exit", text: null, anchor },
      ],
      edges: [
        { sourceId: "n0", targetId: "n1", label: null },
        { sourceId: "n1", targetId: "n2", label: "true" },
        { sourceId: "n1", targetId: "n3", label: "false" },
      ],
      returns: [{ text: '""', anchor, fingerprint: "return", redacted: false }],
    })
    const elements = [
      element(strictId, "src/a.ts", "strict", 1),
      element(lenientId, "src/a.ts", "lenient", 5),
    ]
    const mapped = [mapping(strictId, "CMP-A"), mapping(lenientId, "CMP-A")]
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({ elements, behaviors: [lenient, strict], mappings: mapped })
      .filter((finding) => finding.rule_id === "REV-016")
    expect(findings).toHaveLength(1)
    const finding = findings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("consistency_drift")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-016-")
    expect(finding.scope.component_id).toBe("CMP-A")
    expect(finding.affected_ids).toEqual([lenient.id, strict.id])
    expect(finding.evidence.map((item) => item.note)).toEqual([
      "lenient no throws or catches",
      "strict throws Error",
    ])
    expect(finding.explanation).toContain("inconsistent error handling")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toContain(
      "Static throw and catch records do not prove runtime error behavior.",
    )
    const reordered = engine
      .run({
        elements,
        behaviors: [strict, lenient],
        mappings: [mapping(lenientId, "CMP-A"), mapping(strictId, "CMP-A")],
      })
      .filter((item) => item.rule_id === "REV-016")[0]
    expect(reordered?.id).toBe(finding.id)
    const differentContract = {
      ...lenient,
      parameters: [
        { name: "input", type: "number", optional: false, rest: false, defaultValue: null },
      ],
    }
    expect(
      engine
        .run({ elements, behaviors: [strict, differentContract] })
        .filter((item) => item.rule_id === "REV-016"),
    ).toEqual([])
    const unknownNode = {
      ...lenient,
      nodes: [...lenient.nodes, { id: "n4", kind: "unknown" as const, text: null, anchor }],
    }
    expect(
      engine
        .run({ elements, behaviors: [strict, unknownNode] })
        .filter((item) => item.rule_id === "REV-016"),
    ).toEqual([])
  })

  test("reports inconsistent shared state mutation across comparable callables", () => {
    const anchor = { filePath: "src/a.ts", startLine: 3, startColumn: 1, endLine: 3, endColumn: 5 }
    const parameters = [
      { name: "amount", type: "number", optional: false, rest: false, defaultValue: null },
    ]
    const condition = { text: "amount === 0", anchor, fingerprint: "condition", redacted: false }
    const mutation = { text: "counter += amount", anchor, fingerprint: "mutation", redacted: false }
    const mutatingId = "SYM-src/a.ts#mutate"
    const previewId = "SYM-src/a.ts#preview"
    const mutating = behavior(mutatingId, {
      ownerId: "FILE-src/a.ts",
      parameters,
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        { id: "n1", kind: "if", text: condition, anchor },
        { id: "n2", kind: "write", text: mutation, anchor },
        { id: "n3", kind: "exit", text: null, anchor },
      ],
      sideEffects: [mutation],
    })
    const preview = behavior(previewId, {
      ownerId: "FILE-src/a.ts",
      parameters,
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        { id: "n1", kind: "if", text: condition, anchor },
        { id: "n2", kind: "exit", text: null, anchor },
      ],
    })
    const elements = [
      element(mutatingId, "src/a.ts", "mutate", 1),
      element(previewId, "src/a.ts", "preview", 5),
    ]
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({ elements, behaviors: [preview, mutating] })
      .filter((finding) => finding.rule_id === "REV-017")
    expect(findings).toHaveLength(1)
    const finding = findings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("consistency_drift")
    expect(finding.id).toStartWith("FIND-REV-017-")
    expect(finding.affected_ids).toEqual([mutating.id, preview.id])
    expect(finding.evidence.map((item) => item.note)).toEqual([
      "mutate mutates counter",
      "preview no shared state mutation",
    ])
    expect(finding.explanation).toContain("inconsistent shared state mutation")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toContain(
      "Static side-effect expressions exclude simple local variable assignments but non-local targets may include parameters or module state.",
    )
    const localId = "SYM-src/a.ts#local"
    const local = behavior(localId, {
      ownerId: "FILE-src/a.ts",
      parameters,
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        {
          id: "n1",
          kind: "declaration",
          text: {
            text: "counter = 0",
            anchor,
            fingerprint: "declaration",
            redacted: false,
          },
          anchor,
        },
        { id: "n2", kind: "if", text: condition, anchor },
        { id: "n3", kind: "exit", text: null, anchor },
      ],
      sideEffects: [mutation],
    })
    expect(
      engine
        .run({
          elements: [...elements, element(localId, "src/a.ts", "local", 9)],
          behaviors: [preview, local],
        })
        .filter((item) => item.rule_id === "REV-017"),
    ).toEqual([])
  })

  test("reports type contract drift across structurally equivalent callables", () => {
    const anchor = { filePath: "src/a.ts", startLine: 3, startColumn: 1, endLine: 3, endColumn: 5 }
    const condition = {
      text: "value === undefined",
      anchor,
      fingerprint: "condition",
      redacted: false,
    }
    const nodes = [
      { id: "n0", kind: "entry" as const, text: null, anchor },
      { id: "n1", kind: "if" as const, text: condition, anchor },
      {
        id: "n2",
        kind: "return" as const,
        text: { text: '"missing"', anchor, fingerprint: "return", redacted: false },
        anchor,
      },
      {
        id: "n3",
        kind: "return" as const,
        text: { text: '"present"', anchor, fingerprint: "return", redacted: false },
        anchor,
      },
      { id: "n4", kind: "exit" as const, text: null, anchor },
    ]
    const edges = [
      { sourceId: "n0", targetId: "n1", label: null },
      { sourceId: "n1", targetId: "n2", label: "true" },
      { sourceId: "n1", targetId: "n3", label: "false" },
    ]
    const returns = [
      { text: '"missing"', anchor, fingerprint: "return", redacted: false },
      { text: '"present"', anchor, fingerprint: "return", redacted: false },
    ]
    const textId = "SYM-src/a.ts#coerceText"
    const numberId = "SYM-src/a.ts#coerceNumber"
    const textBehavior = behavior(textId, {
      ownerId: "FILE-src/a.ts",
      parameters: [
        {
          name: "value",
          type: "string | undefined",
          optional: false,
          rest: false,
          defaultValue: null,
        },
      ],
      nodes,
      edges,
      returns,
    })
    const numberBehavior = behavior(numberId, {
      ownerId: "FILE-src/a.ts",
      parameters: [
        {
          name: "value",
          type: "number | undefined",
          optional: false,
          rest: false,
          defaultValue: null,
        },
      ],
      nodes,
      edges,
      returns,
    })
    const elements = [
      element(textId, "src/a.ts", "coerceText", 1),
      element(numberId, "src/a.ts", "coerceNumber", 5),
    ]
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({
        elements,
        behaviors: [numberBehavior, textBehavior],
        mappings: [mapping(textId, "CMP-A"), mapping(numberId, "CMP-A")],
      })
      .filter((finding) => finding.rule_id === "REV-018")
    expect(findings).toHaveLength(1)
    const finding = findings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("consistency_drift")
    expect(finding.id).toStartWith("FIND-REV-018-")
    expect(finding.scope.component_id).toBe("CMP-A")
    expect(finding.affected_ids).toEqual([numberBehavior.id, textBehavior.id])
    expect(finding.evidence.map((item) => item.note)).toEqual([
      "parameter contract (value: number | undefined)",
      "parameter contract (value: string | undefined)",
    ])
    expect(finding.explanation).toContain("structurally equivalent callables")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toContain(
      "Parameter names are normalized by position and return types are not compared.",
    )
    const sameType = {
      ...numberBehavior,
      parameters: [
        {
          name: "value",
          type: "string | undefined",
          optional: false,
          rest: false,
          defaultValue: null,
        },
      ],
    }
    expect(
      engine
        .run({ elements, behaviors: [sameType, textBehavior] })
        .filter((item) => item.rule_id === "REV-018"),
    ).toEqual([])
  })

  test("reports inconsistent configuration handling for a shared key", () => {
    const anchor = { filePath: "src/a.ts", startLine: 4, startColumn: 1, endLine: 4, endColumn: 5 }
    const parameters = [
      { name: "option", type: "string", optional: false, rest: false, defaultValue: null },
    ]
    const declaration = (
      id: string,
      text: string,
      line: number,
    ): IrBehaviorContract["nodes"][number] => ({
      id,
      kind: "declaration",
      text: {
        text,
        anchor: { ...anchor, startLine: line, endLine: line },
        fingerprint: text,
        redacted: false,
      },
      anchor: { ...anchor, startLine: line, endLine: line },
    })
    const defaultId = "SYM-src/a.ts#withDefault"
    const directId = "SYM-src/b.ts#withoutDefault"
    const withDefault = behavior(defaultId, {
      ownerId: "FILE-src/a.ts",
      parameters,
      dataAccess: [
        {
          kind: "read",
          channel: "environment",
          source: "process.env.CACHE_MODE",
          target: "CACHE_MODE",
          line: 4,
        },
      ],
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        declaration("n1", 'mode = process.env.CACHE_MODE ?? "memory"', 4),
        { id: "n2", kind: "exit", text: null, anchor },
      ],
    })
    const withoutDefault = behavior(directId, {
      ownerId: "FILE-src/b.ts",
      parameters,
      dataAccess: [
        {
          kind: "read",
          channel: "environment",
          source: "process.env.CACHE_MODE",
          target: "CACHE_MODE",
          line: 4,
        },
      ],
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        declaration("n1", "mode = process.env.CACHE_MODE", 4),
        { id: "n2", kind: "exit", text: null, anchor },
      ],
    })
    const elements = [
      element(defaultId, "src/a.ts", "withDefault", 1),
      element(directId, "src/b.ts", "withoutDefault", 1),
    ]
    const mappings = [mapping(defaultId, "CMP-A"), mapping(directId, "CMP-A")]
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({ elements, behaviors: [withoutDefault, withDefault], mappings })
      .filter((finding) => finding.rule_id === "REV-019")
    expect(findings).toHaveLength(1)
    const finding = findings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("consistency_drift")
    expect(finding.id).toStartWith("FIND-REV-019-")
    expect(finding.scope.component_id).toBe("CMP-A")
    expect(finding.affected_ids).toEqual([withDefault.id, withoutDefault.id])
    expect(finding.evidence.map((item) => item.note)).toEqual([
      'configuration CACHE_MODE handled as fallback ?? "memory"',
      "configuration CACHE_MODE handled as direct read without fallback",
    ])
    expect(finding.explanation).toContain("CACHE_MODE")
    expect(finding.explanation).toContain('fallback ?? "memory"')
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toContain(
      "Configuration accesses without a statically traceable expression were not compared.",
    )
    const sameDefault = behavior("SYM-src/b.ts#sameDefault", {
      ...withoutDefault,
      nodes: [
        { id: "n0", kind: "entry", text: null, anchor },
        declaration("n1", 'mode = process.env.CACHE_MODE ?? "memory"', 4),
        { id: "n2", kind: "exit", text: null, anchor },
      ],
    })
    expect(
      engine
        .run({ elements, behaviors: [withDefault, sameDefault] })
        .filter((item) => item.rule_id === "REV-019"),
    ).toEqual([])
    const unknownBehavior = {
      ...withoutDefault,
      nodes: [...withoutDefault.nodes, { id: "n3", kind: "unknown" as const, text: null, anchor }],
    }
    expect(
      engine
        .run({ elements, behaviors: [withDefault, unknownBehavior] })
        .filter((item) => item.rule_id === "REV-019"),
    ).toEqual([])
  })

  test("reports production behaviors without a derived component owner", () => {
    const unownedId = "SYM-scripts/tool.ts#runTool"
    const ownedById = "SYM-src/a.ts#ownedByOwner"
    const testId = "SYM-src/a.test.ts#testCopy"
    const unowned = behavior(unownedId, { ownerId: "FILE-scripts/tool.ts" })
    const ownedByOwner = behavior(ownedById, { ownerId: "FILE-src/a.ts" })
    const testCopy = behavior(testId, { tests: ["src/a.test.ts"] })
    const engine = new ReviewSignalEngine()
    const input = {
      elements: [
        element(unownedId, "scripts/tool.ts", "runTool", 3),
        element(ownedById, "src/a.ts", "ownedByOwner", 1),
        element(testId, "src/a.test.ts", "testCopy", 1),
      ],
      behaviors: [unowned, ownedByOwner, testCopy],
      components: [component("CMP-A", "Orders")],
      mappings: [
        mapping(ownedById, "CMP-A"),
        mapping("FILE-src/a.ts", "CMP-A"),
        mapping(unownedId, "IFACE-API-tool"),
      ],
    }
    const findings = engine.run(input).filter((finding) => finding.rule_id === "REV-021")
    expect(findings).toHaveLength(1)
    const finding = findings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("unclear_ownership")
    expect(finding.family).toBe("deterministic")
    expect(finding.id).toStartWith("FIND-REV-021-")
    expect(finding.title).toBe("Unclear behavior ownership")
    expect(finding.scope.symbol_id).toBe(unownedId)
    expect(finding.affected_ids).toEqual([unowned.id])
    expect(finding.evidence).toEqual([
      {
        ref: unowned.id,
        anchor: { file: "scripts/tool.ts", line: 1 },
        note: "no derived component mapping for behavior symbol or owner",
      },
    ])
    expect(finding.explanation).toContain("runTool")
    expect(finding.explanation).toContain("no derived component owner")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toEqual([
      "Component ownership is derived from generated mappings and does not prove intended human ownership.",
      "Missing derived component ownership may reflect support files, incomplete analysis coverage, or intentionally unowned code rather than a confirmed ownership defect.",
    ])
    const reordered = engine
      .run({ ...input, behaviors: [testCopy, ownedByOwner, unowned] })
      .find((item) => item.rule_id === "REV-021")
    expect(reordered?.id).toBe(finding.id)
    expect(
      engine.run({
        elements: [element(unownedId, "scripts/tool.ts", "runTool")],
        behaviors: [unowned],
      }),
    ).toEqual([])
  })

  test("reports conflicting component ownership for a production behavior", () => {
    const symbolId = "SYM-src/a.ts#relay"
    const conflicting = behavior(symbolId, { ownerId: "FILE-src/a.ts" })
    const testCopy = behavior("SYM-src/a.test.ts#relayTest", { tests: ["src/a.test.ts"] })
    const elements = [element(symbolId, "src/a.ts", "relay", 5)]
    const components = [component("CMP-A", "Orders"), component("CMP-B", "Billing")]
    const engine = new ReviewSignalEngine()
    const multiple = engine.run({
      elements,
      behaviors: [conflicting, testCopy],
      components,
      mappings: [
        mapping(symbolId, "CMP-B"),
        mapping(symbolId, "CMP-A"),
        mapping("FILE-src/a.ts", "CMP-A"),
      ],
    })
    const multipleFindings = multiple.filter((finding) => finding.rule_id === "REV-021")
    expect(multipleFindings).toHaveLength(1)
    const finding = multipleFindings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("unclear_ownership")
    expect(finding.id).toStartWith("FIND-REV-021-")
    expect(finding.scope.symbol_id).toBe(symbolId)
    expect(finding.affected_ids).toEqual([conflicting.id])
    expect(finding.evidence.map((item) => item.ref)).toEqual([
      conflicting.id,
      mapping("FILE-src/a.ts", "CMP-A").id,
      mapping(symbolId, "CMP-A").id,
      mapping(symbolId, "CMP-B").id,
    ])
    expect(finding.explanation).toBe(
      "relay has conflicting derived component ownership: symbol maps to multiple components: Billing, Orders.",
    )
    expect(finding.confidence).toBe("ambiguous")
    expect(finding.unknowns).toContain(
      "Conflicting component mappings may reflect shared interfaces, derived ownership ties, or incomplete mapping rather than an intentional ownership conflict.",
    )
    const reordered = engine
      .run({
        elements,
        behaviors: [conflicting],
        components: [...components].reverse(),
        mappings: [
          mapping("FILE-src/a.ts", "CMP-A"),
          mapping(symbolId, "CMP-B"),
          mapping(symbolId, "CMP-A"),
        ],
      })
      .find((item) => item.rule_id === "REV-021")
    expect(reordered?.id).toBe(finding.id)
    expect(reordered?.evidence.map((item) => item.ref)).toEqual(
      finding.evidence.map((item) => item.ref),
    )
    const consistent = engine
      .run({
        elements,
        behaviors: [conflicting],
        components,
        mappings: [mapping(symbolId, "CMP-A"), mapping("FILE-src/a.ts", "CMP-A")],
      })
      .filter((item) => item.rule_id === "REV-021")
    expect(consistent).toEqual([])
    const mismatchOnly = engine
      .run({
        elements,
        behaviors: [conflicting],
        components,
        mappings: [mapping(symbolId, "CMP-B"), mapping("FILE-src/a.ts", "CMP-A")],
      })
      .filter((item) => item.rule_id === "REV-021")
    expect(mismatchOnly).toHaveLength(1)
    expect(mismatchOnly[0]?.explanation).toBe(
      "relay has conflicting derived component ownership: symbol maps to Billing while owner maps to Orders.",
    )
  })

  test("reports implementation ownership coverage gaps without duplicating unowned behavior", () => {
    const unownedId = "SYM-scripts/tool.ts#runTool"
    const unowned = behavior(unownedId, { ownerId: "FILE-scripts/tool.ts" })
    const coverage = {
      mapped: [],
      partial: [],
      unmapped: [],
      unassigned: ["FILE-scripts/tool.ts", "FILE-scripts/manifest.ts"],
      stale: [],
      ambiguous: ["SYM-src/a.ts#first"],
      entry_points_without_sinks: [],
      behavior_without_implementation: ["ENTRY-cli-tool"],
      external_systems: [],
    }
    const entryPoints: IrEntryPoint[] = [
      {
        id: "ENTRY-cli-tool",
        nodeId: "SYM-src/a.ts#first",
        kind: "cli",
        label: "tool",
        provenance: "test",
        confidence: "observed",
        metadata: {},
      },
    ]
    const engine = new ReviewSignalEngine()
    const input = {
      elements: [
        element(unownedId, "scripts/tool.ts", "runTool", 3),
        element("FILE-scripts/manifest.ts", "scripts/manifest.ts", "manifest.ts", 2),
        element("SYM-src/a.ts#first", "src/a.ts", "first", 4),
      ],
      entryPoints,
      behaviors: [unowned],
      components: [component("CMP-A", "Orders")],
      mappings: [mapping("SYM-src/a.ts#first", "CMP-A")],
      coverage,
    }
    const findings = engine.run(input).filter((finding) => finding.rule_id === "REV-022")
    expect(findings).toHaveLength(3)
    const unassigned = findings.find(
      (finding) => finding.affected_ids[0] === "FILE-scripts/manifest.ts",
    )
    expect(unassigned).toBeDefined()
    expect(unassigned?.category).toBe("unclear_ownership")
    expect(unassigned?.title).toBe("Unclear implementation ownership")
    expect(unassigned?.id).toStartWith("FIND-REV-022-")
    expect(unassigned?.scope).toEqual({
      entry_point_id: null,
      component_id: null,
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: null,
      session_id: null,
    })
    expect(unassigned?.evidence).toEqual([
      {
        ref: "FILE-scripts/manifest.ts",
        anchor: { file: "scripts/manifest.ts", line: 2 },
        note: "no derived component mapping",
      },
    ])
    expect(unassigned?.explanation).toContain("Unassigned implementation ownership")
    expect(unassigned?.confidence).toBe("inferred")
    expect(findings.some((finding) => finding.affected_ids[0] === "FILE-scripts/tool.ts")).toBe(
      false,
    )
    const ambiguous = findings.find((finding) => finding.affected_ids[0] === "SYM-src/a.ts#first")
    expect(ambiguous?.scope.symbol_id).toBe("SYM-src/a.ts#first")
    expect(ambiguous?.confidence).toBe("ambiguous")
    expect(ambiguous?.evidence[0]?.note).toBe("ambiguous derived component ownership")
    const entry = findings.find((finding) => finding.affected_ids[0] === "ENTRY-cli-tool")
    expect(entry?.scope.entry_point_id).toBe("ENTRY-cli-tool")
    expect(entry?.confidence).toBe("unknown")
    expect(entry?.evidence[0]?.anchor).toEqual({ file: "src/a.ts", line: 4 })
    const reordered = engine
      .run({
        ...input,
        coverage: {
          ...coverage,
          unassigned: [...coverage.unassigned].reverse(),
          ambiguous: [...coverage.ambiguous],
          behavior_without_implementation: [...coverage.behavior_without_implementation],
        },
      })
      .filter((finding) => finding.rule_id === "REV-022")
    expect(reordered.map((finding) => finding.id)).toEqual(findings.map((finding) => finding.id))
    expect(
      engine.run({ ...input, coverage: undefined }).filter((item) => item.rule_id === "REV-022"),
    ).toEqual([])
  })

  test("reports inconsistent data access handling across comparable callables", () => {
    const parameters = [
      { name: "path", type: "string", optional: false, rest: false, defaultValue: null },
    ]
    const readerId = "SYM-src/a.ts#reader"
    const writerId = "SYM-src/a.ts#writer"
    const reader = behavior(readerId, {
      ownerId: "FILE-src/a.ts",
      parameters,
      dataAccess: [
        {
          kind: "read",
          channel: "filesystem",
          source: "readFile",
          target: "input.txt",
          line: 3,
        },
      ],
    })
    const writer = behavior(writerId, {
      ownerId: "FILE-src/a.ts",
      parameters,
      dataAccess: [
        {
          kind: "write",
          channel: "filesystem",
          source: "writeFile",
          target: "output.txt",
          line: 4,
        },
      ],
    })
    const elements = [
      element(readerId, "src/a.ts", "reader", 1),
      element(writerId, "src/a.ts", "writer", 5),
    ]
    const engine = new ReviewSignalEngine()
    const findings = engine
      .run({ elements, behaviors: [writer, reader] })
      .filter((finding) => finding.rule_id === "REV-020")
    expect(findings).toHaveLength(1)
    const finding = findings[0]
    if (finding === undefined) return
    expect(finding.category).toBe("consistency_drift")
    expect(finding.id).toStartWith("FIND-REV-020-")
    expect(finding.scope.component_id).toBeNull()
    expect(finding.affected_ids).toEqual([reader.id, writer.id])
    expect(finding.evidence.map((item) => item.note)).toEqual([
      "reader read filesystem",
      "writer write filesystem",
    ])
    expect(finding.explanation).toContain("inconsistent data access handling")
    expect(finding.confidence).toBe("inferred")
    expect(finding.unknowns).toContain(
      "Static data-access records do not prove runtime data behavior.",
    )
    const readerCopyId = "SYM-src/a.ts#readerCopy"
    const readerCopy = {
      ...reader,
      id: "BEH-SYM-src/a.ts#readerCopy",
      symbolId: readerCopyId,
    }
    expect(
      engine
        .run({
          elements: [...elements, element(readerCopyId, "src/a.ts", "readerCopy", 9)],
          behaviors: [reader, readerCopy],
        })
        .filter((item) => item.rule_id === "REV-020"),
    ).toEqual([])
    const testWriter = { ...writer, tests: ["src/a.test.ts"] }
    expect(
      engine
        .run({ elements, behaviors: [reader, testWriter] })
        .filter((item) => item.rule_id === "REV-020"),
    ).toEqual([])
  })
})

async function analyzeRepository(root: string) {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")
  return { scan, snapshot }
}

async function generateSpec(root: string): Promise<GeneratedSpec> {
  const { scan, snapshot: ir } = await analyzeRepository(root)
  const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: "review-signals",
    root,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const coverage = architecture.architecture.coverage
  const diagnostics = new DiagnosticsEngine().run({
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    coverage,
    components: architecture.architecture.components,
    architecture: architecture.architecture,
    implementation: architecture.implementation,
    mappings: architecture.mappings,
    behaviors: ir.behaviors,
    boundaries: ir.boundaries,
    lineage: ir.lineage,
    config: DiagnosticsConfigFactory.fromRecord(config.diagnostics),
  })
  const project: ProjectRecord = {
    id: "PROJ-1",
    name: "review-signals",
    repositoryPath: root,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const snapshot: SnapshotRecord = {
    id: "SNAP-1",
    projectId: project.id,
    runId: "RUN-1",
    commit: "abc",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "2",
    schemaVersion: 3,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    fingerprint: "fixture",
    nodeCount: ir.elements.length,
    edgeCount: ir.relationships.length,
    flowCount: flows.length,
    findingCount: ir.findings.length + diagnostics.length,
    mapping: null,
    coverage,
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  return new GeneratedSpecBuilder().build({
    root,
    config,
    project,
    snapshot,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    files: scan.files.map((file) => ({ path: file.path })),
    flows,
    callables: ir.callables,
    behaviors: ir.behaviors,
    findings: [...ir.findings, ...diagnostics],
    boundaries: ir.boundaries,
    lineage: ir.lineage,
    architecture,
    hypotheses: [],
  })
}

describe("review signal fixture output", () => {
  test("emits deterministic referenced findings for scattered behavior and unresolved lineage", async () => {
    const spec = await generateSpec(fixture)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(spec)[1]).toBeNull()
    expect(validator.checkReferences(spec)[1]).toBeNull()

    const review = spec.findings.filter((finding) => finding.rule_id.startsWith("REV-"))
    const scattered = review.find((finding) => finding.rule_id === "REV-005")
    expect(scattered).toBeDefined()
    expect(scattered?.category).toBe("scattered_behavior")
    expect(scattered?.affected_ids).toContain("SYM-src/orders.ts#validateOrder")
    expect(scattered?.affected_ids).toContain("SYM-src/billing.ts#validateInvoice")
    expect(scattered?.affected_ids.some((id) => id.includes(".test.ts"))).toBe(false)
    expect(scattered?.affected_ids).not.toContain("SYM-src/billing.ts#identity")
    expect(scattered?.affected_ids).not.toContain("SYM-src/billing.ts#identityCopy")
    expect(scattered?.evidence.every((item) => item.ref !== null)).toBe(true)
    expect(scattered?.scope.component_id).toBeNull()
    expect(scattered?.explanation).toContain("Unique format")
    expect(scattered?.explanation).toContain("Identity")
    expect(scattered?.confidence).toBe("inferred")
    const duplicated = review.find((finding) => finding.rule_id === "REV-001")
    expect(duplicated).toBeDefined()
    expect(duplicated?.category).toBe("duplicate_behavior")
    expect(duplicated?.affected_ids).toEqual([
      "SYM-src/billing.ts#normalizeBillingCode",
      "SYM-src/billing.ts#normalizeBillingCodeCopy",
    ])
    expect(duplicated?.scope.component_id).toStartWith("CMP-")

    const boundary = review.find((finding) => finding.rule_id === "REV-002")
    expect(boundary).toBeDefined()
    expect(boundary?.category).toBe("unknown_boundary")
    expect(boundary?.affected_ids.every((id) => id.startsWith("CROSS-"))).toBe(true)
    expect(boundary?.evidence.every((item) => item.anchor?.file === "src/io.ts")).toBe(true)

    const boundaryViolation = review.find((finding) => finding.rule_id === "REV-006")
    expect(boundaryViolation).toBeDefined()
    expect(boundaryViolation?.category).toBe("boundary_violation")
    expect(boundaryViolation?.scope.component_id).toStartWith("CMP-")
    expect(boundaryViolation?.affected_ids.every((id) => id.startsWith("CROSS-"))).toBe(true)
    expect(boundaryViolation?.affected_ids).toHaveLength(1)
    expect(boundaryViolation?.evidence[0]?.anchor?.file).toBe("src/io.ts")
    expect(boundaryViolation?.explanation).toContain("Ingest")
    expect(boundaryViolation?.explanation).toContain("environment")
    expect(boundaryViolation?.confidence).toBe("inferred")

    const unexpected = review.find((finding) => finding.rule_id === "REV-007")
    expect(unexpected).toBeDefined()
    expect(unexpected?.category).toBe("unexpected_lineage")
    expect(unexpected?.scope.entry_point_id).toBe("ENTRY-library_api-SYM-src/relay.ts#relay")
    expect(unexpected?.affected_ids.every((id) => id.startsWith("LIN-"))).toBe(true)
    expect(unexpected?.evidence[0]?.anchor?.file).toBe("src/relay.ts")
    expect(unexpected?.explanation).toContain("environment")
    expect(unexpected?.explanation).toContain("filesystem")
    expect(unexpected?.confidence).toBe("inferred")

    const sharedBoundary = review.find((finding) => finding.rule_id === "REV-009")
    expect(sharedBoundary).toBeDefined()
    expect(sharedBoundary?.category).toBe("boundary_violation")
    expect(sharedBoundary?.scope.component_id).toBeNull()
    expect(sharedBoundary?.affected_ids.length).toBeGreaterThanOrEqual(2)
    expect(sharedBoundary?.explanation).toContain("Environment INGEST_TARGET")
    expect(sharedBoundary?.evidence.every((item) => item.anchor?.file !== undefined)).toBe(true)
    expect(sharedBoundary?.confidence).toBe("inferred")

    const repeated = review.find((finding) => finding.rule_id === "REV-008")
    expect(repeated).toBeDefined()
    expect(repeated?.category).toBe("logic_inefficiency")
    expect(repeated?.scope.symbol_id).toBe("SYM-src/relay.ts#relay")
    const relayBehavior = spec.behaviors.find((item) => item.symbol_id === "SYM-src/relay.ts#relay")
    expect(relayBehavior).toBeDefined()
    if (relayBehavior === undefined) throw new Error("relay behavior unavailable")
    expect(repeated?.affected_ids).toEqual([relayBehavior.id])
    expect(repeated?.evidence).toHaveLength(2)
    expect(repeated?.evidence.every((item) => item.anchor?.file === "src/relay.ts")).toBe(true)
    expect(repeated?.confidence).toBe("inferred")

    const mixed = review.find((finding) => finding.rule_id === "REV-010")
    expect(mixed).toBeDefined()
    expect(mixed?.category).toBe("boundary_violation")
    expect(mixed?.scope.symbol_id).toBe("SYM-src/relay.ts#relay")
    expect(mixed?.affected_ids.every((id) => id.startsWith("CROSS-"))).toBe(true)
    expect(mixed?.affected_ids).toHaveLength(2)
    expect(mixed?.evidence.every((item) => item.anchor?.file === "src/relay.ts")).toBe(true)
    expect(mixed?.explanation).toContain("relay")
    expect(mixed?.explanation).toContain("environment")
    expect(mixed?.explanation).toContain("filesystem")
    expect(mixed?.confidence).toBe("inferred")
    expect(mixed?.unknowns).toContain(
      "Mixed source and sink boundary responsibilities are static structure and may be intentional for a focused adapter or relay.",
    )

    const bypassed = review.find((finding) => finding.rule_id === "REV-011")
    expect(bypassed).toBeDefined()
    expect(bypassed?.category).toBe("boundary_bypass")
    expect(bypassed?.scope.entry_point_id).toBe("ENTRY-library_api-SYM-src/relay.ts#relay")
    expect(bypassed?.affected_ids.every((id) => id.startsWith("LIN-"))).toBe(true)
    expect(bypassed?.evidence[0]?.anchor?.file).toBe("src/relay.ts")
    expect(bypassed?.explanation).toContain("Relay")
    expect(bypassed?.explanation).toContain("environment")
    expect(bypassed?.explanation).toContain("filesystem")
    expect(bypassed?.confidence).toBe("inferred")
    expect(bypassed?.unknowns).toContain(
      "Single-owner source-to-sink pass-through is static evidence and may be an intentional adapter, relay, or interface implementation.",
    )

    const leaked = review.find((finding) => finding.rule_id === "REV-012")
    expect(leaked).toBeDefined()
    expect(leaked?.category).toBe("boundary_violation")
    expect(leaked?.scope.entry_point_id).toBe("ENTRY-library_api-SYM-src/leak.ts#leak")
    expect(leaked?.affected_ids.every((id) => id.startsWith("LIN-"))).toBe(true)
    expect(leaked?.evidence[0]?.anchor?.file).toBe("src/leak.ts")
    expect(leaked?.explanation).toContain("Leak")
    expect(leaked?.explanation).toContain("Print value")
    expect(leaked?.explanation).toContain("stdout")
    expect(leaked?.confidence).toBe("inferred")
    expect(leaked?.unknowns).toContain(
      "Direct cross-component source-to-sink flow is static evidence; component decomposition may differ from intended boundaries and delegation may be intentional.",
    )

    const lineage = review.find((finding) => finding.rule_id === "REV-003")
    expect(lineage).toBeDefined()
    expect(lineage?.category).toBe("unknown_boundary")
    expect(lineage?.scope.entry_point_id).toBe("ENTRY-library_api-SYM-src/io.ts#ingest")
    expect(lineage?.affected_ids.every((id) => id.startsWith("LIN-"))).toBe(true)
    expect(lineage?.unknowns.length).toBeGreaterThan(0)

    const indirection = review.find((finding) => finding.rule_id === "REV-013")
    expect(indirection).toBeDefined()
    expect(indirection?.category).toBe("logic_inefficiency")
    expect(indirection?.scope.symbol_id).toBe("SYM-src/inefficiency.ts#passThroughLabel")
    const passThroughBehavior = spec.behaviors.find(
      (item) => item.symbol_id === "SYM-src/inefficiency.ts#passThroughLabel",
    )
    expect(passThroughBehavior).toBeDefined()
    if (passThroughBehavior === undefined) throw new Error("pass-through behavior unavailable")
    expect(indirection?.affected_ids).toEqual([passThroughBehavior.id])
    expect(indirection?.evidence[0]?.anchor?.file).toBe("src/inefficiency.ts")
    expect(indirection?.explanation).toContain("normalizeLabel")
    expect(indirection?.confidence).toBe("inferred")
    expect(indirection?.unknowns).toContain(
      "Static pass-through structure does not prove the wrapper is unnecessary; interface conformance, dependency inversion, framework hooks, or instrumentation may require it.",
    )

    const repeatedCondition = review.find((finding) => finding.rule_id === "REV-014")
    expect(repeatedCondition).toBeDefined()
    expect(repeatedCondition?.category).toBe("logic_inefficiency")
    expect(repeatedCondition?.scope.symbol_id).toBe("SYM-src/inefficiency.ts#selectStatus")
    const selectStatusBehavior = spec.behaviors.find(
      (item) => item.symbol_id === "SYM-src/inefficiency.ts#selectStatus",
    )
    expect(selectStatusBehavior).toBeDefined()
    if (selectStatusBehavior === undefined) throw new Error("select-status behavior unavailable")
    expect(repeatedCondition?.affected_ids).toEqual([selectStatusBehavior.id])
    expect(repeatedCondition?.evidence.map((item) => item.anchor?.line)).toEqual([10, 13])
    expect(
      repeatedCondition?.evidence.every((item) => item.anchor?.file === "src/inefficiency.ts"),
    ).toBe(true)
    expect(repeatedCondition?.explanation).toContain("value > 10")
    expect(repeatedCondition?.confidence).toBe("inferred")
    expect(repeatedCondition?.unknowns).toEqual([
      "Repeated static conditions do not prove redundant runtime evaluation; state mutation, retries, or separate branches may justify rechecking.",
    ])

    const redundantBranch = review.find((finding) => finding.rule_id === "REV-015")
    expect(redundantBranch).toBeDefined()
    expect(redundantBranch?.category).toBe("logic_inefficiency")
    expect(redundantBranch?.scope.symbol_id).toBe("SYM-src/inefficiency.ts#constantStatus")
    const constantStatusBehavior = spec.behaviors.find(
      (item) => item.symbol_id === "SYM-src/inefficiency.ts#constantStatus",
    )
    expect(constantStatusBehavior).toBeDefined()
    if (constantStatusBehavior === undefined)
      throw new Error("constant-status behavior unavailable")
    expect(redundantBranch?.affected_ids).toEqual([constantStatusBehavior.id])
    expect(
      redundantBranch?.evidence.every((item) => item.anchor?.file === "src/inefficiency.ts"),
    ).toBe(true)
    expect(redundantBranch?.explanation).toContain("constantStatus")
    expect(redundantBranch?.explanation).toContain("high")
    expect(redundantBranch?.confidence).toBe("inferred")
    expect(redundantBranch?.unknowns).toEqual([
      "Static equality of immediate branch outcomes does not prove the condition or outcome expressions are free of side effects.",
    ])

    const behaviorId = (symbolId: string): string => {
      const found = spec.behaviors.find((behavior) => behavior.symbol_id === symbolId)
      if (found === undefined) throw new Error(`behavior unavailable: ${symbolId}`)
      return found.id
    }

    const behaviorIds = (...symbolIds: string[]): string[] =>
      symbolIds.map((symbolId) => behaviorId(symbolId)).sort()

    const errorDrift = review.find((finding) => finding.rule_id === "REV-016")
    expect(errorDrift).toBeDefined()
    expect(errorDrift?.category).toBe("consistency_drift")
    expect(errorDrift?.scope.component_id).toStartWith("CMP-")
    expect(errorDrift?.affected_ids).toEqual(
      behaviorIds("SYM-src/inconsistency.ts#parseLenient", "SYM-src/inconsistency.ts#parseStrict"),
    )
    expect(errorDrift?.evidence.map((item) => item.note).sort()).toEqual([
      "parseLenient no throws or catches",
      "parseStrict throws Error",
    ])
    expect(errorDrift?.evidence.every((item) => item.anchor?.file === "src/inconsistency.ts")).toBe(
      true,
    )
    expect(errorDrift?.explanation).toContain("inconsistent error handling")
    expect(errorDrift?.confidence).toBe("inferred")
    expect(errorDrift?.unknowns).toContain(
      "Static throw and catch records do not prove runtime error behavior.",
    )

    const stateDrift = review.find((finding) => finding.rule_id === "REV-017")
    expect(stateDrift).toBeDefined()
    expect(stateDrift?.category).toBe("consistency_drift")
    expect(stateDrift?.affected_ids).toEqual(
      behaviorIds("SYM-src/inconsistency.ts#applyDelta", "SYM-src/inconsistency.ts#previewDelta"),
    )
    expect(
      stateDrift?.evidence
        .map((item) => item.anchor?.line ?? 0)
        .sort((left, right) => left - right),
    ).toEqual([21, 25])
    expect(stateDrift?.evidence.map((item) => item.note).sort()).toEqual([
      "applyDelta mutates counter",
      "previewDelta no shared state mutation",
    ])
    expect(stateDrift?.explanation).toContain("inconsistent shared state mutation")
    expect(stateDrift?.confidence).toBe("inferred")

    const typeDrift = review.find((finding) => finding.rule_id === "REV-018")
    expect(typeDrift).toBeDefined()
    expect(typeDrift?.category).toBe("consistency_drift")
    expect(typeDrift?.affected_ids).toEqual(
      behaviorIds("SYM-src/inconsistency.ts#coerceNumber", "SYM-src/inconsistency.ts#coerceText"),
    )
    expect(typeDrift?.evidence.map((item) => item.note).sort()).toEqual([
      "parameter contract (value: number | undefined)",
      "parameter contract (value: string | undefined)",
    ])
    expect(typeDrift?.explanation).toContain("structurally equivalent callables")
    expect(typeDrift?.confidence).toBe("inferred")

    const configDrift = review.find(
      (finding) => finding.rule_id === "REV-019" && finding.explanation.includes("CACHE_MODE"),
    )
    expect(configDrift).toBeDefined()
    expect(configDrift?.category).toBe("consistency_drift")
    expect(configDrift?.scope.component_id).toStartWith("CMP-")
    expect(configDrift?.affected_ids).toEqual(
      behaviorIds(
        "SYM-src/inconsistency.ts#cacheModeDefault",
        "SYM-src/inconsistency.ts#cacheModeDirect",
      ),
    )
    expect(
      configDrift?.evidence
        .map((item) => item.anchor?.line ?? 0)
        .sort((left, right) => left - right),
    ).toEqual([41, 47])
    expect(configDrift?.evidence.map((item) => item.note).sort()).toEqual([
      "configuration CACHE_MODE handled as direct read without fallback",
      'configuration CACHE_MODE handled as fallback ?? "memory"',
    ])
    expect(configDrift?.confidence).toBe("inferred")

    const sharedConfigDrift = review.find(
      (finding) => finding.rule_id === "REV-019" && finding.explanation.includes("INGEST_TARGET"),
    )
    expect(sharedConfigDrift).toBeDefined()
    expect(sharedConfigDrift?.category).toBe("consistency_drift")
    expect(sharedConfigDrift?.scope.component_id).toBeNull()
    expect(sharedConfigDrift?.affected_ids).toEqual(
      behaviorIds("SYM-src/io.ts#ingest", "SYM-src/leak.ts#leak", "SYM-src/relay.ts#relay"),
    )
    expect(sharedConfigDrift?.evidence.map((item) => item.anchor?.file).sort()).toEqual([
      "src/io.ts",
      "src/leak.ts",
      "src/relay.ts",
      "src/relay.ts",
    ])
    expect(sharedConfigDrift?.confidence).toBe("inferred")

    const dataDrift = review.find((finding) => finding.rule_id === "REV-020")
    expect(dataDrift).toBeDefined()
    expect(dataDrift?.category).toBe("consistency_drift")
    expect(dataDrift?.affected_ids).toEqual(
      behaviorIds("SYM-src/inconsistency.ts#readReport", "SYM-src/inconsistency.ts#writeReport"),
    )
    expect(
      dataDrift?.evidence.map((item) => item.anchor?.line ?? 0).sort((left, right) => left - right),
    ).toEqual([53, 58])
    expect(dataDrift?.evidence.map((item) => item.note).sort()).toEqual([
      "readReport read filesystem",
      "writeReport write filesystem",
    ])
    expect(dataDrift?.explanation).toContain("inconsistent data access handling")
    expect(dataDrift?.confidence).toBe("inferred")

    const unownedBehavior = spec.behaviors.find(
      (item) => item.symbol_id === "SYM-scripts/tool.ts#maintenanceScore",
    )
    expect(unownedBehavior).toBeDefined()
    if (unownedBehavior === undefined) throw new Error("unowned behavior unavailable")
    const unowned = review.find((finding) => finding.rule_id === "REV-021")
    expect(unowned).toBeDefined()
    expect(unowned?.category).toBe("unclear_ownership")
    expect(unowned?.title).toBe("Unclear behavior ownership")
    expect(unowned?.scope.symbol_id).toBe("SYM-scripts/tool.ts#maintenanceScore")
    expect(unowned?.affected_ids).toEqual([unownedBehavior.id])
    expect(unowned?.evidence[0]?.anchor?.file).toBe("scripts/tool.ts")
    expect(unowned?.explanation).toContain("maintenanceScore")
    expect(unowned?.confidence).toBe("inferred")
    expect(unowned?.unknowns).toContain(
      "Missing derived component ownership may reflect support files, incomplete analysis coverage, or intentionally unowned code rather than a confirmed ownership defect.",
    )

    const unassigned = review.find((finding) => finding.rule_id === "REV-022")
    expect(unassigned).toBeDefined()
    expect(unassigned?.category).toBe("unclear_ownership")
    expect(unassigned?.title).toBe("Unclear implementation ownership")
    expect(unassigned?.affected_ids).toEqual(["FILE-scripts/manifest.ts"])
    expect(unassigned?.evidence[0]?.anchor).toEqual({ file: "scripts/manifest.ts", line: 1 })
    expect(unassigned?.explanation).toContain("Unassigned implementation ownership")
    expect(unassigned?.confidence).toBe("inferred")

    for (const finding of review) {
      expect(finding.family).toBe("deterministic")
      expect(finding.id).toStartWith(`FIND-${finding.rule_id}-`)
      expect(["observed", "inferred", "ambiguous", "unknown"]).toContain(finding.confidence)
      expect(finding.evidence.length).toBeGreaterThan(0)
      expect(finding.comparative).toBeNull()
    }

    const source = await readFile(join(fixture, "src", "orders.ts"), "utf8")
    const inefficiencySource = await readFile(join(fixture, "src", "inefficiency.ts"), "utf8")
    const inconsistencySource = await readFile(join(fixture, "src", "inconsistency.ts"), "utf8")
    const toolSource = await readFile(join(fixture, "scripts", "tool.ts"), "utf8")
    const manifestSource = await readFile(join(fixture, "scripts", "manifest.ts"), "utf8")
    const shiftedRoot = await mkdtemp(join(tmpdir(), "review-signals-stability-"))
    const copy = join(shiftedRoot, "review-signals")
    await cp(fixture, copy, { recursive: true })
    await writeFile(join(copy, "src", "orders.ts"), `\n\n${source}`)
    await writeFile(join(copy, "src", "inefficiency.ts"), `\n\n${inefficiencySource}`)
    await writeFile(join(copy, "src", "inconsistency.ts"), `\n\n${inconsistencySource}`)
    await writeFile(join(copy, "scripts", "tool.ts"), `\n\n${toolSource}`)
    await writeFile(join(copy, "scripts", "manifest.ts"), `\n\n${manifestSource}`)
    const shifted = await generateSpec(copy)
    expect(
      shifted.findings
        .filter((finding) => finding.rule_id.startsWith("REV-"))
        .map((finding) => finding.id),
    ).toEqual(review.map((finding) => finding.id))
  })

  test("passes review signals through the analysis job pipeline", async () => {
    const target = await mkdtemp(join(tmpdir(), "review-signals-job-"))
    await cp(fixture, target, { recursive: true })
    execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
    execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
    execFileSync("git", ["add", "."], { cwd: target })
    execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })
    const [runtime, runtimeError] = await AnalysisRuntime.create(target)
    expect(runtimeError).toBeNull()
    if (runtime === null) return
    const project = runtime.currentProject()
    expect(project).not.toBeNull()
    if (project === null) return
    const [job] = runtime.jobs.start(project)
    if (job === null) throw new Error("job unavailable")
    for (let attempt = 0; attempt < 200; attempt++) {
      const current = runtime.jobs.get(job.id)
      if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) break
      await Bun.sleep(50)
    }
    const snapshot = runtime.latest(project)
    expect(snapshot).not.toBeNull()
    if (snapshot === null) return
    const spec = runtime.spec(project)
    expect(spec).not.toBeNull()
    const ids =
      spec?.findings
        .filter((finding) => finding.rule_id.startsWith("REV-"))
        .map((finding) => finding.id) ?? []
    expect(ids.some((id) => id.startsWith("FIND-REV-002-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-003-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-005-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-006-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-007-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-008-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-009-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-010-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-011-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-012-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-013-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-014-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-015-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-016-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-017-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-018-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-019-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-020-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-021-"))).toBe(true)
    expect(ids.some((id) => id.startsWith("FIND-REV-022-"))).toBe(true)
    runtime.close()
  }, 20000)
})
