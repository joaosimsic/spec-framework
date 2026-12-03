import { beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { DiagnosticsEngine } from "../src/diagnostics/engine"
import { FlowAnalyzer } from "../src/flows/analyzer"
import type { IrElement } from "../src/analysis/ir"

const basicFixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")
const capabilityFixture = join(import.meta.dir, "fixtures", "repositories", "capabilities")
const description = "Revision sample derives architecture from repository evidence."

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "architecture-revision-"))
  await mkdir(join(root, "bin"), { recursive: true })
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: "revision-sample",
        description,
        private: true,
        bin: { revision: "./bin/main.ts" },
        exports: { ".": "./src/service.ts" },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "bin", "main.ts"),
    [
      'import { join } from "node:path"',
      'import { run } from "../src/service"',
      "",
      'console.log(join("revision", "sample"), run())',
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "service.ts"),
    [
      'import { total } from "./ledger"',
      "",
      "declare const events: { publish(value: string): void }",
      "declare const database: { query(sql: string): void }",
      "",
      "export class RevisionService {",
      "  run(values: number[]): number {",
      "    return total(values)",
      "  }",
      "}",
      "",
      "export function run(): number {",
      "  return new RevisionService().run([1, 2, 3])",
      "}",
      "",
      "export async function save(): Promise<void> {",
      '  await Bun.write("revision.json", "value")',
      '  await fetch("https://revision.invalid/events")',
      "  const token = process.env.REVISION_TOKEN",
      '  Bun.spawn(["echo", token ?? ""])',
      '  events.publish("saved")',
      '  database.query("DELETE FROM revision")',
      '  console.error("saved")',
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "ledger.ts"),
    [
      "export function total(values: number[]): number {",
      "  return values.reduce((sum, value) => sum + value, 0)",
      "}",
      "",
    ].join("\n"),
  )

  return root
}

async function analyze(root: string, projectName: string) {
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
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName,
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })

  return { architecture, snapshot, flows }
}

