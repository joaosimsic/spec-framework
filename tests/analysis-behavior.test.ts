import { describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "behavior-extractor-"))
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ name: "behavior-fixture", private: true }, null, 2)}\n`,
  )
  await writeFile(
    join(root, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "src", "behavior.test.ts"),
    "export function testHelper() {\n  return 1\n}\n",
  )
  await writeFile(
    join(root, "src", "behavior.ts"),
    [
      "export function decide(input: number): string {",
      "  if (input > 0) {",
      '    return "yes"',
      "  }",
      '  return "no"',
      "}",
      "",
      "export function check(token: string): string {",
      '  if (token === "super-secret") {',
      '    throw new Error("bad token")',
      "  }",
      "  return token",
      "}",
      "",
      "export const values = [1, 2].map((value) => value + 1)",
      "",
      "export class Service {",
      '  private label = "service"',
      "",
      "  run(input: number): string {",
      "    if (input === 0) {",
      '      return "zero"',
      "    }",
      "    return this.label",
      "  }",
      "}",
      "",
    ].join("\n"),
  )

  return root
}

describe("behavior extraction", () => {
  test("extracts callables, branches, returns, throws, anchors, and redacted conditions", async () => {
    const root = await createRepository()
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [ir, error] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(error).toBeNull()
    if (ir === null) throw new Error("analysis unavailable")

    const decide = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#decide"))
    const check = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#check"))
    const run = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#Service.run"))
    expect(decide).toBeDefined()
    expect(check).toBeDefined()
    expect(run).toBeDefined()
    expect(decide?.nodes.some((node) => node.kind === "if")).toBe(true)
    expect(decide?.returns.length).toBeGreaterThanOrEqual(2)
    expect(check?.throws).toHaveLength(1)
    expect(check?.throws[0]?.text).toContain("new Error")
    const condition = check?.nodes.find((node) => node.kind === "if")?.text
    expect(condition?.text).toContain("[REDACTED]")
    expect(condition?.text).not.toContain("super-secret")
    expect(condition?.redacted).toBe(true)
    expect(check?.nodes.some((node) => node.kind === "throw")).toBe(true)
    expect(run?.parameters[0]).toMatchObject({ name: "input", type: "number" })
    expect(run?.nodes.every((node) => node.anchor.filePath === "src/behavior.ts")).toBe(true)
    const anonymous = ir.callables.find(
      (callable) => callable.symbolId === null && callable.filePath === "src/behavior.ts",
    )
    expect(anonymous).toBeDefined()
    expect(ir.behaviors.some((behavior) => behavior.symbolId === anonymous?.id)).toBe(true)
    expect(
      ir.callables.find((callable) => callable.filePath === "src/behavior.test.ts")?.scope,
    ).toBe("test")
    expect(ir.behaviors.map((behavior) => behavior.id)).toEqual(
      [...ir.behaviors.map((behavior) => behavior.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )
  })

  test("carries behavior contracts into generated spec v4", async () => {
    const root = await createRepository()
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [ir, error] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(error).toBeNull()
    if (ir === null) throw new Error("analysis unavailable")
    const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
    const architecture = await new ConceptualArchitectureBuilder().build({
      projectName: "behavior-fixture",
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
      name: "behavior-fixture",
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
      analyzerVersion: "1",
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
    const spec = await new GeneratedSpecBuilder().build({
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
      architecture,
      hypotheses: [],
    })
    expect(spec.version).toBe(4)
    expect(spec.behaviors).toHaveLength(ir.behaviors.length)
    const check = spec.behaviors.find((behavior) => behavior.symbol_id.endsWith("#check"))
    expect(check?.nodes.some((node) => node.kind === "if")).toBe(true)
    const condition = check?.nodes.find((node) => node.kind === "if")?.text
    expect(condition?.text).toContain("[REDACTED]")
    expect(condition?.redacted).toBe(true)
  }, 30000)
})
