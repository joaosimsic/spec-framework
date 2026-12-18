import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { RepositoryScanner } from "../src/analysis/scanner"

describe("repository scanner", () => {
  test("ignores only the root generated spec directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "analysis-scanner-"))
    await mkdir(join(root, "src", "spec"), { recursive: true })
    await mkdir(join(root, "spec", "generated"), { recursive: true })
    await mkdir(join(root, "schemas"), { recursive: true })
    await writeFile(join(root, ".gitignore"), "/spec/\n")
    await writeFile(join(root, "src", "spec", "index.ts"), "export const value = 1\n")
    await writeFile(join(root, "spec", "generated", "output.ts"), "export const output = 1\n")
    await writeFile(join(root, "schemas", "order.schema.json"), "{}\n")
    await writeFile(join(root, "schemas", "settings.json"), "{}\n")

    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    const paths = scan?.files.map((file) => file.path) ?? []
    expect(paths).toContain("src/spec/index.ts")
    expect(paths).not.toContain("spec/generated/output.ts")
    expect(scan?.files.find((file) => file.path === "schemas/order.schema.json")?.language).toBe(
      "json",
    )
    expect(paths).not.toContain("schemas/settings.json")
  })
})
