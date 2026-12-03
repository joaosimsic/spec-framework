import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "plan-interfaces-"))
  await mkdir(join(root, "src", "plugin"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "surface-plan",
      private: true,
      exports: { "./plugin": "./src/plugin/index.ts" },
    }),
  )
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
  )
  await writeFile(
    join(root, "src", "plugin", "index.ts"),
    'export { createPlugin } from "./api"\nexport type { PluginConfig } from "./types"\n',
  )
  await writeFile(
    join(root, "src", "plugin", "api.ts"),
    "export function createPlugin(): void {}\n",
  )
  await writeFile(
    join(root, "src", "plugin", "types.ts"),
    "export interface PluginConfig {\n  name: string\n}\n",
  )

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
    projectName: "surface-plan",
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
}

describe("plan interfaces", () => {
  test("resolves barrel exports to names instead of file paths", async () => {
    const architecture = await analyze(await createRepository())
    const item = architecture.architecture.interfaces.find(
      (entry) => entry.label_anchor === "surface-plan/plugin",
    )
    expect(item).toBeDefined()
    expect(item?.public_surface).toContain("createPlugin")
    expect(item?.public_surface).toContain("PluginConfig")
    expect(item?.public_surface.some((name) => name.includes("src/"))).toBe(false)
    expect(item?.public_surface.some((name) => name.endsWith(".ts"))).toBe(false)
    expect(item?.public_surface).not.toContain("internal")
  })
})
