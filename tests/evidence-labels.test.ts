import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  EvidenceLabels,
  EvidenceLabelSummaryFactory,
  EvidenceLabelValidator,
  type GeneratedEvidenceLabelSummary,
} from "../src/evidence"
import { PacketPresenter } from "../src/refinement/packet-presenter"
import type { BlindPacket } from "../src/refinement"
import {
  GENERATED_SPEC_VERSION,
  GeneratedSpecValidator,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "../src/spec"

function element(
  id: string,
  type: GeneratedConceptualElement["type"],
  confidence: GeneratedConceptualElement["confidence"],
): GeneratedConceptualElement {
  return {
    id,
    type,
    label: id,
    label_role: "CAPABILITY",
    label_anchor: id,
    label_evidence: [`evidence ${id}`],
    parent_id: null,
    summary: `${id} summary.`,
    confidence,
    status: confidence,
    provenance: "test",
    evidence: [`evidence ${id}`],
    entry_points: [],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
  }
}

function fixtureSpec(): GeneratedSpec {
  const endpointBase = {
    kind: "configuration" as const,
    channel: "environment" as const,
    target: { status: "resolved" as const, identity: "TARGET", reason: null },
    roles: ["source" as const],
    label: "Environment TARGET",
    evidence: ["EVD-X"],
    unknowns: [],
  }
  const crossingBase = {
    endpoint_id: "BND-A",
    role: "source" as const,
    direction: "in" as const,
    owner: { component_id: "CMP-A", symbol_id: "SYM-A", interface_id: null },
    operation: "read" as const,
    resolution: "resolved" as const,
    evidence: ["EVD-X"],
    unknowns: [],
  }
  const findingBase = {
    severity: "warning" as const,
    scope: {
      entry_point_id: null,
      component_id: null,
      symbol_id: null,
      lineage_path_id: null,
      scenario_id: null,
      session_id: null,
    },
    affected_ids: ["CMP-A"],
    evidence: [{ ref: "CMP-A", anchor: null, note: "evidence" }],
    explanation: "Explanation.",
    recommendation: "Recommendation.",
    unknowns: [],
    comparative: null,
  }
  return {
    version: GENERATED_SPEC_VERSION,
    snapshot: {
      id: "SNAP-1",
      project_id: "PROJ-1",
      commit: "abc123",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "1",
      schema_version: 3,
    },
    project: { id: "PROJ-1", name: "fixture", root: ".", language: "typescript" },
    architecture: {
      system: element("SYS-A", "system", "observed"),
      subsystems: [],
      components: [
        element("CMP-A", "component", "inferred"),
        element("CMP-B", "component", "ambiguous"),
        element("CMP-C", "component", "unknown"),
      ],
      interfaces: [element("IFACE-A", "interface", "observed")],
      data_stores: [],
      external_systems: [],
      relationships: [
        {
          id: "REL-A",
          source_id: "CMP-A",
          target_id: "CMP-B",
          type: "calls",
          resolution: "resolved",
          confidence: "observed",
          provenance: "test",
          evidence: [],
        },
        {
          id: "REL-B",
          source_id: "CMP-A",
          target_id: "CMP-C",
          type: "references",
          resolution: "resolved",
          confidence: "inferred",
          provenance: "test",
          evidence: [],
        },
      ],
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
    boundaries: {
      endpoints: [{ id: "BND-A", confidence: "inferred", ...endpointBase }],
      crossings: [
        {
          id: "CROSS-OBS",
          basis: "observed",
          confidence: "inferred",
          ...crossingBase,
        },
        {
          id: "CROSS-UNK",
          basis: "static-inferred",
          confidence: "unknown",
          ...crossingBase,
        },
        {
          id: "CROSS-STATIC",
          basis: "static-inferred",
          confidence: "ambiguous",
          ...crossingBase,
        },
      ],
    },
    lineage: {
      nodes: [
        {
          id: "LN-A",
          kind: "callable",
          ref: null,
          label: "Callable",
          evidence: ["EVD-X"],
          confidence: "inferred",
          unknowns: [],
        },
      ],
      paths: [
        {
          id: "LIN-A",
          entry_point_id: "ENTRY-A",
          source_crossing_id: "CROSS-STATIC",
          sink_crossing_id: null,
          status: "unresolved",
          steps: [
            {
              node_id: "LN-A",
              branch: { condition: null, case: null, edge: null },
              state: null,
            },
          ],
          unknowns: [{ kind: "unresolved-call", node_id: "LN-A", detail: "handler()" }],
          evidence: ["CROSS-STATIC"],
          confidence: "unknown",
        },
      ],
    },
    implementation: {
      files: [{ id: "FILE-A", path: "src/a.ts", language: "typescript" }],
      symbols: [
        {
          id: "SYM-A",
          file_id: "FILE-A",
          type: "function",
          name: "run",
          qualified_name: "run",
          signature: "run()",
          start_line: 1,
          end_line: 2,
          visibility: "public",
          exported: true,
        },
      ],
    },
    mappings: [
      {
        id: "MAP-A",
        conceptual_id: "CMP-A",
        implementation_id: "FILE-A",
        confidence: "observed",
        evidence: [],
        provenance: "test",
      },
    ],
    hypotheses: [
      {
        id: "HYP-ARCH",
        conceptual_id: "CMP-A",
        text: "AI responsibility.",
        evidence: [],
        confidence: 0.5,
        provider: "fake",
        model: "fake-model",
        prompt_version: "1",
        input_hashes: ["hash"],
        status: "valid",
      },
    ],
    requirements: [
      {
        id: "REQ-A",
        kind: "observed_behavior",
        title: "Behavior",
        statement: "Statement.",
        component: "CMP-A",
        entry_point: null,
        evidence: [],
        confidence: "inferred",
        status: "inferred",
        unknowns: [],
      },
    ],
    behaviors: [
      {
        id: "BEH-A",
        symbol_id: "SYM-A",
        owner: "CMP-A",
        entry_points: [],
        parameters: [],
        returns: [],
        throws: [],
        side_effects: [],
        data_access: [],
        external_calls: [],
        nodes: [
          {
            id: "BEH-A#0",
            kind: "entry",
            text: null,
            anchor: {
              file: "src/a.ts",
              start_line: 1,
              start_column: 1,
              end_line: 1,
              end_column: 2,
            },
          },
        ],
        edges: [],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [],
      },
      {
        id: "BEH-B",
        symbol_id: "SYM-A",
        owner: "CMP-A",
        entry_points: [],
        parameters: [],
        returns: [],
        throws: [],
        side_effects: [],
        data_access: [],
        external_calls: [],
        nodes: [],
        edges: [],
        tests: [],
        unknowns: [],
        confidence: "inferred",
        evidence: [],
      },
    ],
    contracts: [
      {
        id: "CON-A",
        kind: "type_definition",
        title: "Type A",
        owner: null,
        surface: ["interface A {}"],
        evidence: [],
        confidence: "ambiguous",
        status: "ambiguous",
      },
    ],
    verification: [
      {
        id: "VER-A",
        method: "test",
        title: "tests",
        target: "tests",
        result: "unknown",
        evidence: [],
        confidence: "observed",
        status: "observed",
      },
    ],
    flows: [
      {
        id: "FLOW-A",
        entryPointId: "ENTRY-A",
        steps: [],
        paths: [],
        sources: [],
        sinks: [],
        returns: [],
        errors: [],
        evidence: "static",
        confidence: "ambiguous",
        unknowns: [],
        limitsReached: [],
      },
    ],
    findings: [
      {
        id: "FIND-REV-001-test",
        rule_id: "REV-001",
        category: "duplicate_behavior",
        family: "deterministic",
        title: "Duplicate",
        confidence: "inferred",
        ...findingBase,
      },
      {
        id: "HYP-test",
        rule_id: "ARC-005",
        category: "scattered_behavior",
        family: "ai_hypothesis",
        title: "Hypothesis",
        confidence: "observed",
        ...findingBase,
        provider: "fake",
        model: "fake-model",
        prompt_version: "1",
        input_hashes: ["hash"],
      },
    ],
    evidence: [],
    unknowns: [
      { id: "UNK-A", reason: "Unresolved call", source: "SYM-A", confidence: "unknown" },
      { id: "UNK-B", reason: "Dynamic target", source: "CROSS-UNK", confidence: "unknown" },
    ],
  }
}

describe("evidence labels", () => {
  test("normalizes aliases into the four canonical labels", () => {
    const cases = [
      ["observed", "observed"],
      ["Observed in captured run", "observed"],
      ["static-inferred", "static-inferred"],
      ["inferred", "static-inferred"],
      ["ambiguous", "static-inferred"],
      ["unknown", "unknown"],
      ["ai_hypothesis", "ai-hypothesis"],
      ["AI hypothesis", "ai-hypothesis"],
      ["ai_inferred", "ai-hypothesis"],
    ] as const
    for (const [value, expected] of cases) {
      const [label, error] = EvidenceLabels.normalize(value)
      expect(error).toBeNull()
      expect(label).toBe(expected)
    }
    expect(EvidenceLabels.normalize("invented")[1]).not.toBeNull()
    expect(EvidenceLabels.display("observed")).toBe("Observed")
    expect(EvidenceLabels.display("static-inferred")).toBe("Static-inferred")
    expect(EvidenceLabels.display("unknown")).toBe("Unknown")
    expect(EvidenceLabels.display("ai-hypothesis")).toBe("AI hypothesis")
    expect(EvidenceLabels.forFinding("ai_hypothesis", "observed")).toBe("ai-hypothesis")
    expect(EvidenceLabels.forFinding("deterministic", "unknown")).toBe("unknown")
    expect(EvidenceLabels.forBoundaryCrossing("observed", "unknown")).toBe("observed")
    expect(EvidenceLabels.forBoundaryCrossing("static-inferred", "unknown")).toBe("unknown")
    expect(EvidenceLabels.forBoundaryCrossing("static-inferred", "ambiguous")).toBe(
      "static-inferred",
    )
    expect(EvidenceLabels.forFlowEvidence("runtime", "inferred")).toBe("observed")
    expect(EvidenceLabels.forFlowEvidence("ai_inferred", "inferred")).toBe("ai-hypothesis")
    expect(EvidenceLabels.forFlowEvidence("static", "inferred")).toBe("static-inferred")
  })

  test("counts every evidence-bearing spec record consistently", () => {
    const spec = fixtureSpec()
    const summary = EvidenceLabelSummaryFactory.summarize(spec)
    expect(summary).toEqual({
      counts: {
        observed: 7,
        "static-inferred": 11,
        unknown: 5,
        "ai-hypothesis": 2,
      },
      total: 25,
    })
    expect(EvidenceLabelSummaryFactory.lines(summary)).toEqual([
      "- observed: 7",
      "- static-inferred: 11",
      "- unknown: 5",
      "- AI hypothesis: 2",
      "- total: 25",
    ])
    const [parsed, parseError] = EvidenceLabelSummaryFactory.parse(summary)
    expect(parseError).toBeNull()
    expect(parsed).toEqual(summary)
    expect(
      EvidenceLabelSummaryFactory.parse({ counts: summary.counts, total: 99 })[1],
    ).not.toBeNull()
  })

  test("validates canonical labels in generated specs", () => {
    const spec = fixtureSpec()
    const validator = new GeneratedSpecValidator()
    expect(validator.check(spec)[1]).toBeNull()
    expect(EvidenceLabelValidator.spec(spec)[1]).toBeNull()
    const invalidConfidence = structuredClone(spec)
    invalidConfidence.architecture.components[0]!.confidence = "invented" as never
    expect(validator.check(invalidConfidence)[1]).not.toBeNull()
    const invalidFinding = structuredClone(spec)
    invalidFinding.findings[1]!.family = "invented" as never
    expect(validator.check(invalidFinding)[1]).not.toBeNull()
    const invalidFlow = structuredClone(spec)
    invalidFlow.flows[0]!.evidence = "invented" as never
    expect(validator.check(invalidFlow)[1]).not.toBeNull()
  })
})

describe("packet evidence labels", () => {
  test("renders normalized labels and the summary from frozen packet data", async () => {
    const spec = fixtureSpec()
    const summary: GeneratedEvidenceLabelSummary = EvidenceLabelSummaryFactory.summarize(spec)
    const directory = await mkdtemp(join(tmpdir(), "evidence-labels-packet-"))
    await mkdir(join(directory, "view"), { recursive: true })
    await writeFile(
      join(directory, "graph-depth-4.json"),
      JSON.stringify({
        data: {
          nodes: [
            {
              id: "CMP-A",
              label: "Capability A",
              kind: "component",
              parent_id: null,
              summary: "Does work.",
              confidence: "inferred",
            },
          ],
          edges: [],
        },
      }),
    )
    await writeFile(join(directory, "findings.json"), JSON.stringify({ data: spec.findings }))
    await writeFile(join(directory, "flows.json"), JSON.stringify({ data: spec.flows }))
    await writeFile(
      join(directory, "architecture.json"),
      JSON.stringify({ data: { coverage: {}, summary: {}, unknowns: spec.unknowns } }),
    )
    await writeFile(join(directory, "boundaries.json"), JSON.stringify({ data: spec.boundaries }))
    await writeFile(join(directory, "lineage.json"), JSON.stringify({ data: spec.lineage }))
    await writeFile(join(directory, "evidence-labels.json"), JSON.stringify({ data: summary }))
    const packet: BlindPacket = {
      directory,
      manifestPath: join(directory, "packet.json"),
      files: [],
      subjectName: "fixture",
      subjectCommit: "commit",
      toolCommit: "tool",
      specHash: "hash",
    }
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, [
      { id: "Q1", prompt: "What is the system?" },
    ])
    expect(presentError).toBeNull()
    const sections = presented?.sections ?? []
    const evidenceSection = sections.find((section) => section.id === "evidence-labels")
    expect(evidenceSection?.text).toBe(EvidenceLabelSummaryFactory.lines(summary).join("\n"))
    const findings = sections.find((section) => section.id === "findings")?.text ?? ""
    expect(findings).toContain("family=deterministic")
    expect(findings).toContain("evidence-label=static-inferred")
    expect(findings).toContain("family=ai_hypothesis")
    expect(findings).toContain("evidence-label=ai-hypothesis")
    const boundaries = sections.find((section) => section.id === "directional-boundaries")?.text
    expect(boundaries).toContain("basis=observed confidence=inferred evidence-label=observed")
    expect(boundaries).toContain("basis=static-inferred confidence=unknown evidence-label=unknown")
    const lineage = sections.find((section) => section.id === "lineage")?.text ?? ""
    expect(lineage).toContain("confidence=unknown evidence-label=unknown")
  })
})
