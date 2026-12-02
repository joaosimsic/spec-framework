import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder, type ConceptualArchitecture } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"

const PROJECT_NAME = "coverage-project"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "architecture-regressions-"))
  await mkdir(join(root, "bin"), { recursive: true })
  await mkdir(join(root, "src"), { recursive: true })
  await mkdir(join(root, "tests"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: PROJECT_NAME,
        private: true,
        bin: { alpha: "./bin/alpha.ts", beta: "./bin/beta.ts" },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
  )
  await writeFile(
    join(root, "bin", "alpha.ts"),
    'import { shared } from "../src/shared"\n\nconsole.log(shared())\n',
  )
  await writeFile(
    join(root, "bin", "beta.ts"),
    'import { special } from "../src/special"\n\nconsole.log(special())\n',
  )
  await writeFile(
    join(root, "src", "shared.ts"),
    [
      "export class Ledger {",
      "  constructor() {}",
      "",
      "  increment(): number {",
      "    return 1",
      "  }",
      "}",
      "",
      "export function shared(): number {",
      "  return new Ledger().increment()",
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "special.ts"),
    'import { shared } from "./shared"\n\nexport function special(): number {\n  return shared()\n}\n',
  )
  await writeFile(
    join(root, "tests", "shared.test.ts"),
    'import { shared } from "../src/shared"\n\nshared()\n',
  )
  await writeFile(join(root, "tests", "alpha.test.ts"), 'import "../bin/alpha"\n')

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
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: PROJECT_NAME,
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })

  return architecture
}

describe("architecture regressions", () => {
  test("omits constructors from symbols and public surfaces", async () => {
    const root = await createRepository()
    const architecture = await analyze(root)
    expect(
      architecture.implementation.symbols.some((symbol) =>
        symbol.qualified_name.endsWith(".constructor"),
      ),
    ).toBe(false)
    const ledger = architecture.architecture.components.find((component) =>
      component.public_surface.includes("Ledger"),
    )
    expect(ledger).toBeDefined()
    expect(ledger?.public_surface).toContain("increment")
    expect(ledger?.public_surface).not.toContain("constructor")
  })

  test("attributes tests to the entry target, not shared dependencies", async () => {
    const root = await createRepository()
    const [scan] = await new RepositoryScanner().scan(root)
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot] = await new TypeScriptAdapter().analyze(root, scan.files)
    if (snapshot === null) throw new Error("analysis unavailable")
    const architecture = await analyze(root)
    const alpha = snapshot.entryPoints.find((entry) => entry.label === "alpha")
    const beta = snapshot.entryPoints.find((entry) => entry.label === "beta")
    expect(alpha).toBeDefined()
    expect(beta).toBeDefined()
    const alphaComponent = architecture.architecture.components.find(
      (component) => component.id === architecture.component_by_entry[alpha?.id ?? ""],
    )
    const betaComponent = architecture.architecture.components.find(
      (component) => component.id === architecture.component_by_entry[beta?.id ?? ""],
    )
    expect(alphaComponent?.tests).toContain("tests/alpha.test.ts")
    expect(betaComponent?.tests).not.toContain("tests/shared.test.ts")
  })
})
