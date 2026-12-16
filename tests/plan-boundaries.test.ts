import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "plan-boundaries-"))
  await mkdir(join(root, "bin"), { recursive: true })
  await mkdir(join(root, "src", "ai"), { recursive: true })
  await mkdir(join(root, "tests"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "boundary-plan", private: true, bin: { boundary: "./bin/main.ts" } }),
  )
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
  )
  await writeFile(
    join(root, "bin", "main.ts"),
    'import { save } from "../src/io"\nimport { OpenAiCompatibleProvider } from "../src/ai/provider"\n\nsave("artifact.json", process.env.ENDPOINT ?? "")\nnew OpenAiCompatibleProvider({ endpoint: "configured" })\n',
  )
  await writeFile(
    join(root, "src", "io.ts"),
    [
      "declare const database: { exec(sql: string): void }",
      "declare const stat: (path: string) => Promise<unknown>",
      "",
      "export async function save(path: string, endpoint: string): Promise<void> {",
      '  await Bun.write(path, "value")',
      "  await stat(path)",
      "  await fetch(endpoint)",
      '  database.exec("select 1")',
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "ai", "provider.ts"),
    [
      "interface Config { endpoint: string }",
      "",
      "export class OpenAiCompatibleProvider {",
      "  constructor(private readonly config: Config) {}",
      "",
      "  async complete(): Promise<unknown> {",
      "    return fetch(this.config.endpoint)",
      "  }",
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(join(root, "tests", "ignored.test.ts"), 'fetch("https://example.com")\n')

  return root
}

async function analyze(root: string) {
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
    projectName: "boundary-plan",
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
}

describe("plan boundaries", () => {
  test("uses stable store identity and ignores test-only hosts", async () => {
    const architecture = await analyze(await createRepository())
    const labels = architecture.architecture.data_stores.map((store) => store.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels.some((label) => label.includes("stat"))).toBe(false)
    expect(labels.some((label) => label.includes("exec"))).toBe(false)
    expect(labels.some((label) => label.includes("this.database"))).toBe(false)
    expect(
      architecture.architecture.external_systems.some((system) => {
        return system.label_anchor.includes("example")
      }),
    ).toBe(false)
    expect(
      architecture.architecture.external_systems.some((system) => {
        return system.label === "AI provider"
      }),
    ).toBe(true)
  })

  test("names unresolved data boundaries explicitly and masks raw SQL targets", async () => {
    const architecture = await analyze(await createRepository())
    const stores = architecture.architecture.data_stores
    const labels = stores.map((store) => store.label)
    const unresolved = stores.filter((store) => store.unknowns.length > 0)
    expect(unresolved.length).toBeGreaterThan(0)
    for (const store of unresolved) {
      expect(store.label.startsWith("Unresolved ")).toBe(true)
      expect(store.summary).toContain("Unresolved")
      expect(store.summary).not.toContain("select 1")
    }
    for (const store of stores.filter((item) => item.unknowns.length === 0)) {
      expect(store.label.startsWith("Unresolved ")).toBe(false)
    }
    expect(labels).not.toContain("Storage")
    expect(labels).not.toContain("unresolved")
  })
})
