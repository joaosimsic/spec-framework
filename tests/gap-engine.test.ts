import { describe, expect, test } from "bun:test"
import { GapEngine } from "../src/gap"
import {
  GENERATED_SPEC_VERSION,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "../src/spec"
import type { TargetDesign, TargetElement } from "../src/design"

function element(overrides: Partial<GeneratedConceptualElement>): GeneratedConceptualElement {
  return {
    id: "unknown",
    type: "component",
    label: "unknown",
    label_role: "UNCLASSIFIED",
    label_anchor: "unknown",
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
    ...overrides,
  }
}

function spec(): GeneratedSpec {
  const cli = element({
    id: "CMP-CLI",
    label: "CLI spec",
    label_role: "CLI",
    label_anchor: "spec",
  })
  const storage = element({
    id: "CMP-STORAGE",
    label: "API storage",
    label_role: "API",
    label_anchor: "storage",
  })
  const config = element({
    id: "INT-CONFIG",
    type: "interface",
    label: "HTTP /config",
    label_role: "HTTP",
    label_anchor: "/config",
  })

  return {
    version: GENERATED_SPEC_VERSION,
    snapshot: {
      id: "SNAP-1",
      project_id: "PROJ-1",
      commit: "abc123",
      dirty: false,
      analyzer: "typescript",
      analyzer_version: "1",
      schema_version: 2,
    },
    project: { id: "PROJ-1", name: "sample", root: ".", language: "typescript" },
    architecture: {
      system: element({
        id: "SYS-SAMPLE",
        type: "system",
        label: "SYSTEM sample",
        label_role: "SYSTEM",
        label_anchor: "sample",
      }),
      subsystems: [],
      components: [cli, storage],
      interfaces: [config],
      data_stores: [],
      external_systems: [],
      relationships: [
        {
          id: "REL-1",
          source_id: "CMP-CLI",
          target_id: "INT-CONFIG",
          type: "calls",
          resolution: "static",
          confidence: "observed",
          provenance: "test",
          evidence: [],
        },
        {
          id: "REL-2",
          source_id: "CMP-CLI",
          target_id: "CMP-STORAGE",
          type: "calls",
          resolution: "static",
          confidence: "observed",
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
    boundaries: { endpoints: [], crossings: [] },
    lineage: { nodes: [], paths: [] },
    implementation: { files: [], symbols: [] },
    mappings: [],
    hypotheses: [],
    requirements: [],
    behaviors: [],
    contracts: [],
    verification: [],
    flows: [],
    findings: [],
    evidence: [],
    unknowns: [],
  }
}

function targetElement(overrides: Partial<TargetElement>): TargetElement {
  return {
    id: "element:unknown",
    name: "Unknown",
    kind: "component",
    parent_id: null,
    responsibility: "",
    notes: "",
    anchors: [],
    ...overrides,
  }
}

function design(options: { storage: boolean; relation: boolean }): TargetDesign {
  return {
    version: 1,
    name: "sample",
    elements: [
      targetElement({
        id: "element:cli",
        name: "Spec CLI",
        responsibility: "Runs the spec commands.",
        anchors: ["spec"],
      }),
      ...(options.storage
        ? [
            targetElement({
              id: "element:storage",
              name: "Storage",
              responsibility: "Keeps records.",
              anchors: ["storage"],
            }),
          ]
        : []),
      targetElement({
        id: "element:notifications",
        name: "Notifications",
        responsibility: "Sends notifications.",
      }),
    ],
    relations: options.relation
      ? [
          {
            id: "relation:cli-uses-storage",
            source_id: "element:cli",
            target_id: "element:storage",
            kind: "uses",
            note: "",
          },
        ]
      : [],
  }
}

describe("gap engine", () => {
  test("reports nothing until a design exists", () => {
    const report = new GapEngine().report(spec(), {
      version: 1,
      name: "empty",
      elements: [],
      relations: [],
    })

    expect(report.design_ready).toBe(false)
    expect(report.findings).toEqual([])
    expect(report.summary).toEqual({ unimplemented: 0, unplanned: 0, connections: 0 })
  })

  test("compares architecture units and groups the summary", () => {
    const report = new GapEngine().report(spec(), design({ storage: false, relation: false }))

    expect(report.design_ready).toBe(true)
    expect(report.summary).toEqual({ unimplemented: 1, unplanned: 1, connections: 0 })
    const unimplemented = report.findings.find((finding) => finding.kind === "unimplemented_target")
    expect(unimplemented?.statement).toBe(
      "The design includes Notifications, but nothing in the code provides it yet.",
    )
    const unplanned = report.findings.filter((finding) => finding.kind === "unplanned_behavior")
    expect(unplanned.map((finding) => finding.derived_element_id)).toEqual(["CMP-STORAGE"])
  })

  test("reports a code connection missing from the design", () => {
    const findings = new GapEngine().compare(spec(), design({ storage: true, relation: false }))
    const connection = findings.find((finding) => finding.kind === "unplanned_connection")

    expect(connection?.statement).toBe(
      "The code connects CLI spec to API storage, but the design does not connect Spec CLI and Storage.",
    )
  })

  test("matches by anchor before name", () => {
    const target: TargetDesign = {
      version: 1,
      name: "sample",
      elements: [
        targetElement({
          id: "element:runner",
          name: "Command runner",
          responsibility: "Runs commands.",
          anchors: ["spec"],
        }),
      ],
      relations: [],
    }
    const findings = new GapEngine().compare(spec(), target)

    expect(findings.some((finding) => finding.target_element_id === "element:runner")).toBe(false)
  })

  test("never matches across mismatched element kinds", () => {
    const mismatched: TargetDesign = {
      version: 1,
      name: "sample",
      elements: [
        targetElement({
          id: "element:spec",
          name: "Spec data",
          kind: "data_store",
          responsibility: "Holds spec data.",
          anchors: ["spec"],
        }),
      ],
      relations: [],
    }
    const findings = new GapEngine().compare(spec(), mismatched)

    expect(findings.some((finding) => finding.target_element_id === "element:spec")).toBe(true)
  })
})
