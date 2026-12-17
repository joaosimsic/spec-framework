import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "plan-ownership-"))
  await mkdir(join(root, "bin"), { recursive: true })
  await mkdir(join(root, "src", "backend"), { recursive: true })
  await mkdir(join(root, "src", "core"), { recursive: true })
  await mkdir(join(root, "src", "web"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "ownership-plan",
      private: true,
      bin: { "ownership-plan": "./bin/cli.ts" },
    }),
  )
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", jsx: "react-jsx" } }),
  )
  await writeFile(
    join(root, "bin", "cli.ts"),
    [
      "#!/usr/bin/env bun",
      'import { run } from "../src/backend/service"',
      "",
      "function executeRun(): void {",
      "  run()",
      "}",
      "",
      "const command = process.argv[2]",
      "switch (command) {",
      '  case "run":',
      "    executeRun()",
      "    break",
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "web", "main.tsx"),
    'import { createRoot } from "react-dom/client"\nimport { App } from "./App"\n\ncreateRoot(document.body).render(<App />)\n',
  )
  await writeFile(
    join(root, "src", "web", "App.tsx"),
    'import { shared } from "../core/helper"\n\nexport function App() {\n  return shared()\n}\n',
  )
  await writeFile(
    join(root, "src", "web", "MapSurface.tsx"),
    "export function MapSurface() {\n  return null\n}\n",
  )
  await writeFile(
    join(root, "src", "backend", "service.ts"),
    'import { shared } from "../core/helper"\n\nexport function run(): string {\n  return shared()\n}\n',
  )
  await writeFile(
    join(root, "src", "core", "helper.ts"),
    'export function shared(): string {\n  return "shared"\n}\n',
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
    projectName: "ownership-plan",
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
}

describe("plan ownership", () => {
  test("keeps shared helpers out of entry ownership and preserves UI ownership", async () => {
    const root = await createRepository()
    const architecture = await analyze(root)
    const components = architecture.architecture.components
    const componentById = new Map(components.map((component) => [component.id, component]))
    const shared = components.find((component) => component.label === "Unclassified behavior")
    const web = components.find((component) => component.label === "Web UI app")
    expect(shared).toBeDefined()
    expect(web).toBeDefined()
    expect(web?.public_surface).toContain("App")
    expect(web?.public_surface).toContain("MapSurface")
    expect(shared?.public_surface).toContain("shared")
    expect(shared?.public_surface).not.toContain("App")

    const componentMappings = architecture.mappings.filter((mapping) => {
      return (
        mapping.implementation_id.startsWith("SYM-") && componentById.has(mapping.conceptual_id)
      )
    })
    const componentBySymbol = new Map<string, Set<string>>()
    for (const mapping of componentMappings) {
      const values = componentBySymbol.get(mapping.implementation_id) ?? new Set<string>()
      values.add(mapping.conceptual_id)
      componentBySymbol.set(mapping.implementation_id, values)
    }
    for (const values of componentBySymbol.values()) expect(values.size).toBe(1)

    const webId = web?.id ?? ""
    const backend = components.find(
      (component) =>
        component.label !== "Web UI app" && component.id !== shared?.id && component.id !== webId,
    )
    const backendId = backend?.id ?? ""
    expect(
      architecture.architecture.relationships.some((relationship) => {
        return (
          relationship.source_id === backendId &&
          relationship.target_id === webId &&
          relationship.type !== "imports"
        )
      }),
    ).toBe(false)
  })
})
