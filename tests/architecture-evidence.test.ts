import { beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import type { ConceptualArchitecture } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { SystemProjectionBuilder } from "../src/implementation"

const PROJECT_NAME = "evidence-project"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "architecture-evidence-"))
  await mkdir(join(root, "bin"), { recursive: true })
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: PROJECT_NAME,
        private: true,
        bin: { tool: "./bin/main.ts" },
        exports: { ".": "./src/service.ts", "./io": "./src/io.ts" },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "bin", "main.ts"),
    'import { run } from "../src/service"\n\nconsole.log(run())\n',
  )
  await writeFile(
    join(root, "src", "service.ts"),
    'import { total } from "./ledger"\n\nexport function run(): number {\n  return total([1, 2, 3])\n}\n',
  )
  await writeFile(
    join(root, "src", "ledger.ts"),
    [
      "export function total(values: number[]): number {",
      "  return values.reduce((sum, value) => sum + value, 0)",
      "}",
      "",
      ...Array.from(
        { length: 30 },
        (_, index) => `export function zledgerValue${index}(): number {\n  return ${index}\n}`,
      ),
      "",
      "export class Ledger {",
      "  private count = 0",
      "",
      "  increment(): number {",
      "    this.count += 1",
      "    return this.count",
      "  }",
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "io.ts"),
    [
      "export async function save(): Promise<void> {",
      '  await Bun.write("artifact.json", "value")',
      '  await fetch("https://ingest.invalid/events")',
      '  await fetch("/relative")',
      "}",
      "",
    ].join("\n"),
  )

  return root
}

async function analyze(root: string): Promise<ConceptualArchitecture> {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")
  const flows = new FlowAnalyzer().analyze(
    snapshot.elements,
    snapshot.relationships,
    snapshot.entryPoints,
  )

  return new ConceptualArchitectureBuilder().build({
    projectName: PROJECT_NAME,
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
}

describe("behavior-derived architecture evidence", () => {
  let root = ""
  let architecture: ConceptualArchitecture

  beforeAll(async () => {
    root = await createRepository()
    architecture = await analyze(root)
  })

  test("completes symbol ownership from owned files and exposes declarations", () => {
    const componentIds = new Set(
      architecture.architecture.components.map((component) => component.id),
    )
    const symbolIds = new Set(architecture.implementation.symbols.map((symbol) => symbol.id))
    const componentMappings = architecture.mappings.filter(
      (mapping) =>
        componentIds.has(mapping.conceptual_id) && mapping.implementation_id.startsWith("SYM-"),
    )
    const componentBySymbol = new Map<string, Set<string>>()
    for (const mapping of componentMappings) {
      const values = componentBySymbol.get(mapping.implementation_id) ?? new Set<string>()
      values.add(mapping.conceptual_id)
      componentBySymbol.set(mapping.implementation_id, values)
    }
    for (const symbolId of symbolIds) {
      expect(componentBySymbol.get(symbolId)?.size).toBe(1)
    }
    expect(new Set(componentBySymbol.keys())).toEqual(symbolIds)
    let mapped = 0
    for (const values of componentBySymbol.values()) mapped += values.size
    expect(mapped).toBe(architecture.implementation.symbols.length)

    const ledger = architecture.architecture.components.find((component) =>
      component.public_surface.includes("Ledger"),
    )
    expect(ledger).toBeDefined()
    expect(ledger?.public_surface).toContain("increment")
    expect(ledger?.public_surface).toContain("total")
    expect(ledger?.summary).toContain("runtime API names")
    expect(ledger?.summary).not.toContain("Owns exported symbols")
  })

  test("retains public surface entries beyond the old directory cap", () => {
    const ledger = architecture.architecture.components.find((component) =>
      component.public_surface.includes("Ledger"),
    )
    expect(ledger).toBeDefined()
    expect(ledger?.public_surface.length).toBeGreaterThan(24)
    expect(ledger?.public_surface).toContain("zledgerValue29")
  })

  test("summarizes data targets and derives external systems from absolute hosts", () => {
    const filesystem = architecture.architecture.data_stores.find((store) =>
      store.data_access.some((access) => access.channel === "filesystem"),
    )
    expect(filesystem).toBeDefined()
    expect(filesystem?.summary).toContain("artifact.json")
    expect(filesystem?.summary).toContain("write")

    const network = architecture.architecture.data_stores.find((store) =>
      store.data_access.some((access) => access.channel === "network"),
    )
    expect(network).toBeDefined()
    expect(network?.summary).toContain("https://ingest.invalid/events")
    expect(network?.summary).toContain("/relative")

    const external = architecture.architecture.external_systems.find(
      (system) => system.label_anchor === "ingest.invalid",
    )
    expect(external).toBeDefined()
    expect(external?.summary).toContain("Contacted by")
    expect(architecture.architecture.coverage.external_systems).toContain(external?.id ?? "")
    expect(
      architecture.architecture.relationships.some(
        (relationship) =>
          relationship.type === "uses_external" && relationship.target_id === external?.id,
      ),
    ).toBe(true)
    expect(
      architecture.architecture.external_systems.every(
        (system) => system.label_anchor !== "" && !system.label_anchor.startsWith("/"),
      ),
    ).toBe(true)
  })

  test("carries exact source evidence on boundary relationships", () => {
    const boundary = architecture.architecture.relationships.filter(
      (relationship) =>
        relationship.type === "reads" ||
        relationship.type === "writes" ||
        relationship.type === "uses_external",
    )
    expect(boundary.length).toBeGreaterThan(0)
    expect(boundary.every((relationship) => relationship.evidence.length > 0)).toBe(true)
    expect(
      boundary.every((relationship) =>
        relationship.evidence.every((item) => item.file !== "" && item.line > 0),
      ),
    ).toBe(true)
  })

  test("reconciles system projection symbol and component counts", () => {
    const projection = new SystemProjectionBuilder().build({
      project: {
        id: "project:evidence",
        name: PROJECT_NAME,
        repositoryPath: root,
        analysisOptions: { staticAnalysis: true, semanticAnalysis: true, flowAnalysis: true },
        createdAt: "",
      },
      snapshot: {
        id: "SNAP-evidence",
        projectId: "project:evidence",
        runId: "",
        commit: "",
        dirty: false,
        analyzer: "",
        analyzerVersion: "",
        schemaVersion: 1,
        ruleVersion: "",
        promptVersion: "",
        modelVersion: "",
        fingerprint: "",
        nodeCount: 0,
        edgeCount: 0,
        flowCount: 0,
        findingCount: 0,
        mapping: null,
        coverage: architecture.architecture.coverage,
        createdAt: "",
      },
      architecture: [
        architecture.architecture.system,
        ...architecture.architecture.subsystems,
        ...architecture.architecture.components,
        ...architecture.architecture.interfaces,
        ...architecture.architecture.data_stores,
        ...architecture.architecture.external_systems,
      ],
      relationships: architecture.architecture.relationships,
      implementation: architecture.implementation,
      mappings: architecture.mappings,
      hypotheses: [],
      coverage: architecture.architecture.coverage,
    })

    expect(projection.summary.components).toBe(architecture.architecture.components.length)
    expect(projection.edges.every((edge) => Array.isArray(edge.evidence))).toBe(true)
    expect(projection.summary.mapped).toBe(architecture.architecture.coverage.mapped.length)
    expect(projection.summary.symbols).toBe(architecture.implementation.symbols.length)
    expect(projection.summary.mappedSymbols + projection.summary.unmappedSymbols).toBe(
      projection.summary.symbols,
    )
  })
})