function unused(filePath: string, name: string): IrElement {
  return {
    id: `SYM-${filePath}#${name}`,
    type: "function",
    language: "typescript",
    name,
    qualifiedName: name,
    filePath,
    startLine: 1,
    endLine: 2,
    parentId: `FILE-${filePath}`,
    signature: name,
    visibility: "internal",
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

describe("architecture revision packet", () => {
  let rich: Awaited<ReturnType<typeof analyze>>
  let basic: Awaited<ReturnType<typeof analyze>>
  let capability: Awaited<ReturnType<typeof analyze>>

  beforeAll(async () => {
    const root = await createRepository()
    rich = await analyze(root, "revision-sample")
    basic = await analyze(basicFixture, "typescript-basic")
    capability = await analyze(capabilityFixture, "capabilities")
  }, 60000)

  test("states an authored purpose, consumer surfaces, subsystems, and confidence", () => {
    const summary = rich.architecture.architecture.system.summary
    expect(summary).toContain(description)
    expect(summary).toContain("Subsystems")
    expect(summary).toContain("Application entry points")
    expect(summary).toContain("Published interfaces")
    expect(summary).toContain("Components")
    expect(summary).toContain("published package")
    expect(summary).toContain("Confidence")
    expect(summary).toContain("observed")
    expect(summary).toContain("inferred")
    expect(summary).toContain("ambiguous")
  })

  test("derives a purpose and records absent audience when no description exists", () => {
    const summary = basic.architecture.architecture.system.summary
    expect(summary).toContain("derived from observed behavior")
    expect(summary).toContain("authored audience and success criteria are absent")
  })

  test("marks capability groups inferred and describes ownership instead of entries", () => {
    const components = capability.architecture.architecture.components
    for (const label of ["Reporting", "Storage"]) {
      const component = components.find((item) => item.label === label)
      expect(component).toBeDefined()
      expect(component?.confidence).toBe("inferred")
      expect(component?.summary).toContain("Owns")
      expect(component?.summary).not.toContain("Handles ")
    }
  })

  test("adds relative source evidence to component and interface summaries", () => {
    const architecture = rich.architecture.architecture
    for (const component of architecture.components) {
      expect(component.summary).toMatch(/[A-Za-z0-9._/-]+\.ts:\d+/)
      expect(component.summary).not.toContain("/home/")
    }
    expect(architecture.interfaces.length).toBeGreaterThan(0)
    for (const item of architecture.interfaces) {
      expect(item.summary).toMatch(/[A-Za-z0-9._/-]+\.ts:\d+/)
      expect(item.summary).not.toContain("/home/")
    }
  })

  test("describes published interfaces with observed operations", () => {
    const api = basic.architecture.architecture.interfaces.find(
      (item) => item.label_anchor === "typescript-basic",
    )
    expect(api).toBeDefined()
    expect(api?.summary).toContain("package surface")
    expect(api?.public_surface.length).toBeGreaterThan(0)
    expect(api?.summary).toContain(api?.public_surface[0] ?? "")
  })

  test("classifies data channels and covers every flow channel with a boundary", () => {
    const architecture = rich.architecture.architecture
    const categories = new Map([
      ["standard_stream", "standard stream"],
      ["filesystem", "storage"],
      ["network", "network transport"],
      ["environment", "configuration input"],
      ["external", "process spawn"],
      ["queue", "event queue"],
      ["database", "storage"],
    ])
    for (const [channel, category] of categories) {
      const store = architecture.data_stores.find((item) => item.label_anchor === channel)
      expect(store).toBeDefined()
      expect(store?.summary.toLowerCase()).toContain(category)
    }
    for (const flow of rich.flows) {
      for (const access of [...flow.sources, ...flow.sinks]) {
        expect(
          architecture.data_stores.some((store) => store.label_anchor === access.channel),
        ).toBe(true)
      }
    }
  })

  test("classifies external dependencies and preserves implementation relation types", () => {
    const architecture = rich.architecture.architecture
    const node = architecture.external_systems.find((item) => item.label_anchor === "node:path")
    expect(node).toBeDefined()
    expect(node?.summary).toContain("runtime built-in")
    expect(node?.summary).toContain("dependency")
    expect(architecture.relationships.some((item) => item.type === "imports")).toBe(true)
    expect(architecture.relationships.some((item) => item.type === "depends_on")).toBe(false)
  })

  test("records a direct-call chain and retains branch evidence", () => {
    const calls = new Set(
      capability.snapshot.relationships
        .filter((relationship) => relationship.type === "calls")
        .map((relationship) => `${relationship.sourceId}\u0000${relationship.targetId}`),
    )
    expect(capability.flows.length).toBeGreaterThan(0)
    for (const flow of capability.flows) {
      expect(flow.steps.length).toBeLessThanOrEqual(9)
      for (let index = 1; index < flow.steps.length; index++) {
        const previous = flow.steps[index - 1]
        const current = flow.steps[index]
        expect(calls.has(`${previous?.nodeId}\u0000${current?.nodeId}`)).toBe(true)
      }
    }
    const archive = capability.flows.find((flow) => flow.entryPointId.includes("archive"))
    expect(archive?.limitsReached).toContain("branch")
  })

  test("aggregates repeated findings by rule and keeps occurrence totals", () => {
    const elements = ["a", "b", "c"].map((name) => unused(`src/${name}.ts`, name))
    const findings = new DiagnosticsEngine().run({
      elements,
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
    const unusedFindings = findings.filter((finding) => finding.ruleId === "ARC-007")
    expect(unusedFindings).toHaveLength(1)
    expect(unusedFindings[0]?.affectedElements.length).toBe(3)
    expect(unusedFindings[0]?.explanation).toContain("3")
    expect(unusedFindings[0]?.explanation.toLowerCase()).toContain("occurrence")
  })
})
