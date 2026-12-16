import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { AnalysisDatabase, GeneratedSpecRepository } from "../src/persistence"
import {
  GENERATED_SPEC_VERSION,
  GeneratedSpecFreshness,
  type GeneratedConceptualElement,
  type GeneratedSpec,
} from "../src/spec"

function element(): GeneratedConceptualElement {
  return {
    id: "SYS-SAMPLE",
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
      schema_version: 3,
    },
    project: { id: "PROJ-1", name: "sample", root: ".", language: "typescript" },
    architecture: {
      system: element(),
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

describe("generated spec freshness", () => {
  const freshness = new GeneratedSpecFreshness()

  test("classifies current, stale, missing, and invalid generated specs", () => {
    const current = freshness.inspect(spec())
    expect(current.state).toBe("current")
    expect(current.spec?.version).toBe(GENERATED_SPEC_VERSION)
    expect(current.reason).toBeNull()

    const stale = freshness.inspect({ ...spec(), version: GENERATED_SPEC_VERSION - 1 })
    expect(stale.state).toBe("stale")
    expect(stale.spec).toBeNull()
    expect(stale.reason).toContain("stale")

    const missing = freshness.inspect(null)
    expect(missing.state).toBe("missing")
    expect(missing.spec).toBeNull()

    const invalid = spec()
    invalid.snapshot.schema_version = 0
    const invalidResult = freshness.inspect(invalid)
    expect(invalidResult.state).toBe("invalid")
    expect(invalidResult.spec).toBeNull()
    expect(invalidResult.reason).toContain("schema_version")

    const brokenReference = spec()
    brokenReference.mappings.push({
      id: "MAP-1",
      conceptual_id: "CMP-missing",
      implementation_id: "FILE-missing",
      confidence: "observed",
      evidence: [],
      provenance: "test",
    })
    const referenceResult = freshness.inspect(brokenReference)
    expect(referenceResult.state).toBe("invalid")
    expect(referenceResult.reason).toContain("mapping")
  })

  test("rejects invalid generated specs at repository persistence", async () => {
    const target = await mkdtemp(join(tmpdir(), "generated-spec-repository-"))
    const [database, databaseError] = AnalysisDatabase.open(target)
    expect(databaseError).toBeNull()
    if (database === null) return
    const repository = new GeneratedSpecRepository(database)
    const invalid = spec()
    invalid.architecture.system.label = ""
    const [savedInvalid, invalidError] = repository.save("SNAP-1", invalid)
    expect(savedInvalid).toBeNull()
    expect(invalidError).not.toBeNull()
    database.close()
  })
})
