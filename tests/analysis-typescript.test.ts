import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RepositoryScanner } from "../src/analysis/scanner"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { IrIdentity } from "../src/analysis/ir"

const root = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

async function analyze() {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)

  return { scan, snapshot, snapshotError }
}

describe("TypeScript analysis", () => {
  test("scans source files and applies ignore rules", async () => {
    const { scan } = await analyze()
    const paths = scan.files.map((file) => file.path)
    expect(paths).toContain("src/math.ts")
    expect(paths).toContain("bin/cli.ts")
    expect(paths).not.toContain("generated.txt")
    expect(paths).not.toContain(".env")
  })

  test("extracts symbols, calls, data access, and entry points", async () => {
    const { snapshot, snapshotError } = await analyze()
    expect(snapshotError).toBeNull()
    if (snapshot === null) return

    const ids = new Set(snapshot.elements.map((element) => element.id))
    expect(ids.has(IrIdentity.file("src/math.ts"))).toBe(true)
    expect(ids.has(IrIdentity.symbol("src/math.ts", "add"))).toBe(true)
    expect(ids.has(IrIdentity.symbol("src/math.ts", "Counter.increment"))).toBe(true)

    const run = snapshot.elements.find((element) => element.name === "run")
    expect(run?.calls.some((call) => call.state === "resolved")).toBe(true)
    expect(
      snapshot.relationships.some(
        (relationship) =>
          relationship.type === "calls" &&
          relationship.sourceId === run?.id &&
          relationship.resolution === "resolved",
      ),
    ).toBe(true)

    const save = snapshot.elements.find((element) => element.name === "save")
    expect(save?.dataAccess.map((access) => access.channel)).toContain("filesystem")
    expect(save?.dataAccess.map((access) => access.channel)).toContain("network")

    const kinds = snapshot.entryPoints.map((entry) => entry.kind)
    expect(kinds).toContain("application_main")
    expect(kinds).toContain("http_route")
    expect(kinds).toContain("library_api")
    expect(kinds).not.toContain("cli")
    const binEntries = snapshot.entryPoints.filter(
      (entry) => entry.nodeId === IrIdentity.file("bin/cli.ts"),
    )
    expect(binEntries).toHaveLength(1)
    expect(binEntries[0]?.kind).toBe("application_main")
  })

  test("anchors CLI commands and package surfaces without treating every export as public", async () => {
    const target = await mkdtemp(join(tmpdir(), "analysis-cli-"))
    await mkdir(join(target, "bin"), { recursive: true })
    await mkdir(join(target, "src"), { recursive: true })
    await writeFile(
      join(target, "package.json"),
      JSON.stringify({
        name: "cli-example",
        bin: { example: "./bin/cli.ts" },
        exports: { "./lib": "./src/lib.ts" },
      }),
    )
    await writeFile(
      join(target, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
    )
    await writeFile(
      join(target, "bin", "cli.ts"),
      '#!/usr/bin/env bun\nimport { main } from "../src/main"\n\nmain(Bun.argv)\n',
    )
    await writeFile(
      join(target, "src", "main.ts"),
      [
        "function run(): void {}",
        "function inspect(): void {}",
        "export function main(args: string[]): void {",
        "  const command = args[2]",
        "  switch (command) {",
        '    case "run":',
        "      run()",
        "      break",
        '    case "inspect":',
        "      inspect()",
        "      break",
        "  }",
        "}",
        "",
      ].join("\n"),
    )
    await writeFile(
      join(target, "src", "lib.ts"),
      [
        "export interface PublicConfig {",
        "  name: string",
        "}",
        "",
        "export type PublicId = string",
        "",
        "export function publicApi(): void {}",
        "",
      ].join("\n"),
    )
    await writeFile(
      join(target, "src", "internal.ts"),
      "export function internalThing(): void {}\n",
    )
    const [scan, scanError] = await new RepositoryScanner().scan(target)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(target, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) return
    const commands = snapshot.entryPoints
      .filter((entry) => entry.kind === "cli")
      .map((entry) => entry.label)
      .sort()
    expect(commands).toEqual(["inspect", "run"])
    const surfaces = snapshot.entryPoints.filter((entry) => entry.kind === "library_api")
    expect(surfaces.some((entry) => entry.label === "publicApi")).toBe(true)
    expect(surfaces.some((entry) => entry.label === "internalThing")).toBe(false)
    expect(surfaces.some((entry) => entry.label === "PublicConfig")).toBe(false)
    expect(surfaces.some((entry) => entry.label === "PublicId")).toBe(false)
  })

  test("adds a web UI entry for React main modules", async () => {
    const target = await mkdtemp(join(tmpdir(), "analysis-web-entry-"))
    await mkdir(join(target, "src", "web"), { recursive: true })
    await writeFile(
      join(target, "package.json"),
      JSON.stringify({ name: "web-entry", private: true }),
    )
    await writeFile(
      join(target, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { target: "ESNext", module: "ESNext", jsx: "react-jsx", strict: true },
      }),
    )
    await writeFile(
      join(target, "src", "web", "main.tsx"),
      'import { createRoot } from "react-dom/client"\n\ncreateRoot(document.body)\n',
    )
    const [scan, scanError] = await new RepositoryScanner().scan(target)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(target, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) return
    const web = snapshot.entryPoints.find((entry) => entry.label === "Web UI")
    expect(web?.kind).toBe("application_main")
    expect(web?.metadata["name"]).toBe("Web UI")
  })

  test("does not flag dynamic member calls as unresolved", async () => {
    const target = await mkdtemp(join(tmpdir(), "analysis-member-call-"))
    await mkdir(join(target, "src"), { recursive: true })
    await writeFile(
      join(target, "package.json"),
      JSON.stringify({ name: "member-call", private: true }),
    )
    await writeFile(
      join(target, "tsconfig.json"),
      JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
    )
    await writeFile(
      join(target, "src", "register.ts"),
      [
        "interface Server {",
        "  get(path: string, handler: () => void): void",
        "}",
        "",
        "export function register(server: Server): void {",
        '  server.get("/health", () => {})',
        "}",
        "",
      ].join("\n"),
    )
    const [scan, scanError] = await new RepositoryScanner().scan(target)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(target, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) return
    const unresolved = snapshot.findings.filter(
      (finding) => finding.rule_id === "IR-UNRESOLVED-CALL",
    )
    expect(unresolved.some((finding) => finding.title.includes("server.get"))).toBe(false)
    const register = snapshot.elements.find((element) => element.name === "register")
    expect(
      register?.calls.some((call) => call.name === "server.get" && call.state !== "unresolved"),
    ).toBe(true)
  })

  test("marks exported variables and resolves shorthand references", async () => {
    const target = await mkdtemp(join(tmpdir(), "analysis-variables-"))
    await mkdir(join(target, "src"), { recursive: true })
    await writeFile(
      join(target, "src", "schema.ts"),
      [
        "export const VERSION = 1",
        "const local = { type: 'object' }",
        "export const schema = { local }",
        "",
      ].join("\n"),
    )
    const [scan, scanError] = await new RepositoryScanner().scan(target)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(target, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) return
    const version = snapshot.elements.find((element) => element.name === "VERSION")
    const local = snapshot.elements.find((element) => element.name === "local")
    expect(version?.exported).toBe(true)
    expect(local).toBeDefined()
    expect(
      snapshot.relationships.some(
        (relationship) =>
          relationship.targetId === local?.id &&
          (relationship.type === "references" || relationship.type === "calls"),
      ),
    ).toBe(true)
  })

  test("produces deterministic output", async () => {
    const first = await analyze()
    const second = await analyze()
    expect(JSON.stringify(first.snapshot)).toBe(JSON.stringify(second.snapshot))
  })
})
