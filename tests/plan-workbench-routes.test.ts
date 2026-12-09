import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "plan-workbench-routes-"))
  await mkdir(join(root, "src", "workbench", "api"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ name: "workbench-plan", private: true }),
  )
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { target: "ESNext", module: "ESNext", strict: true } }),
  )
  await writeFile(
    join(root, "src", "workbench", "api", "v1-router.ts"),
    [
      "export class AnalysisApiRouter {",
      "  async handle(method: string, path: string[]): Promise<void> {",
      '    if (path[0] === "projects") return this.projects()',
      "  }",
      "",
      "  private async projects(): Promise<void> {}",
      "}",
      "",
    ].join("\n"),
  )
  await writeFile(
    join(root, "src", "workbench", "api", "design-router.ts"),
    [
      "export class DesignApiRouter {",
      "  async handle(method: string, path: string[]): Promise<void> {",
      '    if (path[1] === "target" && method === "GET") return this.target()',
      '    if (path[1] === "proposals" && method === "POST" && path.length === 4 && (path[3] === "accept" || path[3] === "reject")) return this.target()',
      "  }",
      "",
      "  private async target(): Promise<void> {}",
      "}",
      "",
    ].join("\n"),
  )

  return root
}

describe("plan workbench routes", () => {
  test("extracts manual segment dispatch routes", async () => {
    const root = await createRepository()
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) throw new Error("analysis unavailable")
    const labels = snapshot.entryPoints
      .filter((entry) => entry.kind === "http_route")
      .map((entry) => entry.label)
    expect(labels).toContain("ANY /api/v1/projects")
    expect(labels).toContain("GET /api/v1/design/target")
    expect(labels).toContain("POST /api/v1/design/proposals/:id/accept")
    expect(labels).toContain("POST /api/v1/design/proposals/:id/reject")
  })
})
