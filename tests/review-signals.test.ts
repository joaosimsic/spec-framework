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
    id: `MAP-${implementationId}`,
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
    expect(review.some((finding) => finding.rule_id === "REV-001")).toBe(false)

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

    const lineage = review.find((finding) => finding.rule_id === "REV-003")
    expect(lineage).toBeDefined()
    expect(lineage?.category).toBe("unknown_boundary")
    expect(lineage?.scope.entry_point_id).toBe("ENTRY-library_api-SYM-src/io.ts#ingest")
    expect(lineage?.affected_ids.every((id) => id.startsWith("LIN-"))).toBe(true)
    expect(lineage?.unknowns.length).toBeGreaterThan(0)

    for (const finding of review) {
      expect(finding.family).toBe("deterministic")
      expect(finding.id).toStartWith(`FIND-${finding.rule_id}-`)
      expect(["observed", "inferred", "ambiguous", "unknown"]).toContain(finding.confidence)
      expect(finding.evidence.length).toBeGreaterThan(0)
      expect(finding.comparative).toBeNull()
    }

    const source = await readFile(join(fixture, "src", "orders.ts"), "utf8")
    const shiftedRoot = await mkdtemp(join(tmpdir(), "review-signals-stability-"))
    const copy = join(shiftedRoot, "review-signals")
    await cp(fixture, copy, { recursive: true })
    await writeFile(join(copy, "src", "orders.ts"), `\n\n${source}`)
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
    runtime.close()
  }, 20000)
})
