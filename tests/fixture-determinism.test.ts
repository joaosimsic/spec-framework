import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import type { GeneratedSpec } from "../src/spec"

const fixturesDirectory = join(import.meta.dir, "fixtures", "repositories")

type SurfaceMapping = {
  surface: string
  fixtureRepository: string
  testFile: string
}

const surfaceMappings: SurfaceMapping[] = [
  {
    surface: "behavior",
    fixtureRepository: "typescript-basic",
    testFile: "analysis-behavior.test.ts",
  },
  {
    surface: "behavior",
    fixtureRepository: "typescript-basic",
    testFile: "analysis-typescript.test.ts",
  },
  { surface: "type", fixtureRepository: "type-only-surface", testFile: "type-definitions.test.ts" },
  { surface: "flow", fixtureRepository: "typescript-basic", testFile: "flows.test.ts" },
  { surface: "flow", fixtureRepository: "capabilities", testFile: "plan-flows.test.ts" },
  { surface: "boundary", fixtureRepository: "boundary-basic", testFile: "boundary-model.test.ts" },
  { surface: "lineage", fixtureRepository: "lineage-basic", testFile: "lineage-model.test.ts" },
]

async function analyzeFixture(fixtureRepository: string, reversedFiles: boolean) {
  const root = join(fixturesDirectory, fixtureRepository)
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const files = reversedFiles ? [...scan.files].reverse() : scan.files
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")

  return { root, scan, snapshot }
}

