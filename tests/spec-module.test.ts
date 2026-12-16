import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  GENERATED_SPEC_VERSION,
  GeneratedSpecIdentity,
  GeneratedSpecValidator,
  GeneratedSpecWriter,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "../src/spec"

function element(id: string): GeneratedConceptualElement {
  return {
    id,
    type: "system",
    label: "Sample",
    label_role: "SYSTEM",
    label_anchor: "sample",
    label_evidence: ["spec-framework.json#project.name"],
    parent_id: null,
    summary: "Sample system.",
    confidence: "observed",
    status: "observed",
    provenance: "test",
    evidence: ["test"],
    entry_points: [],
    public_surface: [],
    data_access: [],
    tests: [],
    unknowns: [],
  }
}

function spec(): GeneratedSpec {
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
      system: element("SYS-SAMPLE"),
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
    behaviors: [],
    contracts: [],
    verification: [],
    flows: [],
    findings: [],
    evidence: [],
    unknowns: [],
  }
}

describe("generated spec module", () => {
  test("derives deterministic identities with stable prefixes", () => {
    const component = GeneratedSpecIdentity.component(["http:/health"])
    expect(component).toBe(GeneratedSpecIdentity.component(["http:/health"]))
    expect(component.startsWith("CMP-")).toBe(true)
    expect(GeneratedSpecIdentity.system("Sample")).toStartWith("SYS-")
    expect(GeneratedSpecIdentity.subsystem("HTTP")).toStartWith("SUB-")
    expect(GeneratedSpecIdentity.interface("http", "/health")).toStartWith("IFACE-")
    expect(GeneratedSpecIdentity.dataStore("database", "orders")).toStartWith("DATA-")
    expect(GeneratedSpecIdentity.externalSystem("node:fs")).toStartWith("EXT-")
    expect(GeneratedSpecIdentity.relationship("CMP-A", "calls", "CMP-B")).toStartWith("REL-")
    expect(GeneratedSpecIdentity.digest("value")).toHaveLength(64)
  })

  test("writes the canonical generated spec path", async () => {
    const root = await mkdtemp(join(tmpdir(), "spec-writer-"))
    const [path, writeError] = await new GeneratedSpecWriter(root).write(spec())
    expect(writeError).toBeNull()
    expect(path).toBe(join(root, "spec", "generated", "spec.gen.json"))
    const text = await Bun.file(path ?? "").text()
    expect(text.endsWith("\n")).toBe(true)
    expect(JSON.parse(text)).toMatchObject({ version: GENERATED_SPEC_VERSION })
  })

  test("rejects invalid generated spec before writing", async () => {
    const root = await mkdtemp(join(tmpdir(), "spec-writer-invalid-"))
    const invalid = spec()
    invalid.architecture.system.label = ""
    const [path, writeError] = await new GeneratedSpecWriter(root).write(invalid)
    expect(path).toBeNull()
    expect(writeError).not.toBeNull()
    expect(await Bun.file(join(root, "spec", "generated", "spec.gen.json")).exists()).toBe(false)
  })

  test("rejects a wrong version and missing reference identities", () => {
    const wrongVersion = { ...spec(), version: 1 }
    expect(new GeneratedSpecValidator().check(wrongVersion)[1]).not.toBeNull()
    const invalid = spec()
    invalid.mappings.push({
      id: "MAP-1",
      conceptual_id: "CMP-missing",
      implementation_id: "FILE-missing",
      confidence: "observed",
      evidence: [],
      provenance: "test",
    })
    expect(new GeneratedSpecValidator().checkReferences(invalid)[1]).not.toBeNull()
  })
})
