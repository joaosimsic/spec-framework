import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import { GENERATED_SPEC_VERSION, GeneratedSpecValidator, type GeneratedSpec } from "../src/spec"

const fixture = join(import.meta.dir, "fixtures", "repositories", "boundary-basic")

async function analyze(root: string) {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")

  return { scan, snapshot }
}

async function generateSpec(root: string, name: string): Promise<GeneratedSpec> {
  const { scan, snapshot: ir } = await analyze(root)
  const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: name,
    root,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const project: ProjectRecord = {
    id: "PROJ-1",
    name,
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
    findingCount: ir.findings.length,
    mapping: null,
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
    findings: ir.findings,
    boundaries: ir.boundaries,
    lineage: ir.lineage,
    architecture,
    hypotheses: [],
  })
}

describe("directional boundary model", () => {
  test("derives directional endpoints, crossings, roles, targets, and explicit unknowns", async () => {
    const { snapshot } = await analyze(fixture)
    const { endpoints, crossings } = snapshot.boundaries
    expect(endpoints).toHaveLength(8)
    expect(crossings).toHaveLength(10)

    const filesystem = endpoints.find((endpoint) => endpoint.channel === "filesystem")
    expect(filesystem?.kind).toBe("storage")
    expect(filesystem?.target).toEqual({
      status: "resolved",
      identity: "data/input.json",
      reason: null,
    })
    expect(filesystem?.roles).toEqual(["source", "sink"])

    const network = endpoints.find((endpoint) => endpoint.channel === "https")
    expect(network?.kind).toBe("network")
    expect(network?.target.identity).toBe("https://api.example.test/v1/events")
    expect(network?.roles).toEqual(["source"])

    const dynamicNetwork = endpoints.find(
      (endpoint) => endpoint.kind === "network" && endpoint.target.status === "unresolved",
    )
    expect(dynamicNetwork?.channel).toBe("unknown")
    expect(dynamicNetwork?.target).toEqual({
      status: "unresolved",
      identity: null,
      reason: "dynamic",
    })
    expect(dynamicNetwork?.roles).toEqual(["source"])

    const environment = endpoints.find((endpoint) => endpoint.channel === "environment")
    expect(environment?.target.identity).toBe("API_TOKEN")
    expect(environment?.kind).toBe("configuration")

    const database = endpoints.find((endpoint) => endpoint.target.identity === "sqlite:app.db")
    expect(database?.kind).toBe("storage")
    expect(database?.channel).toBe("database")

    const unresolvedDatabase = endpoints.find(
      (endpoint) => endpoint.channel === "database" && endpoint.target.status === "unresolved",
    )
    expect(unresolvedDatabase?.roles).toEqual(["source", "sink"])
    expect(unresolvedDatabase?.target.reason).toBe("unknown-source")
    expect(
      crossings.filter((crossing) => crossing.endpointId === unresolvedDatabase?.id),
    ).toHaveLength(2)

    expect(endpoints.find((endpoint) => endpoint.channel === "process")?.target.identity).toBe(
      "git",
    )
    expect(endpoints.find((endpoint) => endpoint.channel === "stderr")?.target.identity).toBe(
      "stderr",
    )

    for (const crossing of crossings) {
      expect(crossing.basis).toBe("static-inferred")
      expect(crossing.direction).toBe(crossing.role === "source" ? "in" : "out")
      expect(crossing.owner.symbolId).toBe("SYM-src/io.ts#ingest")
      expect(crossing.evidence.length).toBeGreaterThan(0)
    }
    for (const endpoint of endpoints) {
      expect(endpoint.evidence.length).toBeGreaterThan(0)
      if (endpoint.target.status !== "resolved") {
        expect(endpoint.target.identity).toBeNull()
        expect(endpoint.unknowns.length).toBeGreaterThan(0)
      }
    }
    const serialized = JSON.stringify(snapshot.boundaries)
    expect(serialized).not.toContain("secret-token")
    expect(serialized).not.toContain("token=")
    expect(serialized).not.toContain("Bearer")
  })

  test("keeps boundary identities stable when source lines move", async () => {
    const source = await readFile(join(fixture, "src", "io.ts"), "utf8")
    const root = await mkdtemp(join(tmpdir(), "boundary-stability-"))
    const copy = join(root, "boundary-basic")
    await cp(fixture, copy, { recursive: true })
    await writeFile(join(copy, "src", "io.ts"), `\n\n${source}`)

    const original = await analyze(fixture)
    const shifted = await analyze(copy)
    expect(shifted.snapshot.boundaries.endpoints.map((endpoint) => endpoint.id)).toEqual(
      original.snapshot.boundaries.endpoints.map((endpoint) => endpoint.id),
    )
    expect(shifted.snapshot.boundaries.crossings.map((crossing) => crossing.id)).toEqual(
      original.snapshot.boundaries.crossings.map((crossing) => crossing.id),
    )
    expect(
      Math.max(...shifted.snapshot.boundaries.crossings.map((crossing) => crossing.line)),
    ).toBeGreaterThan(
      Math.max(...original.snapshot.boundaries.crossings.map((crossing) => crossing.line)),
    )

    const originalSpec = await generateSpec(fixture, "boundary-basic")
    const shiftedSpec = await generateSpec(copy, "boundary-basic")
    expect(shiftedSpec.boundaries.endpoints.map((endpoint) => endpoint.id)).toEqual(
      originalSpec.boundaries.endpoints.map((endpoint) => endpoint.id),
    )
    expect(shiftedSpec.boundaries.crossings.map((crossing) => crossing.id)).toEqual(
      originalSpec.boundaries.crossings.map((crossing) => crossing.id),
    )
  })

  test("carries boundaries into generated spec with owner components and evidence", async () => {
    const spec = await generateSpec(fixture, "boundary-basic")
    expect(spec.version).toBe(GENERATED_SPEC_VERSION)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(spec)[1]).toBeNull()
    expect(validator.checkReferences(spec)[1]).toBeNull()

    const evidence = new Set(spec.evidence.map((item) => item.id))
    const filesystem = spec.boundaries.endpoints.find(
      (endpoint) => endpoint.channel === "filesystem",
    )
    expect(filesystem).toBeDefined()
    expect(filesystem?.evidence.every((reference) => evidence.has(reference))).toBe(true)
    const crossings = spec.boundaries.crossings.filter(
      (crossing) => crossing.endpoint_id === filesystem?.id,
    )
    expect(crossings.map((crossing) => crossing.role).sort()).toEqual(["sink", "source"])
    for (const crossing of crossings) {
      expect(crossing.owner.component_id).toStartWith("CMP-")
      expect(crossing.owner.symbol_id).toBe("SYM-src/io.ts#ingest")
      expect(crossing.owner.interface_id).toBeNull()
      expect(crossing.evidence.every((reference) => evidence.has(reference))).toBe(true)
    }
    expect(spec.boundaries.endpoints.map((endpoint) => endpoint.id)).toEqual(
      [...spec.boundaries.endpoints.map((endpoint) => endpoint.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )
    expect(spec.boundaries.crossings.map((crossing) => crossing.id)).toEqual(
      [...spec.boundaries.crossings.map((crossing) => crossing.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )
    expect(JSON.stringify(spec.boundaries)).not.toContain("secret-token")
  })

  test("validates boundary structure, identities, references, and evidence", async () => {
    const spec = await generateSpec(fixture, "boundary-basic")
    const validator = new GeneratedSpecValidator()

    const badKind = structuredClone(spec)
    const badKindEndpoint = badKind.boundaries.endpoints[0]
    if (badKindEndpoint === undefined) throw new Error("endpoint unavailable")
    badKindEndpoint.kind = "invalid" as never
    expect(validator.check(badKind)[1]).not.toBeNull()

    const missingEvidence = structuredClone(spec)
    const missingEvidenceCrossing = missingEvidence.boundaries.crossings[0]
    if (missingEvidenceCrossing === undefined) throw new Error("crossing unavailable")
    missingEvidenceCrossing.evidence = []
    expect(validator.check(missingEvidence)[1]).not.toBeNull()

    const duplicate = structuredClone(spec)
    const duplicateCrossing = duplicate.boundaries.crossings[0]
    if (duplicateCrossing === undefined) throw new Error("crossing unavailable")
    duplicate.boundaries.crossings.push(structuredClone(duplicateCrossing))
    const [, duplicateError] = validator.check(duplicate)
    expect(duplicateError).toContain("duplicate")

    const missingEndpoint = structuredClone(spec)
    const missingEndpointCrossing = missingEndpoint.boundaries.crossings[0]
    if (missingEndpointCrossing === undefined) throw new Error("crossing unavailable")
    missingEndpointCrossing.endpoint_id = "BND-missing"
    expect(validator.checkReferences(missingEndpoint)[1]).not.toBeNull()

    const mismatchedRole = structuredClone(spec)
    const endpoint = mismatchedRole.boundaries.endpoints.find(
      (candidate) => candidate.roles.length === 1,
    )
    const crossing = mismatchedRole.boundaries.crossings.find(
      (candidate) => candidate.endpoint_id === endpoint?.id,
    )
    if (endpoint !== undefined && crossing !== undefined) {
      endpoint.roles = [endpoint.roles[0] === "source" ? "sink" : "source"]
      expect(validator.checkReferences(mismatchedRole)[1]).not.toBeNull()
    }
  })
})
