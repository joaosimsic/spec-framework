import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "plan-cli-"))
  await mkdir(join(root, "bin"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "cli-plan", private: true, bin: { "cli-plan": "./bin/cli.ts" } }),
  )
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
  )
  await writeFile(
    join(root, "bin", "cli.ts"),
    [
      "function executeRun(): void {}",
      "function executeInspect(): void {}",
      "",
      "const command = process.argv[2]",
      "switch (command) {",
      '  case "run":',
      "    executeRun()",
      "    break",
      '  case "inspect":',
      "    executeInspect()",
      "    break",
      "}",
      "",
    ].join("\n"),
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

  const architecture = new ConceptualArchitectureBuilder().build({
    projectName: "cli-plan",
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })

  return { architecture: await architecture, snapshot, flows }
}

describe("plan CLI", () => {
  test("keeps commands as entries under one package CLI component", async () => {
    const analyzed = await analyze(await createRepository())
    const cli = analyzed.architecture.architecture.components.find(
      (component) => component.label_role === "CLI",
    )
    expect(cli).toBeDefined()
    expect(cli?.entry_points).toHaveLength(2)
    const labels = analyzed.architecture.architecture.components.map((component) => component.label)
    expect(labels.some((label) => label === "Run")).toBe(false)
    expect(labels.some((label) => label === "Inspect")).toBe(false)
    expect(analyzed.flows).toHaveLength(analyzed.snapshot.entryPoints.length)
    for (const flow of analyzed.flows) {
      expect(flow.entryPointId).toContain("ENTRY-cli-")
    }
  })
})