async function buildSpec(
  fixtureRepository: string,
  reversedFiles: boolean,
): Promise<GeneratedSpec> {
  const { root, scan, snapshot: ir } = await analyzeFixture(fixtureRepository, reversedFiles)
  const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: fixtureRepository,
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
    name: fixtureRepository,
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

describe("fixture-backed deterministic surface mapping", () => {
  test("maps every surface to a committed fixture repository and its exact-output test file", () => {
    const surfaces = [...new Set(surfaceMappings.map((mapping) => mapping.surface))].sort()
    expect(surfaces).toEqual(["behavior", "boundary", "flow", "lineage", "type"])
    for (const mapping of surfaceMappings) {
      expect(existsSync(join(fixturesDirectory, mapping.fixtureRepository))).toBe(true)
      expect(existsSync(join(import.meta.dir, mapping.testFile))).toBe(true)
    }
  })

  test("behavior surface is exact and identical across repeat and reversed-file runs", async () => {
    const first = await analyzeFixture("typescript-basic", false)
    const repeated = await analyzeFixture("typescript-basic", false)
    const reversed = await analyzeFixture("typescript-basic", true)
    expect(JSON.stringify(repeated.snapshot.behaviors)).toBe(
      JSON.stringify(first.snapshot.behaviors),
    )
    expect(JSON.stringify(reversed.snapshot.behaviors)).toBe(
      JSON.stringify(first.snapshot.behaviors),
    )
    expect(JSON.stringify(reversed.snapshot.callables)).toBe(
      JSON.stringify(first.snapshot.callables),
    )
    expect(first.snapshot.behaviors.map((behavior) => behavior.symbolId)).toEqual([
      "SYM-src/http.ts#health",
      "SYM-src/http.ts#register",
      "SYM-src/io.ts#save",
      "SYM-src/math.ts#add",
      "SYM-src/math.ts#Counter.increment",
      "SYM-src/service.ts#run",
    ])
    const add = first.snapshot.behaviors.find((behavior) => behavior.symbolId.endsWith("#add"))
    expect(add?.parameters).toEqual([
      { name: "left", type: "number", optional: false, rest: false, defaultValue: null },
      { name: "right", type: "number", optional: false, rest: false, defaultValue: null },
    ])
    expect(add?.returns.map((value) => value.text)).toEqual(["left + right"])
    const run = first.snapshot.behaviors.find((behavior) => behavior.symbolId.endsWith("#run"))
    expect(run?.returns.map((value) => value.text)).toEqual(["add(1, 2)"])
    expect(
      run?.nodes.some((node) => node.kind === "call" && node.calleeId === "SYM-src/math.ts#add"),
    ).toBe(true)
  })

  test("type surface is exact and identical across repeat and reversed-file runs", async () => {
    const first = await buildSpec("type-only-surface", false)
    const repeated = await buildSpec("type-only-surface", false)
    const reversed = await buildSpec("type-only-surface", true)
    expect(JSON.stringify(repeated.contracts)).toBe(JSON.stringify(first.contracts))
    expect(JSON.stringify(reversed.contracts)).toBe(JSON.stringify(first.contracts))
    const definitions = first.contracts
      .filter((contract) => contract.kind === "type_definition")
      .map((contract) => ({
        title: contract.title,
        surface: contract.surface,
        status: contract.status,
      }))
      .sort((left, right) => left.title.localeCompare(right.title))
    expect(definitions).toEqual([
      {
        title: "Type Organization",
        surface: ["export interface Organization { id: string profile: UserProfile }"],
        status: "observed",
      },
      {
        title: "Type ProfileKind",
        surface: ['export enum ProfileKind { Admin = "admin", Member = "member", }'],
        status: "observed",
      },
      {
        title: "Type UserId",
        surface: ["export type UserId = string"],
        status: "observed",
      },
      {
        title: "Type UserProfile",
        surface: ["export interface UserProfile { id: string displayName: string }"],
        status: "observed",
      },
    ])
  })

  test("flow surface is exact and identical across repeat and reversed-input runs", async () => {
    const first = await analyzeFixture("typescript-basic", false)
    const repeated = await analyzeFixture("typescript-basic", false)
    const analyzer = new FlowAnalyzer()
    const flows = analyzer.analyze(
      first.snapshot.elements,
      first.snapshot.relationships,
      first.snapshot.entryPoints,
    )
    const repeatedFlows = analyzer.analyze(
      repeated.snapshot.elements,
      repeated.snapshot.relationships,
      repeated.snapshot.entryPoints,
    )
    const reversedFlows = analyzer.analyze(
      [...first.snapshot.elements].reverse(),
      [...first.snapshot.relationships].reverse(),
      [...first.snapshot.entryPoints].reverse(),
    )
    expect(JSON.stringify(repeatedFlows)).toBe(JSON.stringify(flows))
    expect(JSON.stringify(reversedFlows)).toBe(JSON.stringify(flows))
    expect(flows).toHaveLength(4)
    const cli = flows.find((flow) => flow.entryPointId === "ENTRY-application_main-bin/cli.ts")
    expect(cli?.steps.map((step) => step.nodeId)).toEqual([
      "FILE-bin/cli.ts",
      "SYM-src/service.ts#run",
      "SYM-src/math.ts#add",
    ])
    expect(cli?.sinks).toEqual([
      { nodeId: "FILE-bin/cli.ts", channel: "standard_stream", source: "console.log", line: 4 },
    ])
    const save = flows.find((flow) => flow.entryPointId.includes(":save"))
    expect(save?.sources).toEqual([
      {
        nodeId: "SYM-src/io.ts#save",
        channel: "network",
        source: "fetch",
        target: "https://example.com",
        line: 3,
      },
    ])
    expect(save?.sinks).toEqual([
      {
        nodeId: "SYM-src/io.ts#save",
        channel: "filesystem",
        source: "Bun.write",
        target: "generated.txt",
        line: 2,
      },
    ])

    const capabilities = await analyzeFixture("capabilities", false)
    const capabilitiesRepeated = await analyzeFixture("capabilities", false)
    const capabilityFlows = analyzer.analyze(
      capabilities.snapshot.elements,
      capabilities.snapshot.relationships,
      capabilities.snapshot.entryPoints,
    )
    const capabilityRepeatedFlows = analyzer.analyze(
      capabilitiesRepeated.snapshot.elements,
      capabilitiesRepeated.snapshot.relationships,
      capabilitiesRepeated.snapshot.entryPoints,
    )
    expect(JSON.stringify(capabilityRepeatedFlows)).toBe(JSON.stringify(capabilityFlows))
    expect(capabilityFlows).toHaveLength(capabilities.snapshot.entryPoints.length)
  })

  test("boundary surface is exact and identical across repeat and reversed-file runs", async () => {
    const first = await analyzeFixture("boundary-basic", false)
    const repeated = await analyzeFixture("boundary-basic", false)
    const reversed = await analyzeFixture("boundary-basic", true)
    expect(JSON.stringify(repeated.snapshot.boundaries)).toBe(
      JSON.stringify(first.snapshot.boundaries),
    )
    expect(JSON.stringify(reversed.snapshot.boundaries)).toBe(
      JSON.stringify(first.snapshot.boundaries),
    )
    expect(first.snapshot.boundaries.endpoints).toHaveLength(8)
    expect(first.snapshot.boundaries.crossings).toHaveLength(10)
    const filesystem = first.snapshot.boundaries.endpoints.find(
      (endpoint) => endpoint.channel === "filesystem",
    )
    expect(filesystem?.kind).toBe("storage")
    expect(filesystem?.roles).toEqual(["source", "sink"])
    expect(filesystem?.target).toEqual({
      status: "resolved",
      identity: "data/input.json",
      reason: null,
    })
    const unresolvedDatabase = first.snapshot.boundaries.endpoints.find(
      (endpoint) => endpoint.channel === "database" && endpoint.target.status === "unresolved",
    )
    expect(unresolvedDatabase?.roles).toEqual(["source", "sink"])
    expect(unresolvedDatabase?.target.reason).toBe("unknown-source")
    expect(
      first.snapshot.boundaries.crossings.filter(
        (crossing) => crossing.endpointId === unresolvedDatabase?.id,
      ),
    ).toHaveLength(2)
  })

  test("lineage surface is exact and identical across repeat and reversed-file runs", async () => {
    const first = await analyzeFixture("lineage-basic", false)
    const repeated = await analyzeFixture("lineage-basic", false)
    const reversed = await analyzeFixture("lineage-basic", true)
    expect(JSON.stringify(repeated.snapshot.lineage)).toBe(JSON.stringify(first.snapshot.lineage))
    expect(JSON.stringify(reversed.snapshot.lineage)).toBe(JSON.stringify(first.snapshot.lineage))
    expect(first.snapshot.lineage.nodes).toHaveLength(30)
    expect(first.snapshot.lineage.paths).toHaveLength(28)
    expect(first.snapshot.lineage.paths.some((path) => path.status === "complete")).toBe(true)
    expect(first.snapshot.lineage.paths.some((path) => path.status === "unresolved")).toBe(true)
    expect(
      first.snapshot.lineage.paths.some((path) =>
        path.steps.some(
          (step) => step.branch.condition === "input.length > 0" && step.branch.edge === "true",
        ),
      ),
    ).toBe(true)
    expect(
      first.snapshot.lineage.paths.some((path) =>
        path.steps.some(
          (step) =>
            step.state !== null &&
            step.state.operation === "mutate" &&
            step.state.target === "counter",
        ),
      ),
    ).toBe(true)
  })
})
