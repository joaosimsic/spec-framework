import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises"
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

  test("skips symlinked files and directories", async () => {
    const root = await mkdtemp(join(tmpdir(), "analysis-scanner-root-"))
    const outsideRoot = await mkdtemp(join(tmpdir(), "analysis-scanner-outside-"))
    await mkdir(join(root, "source"), { recursive: true })
    await mkdir(join(outsideRoot, "outside-directory"), { recursive: true })
    await writeFile(join(root, "source", "index.ts"), "export const value = 1\n")
    await writeFile(join(outsideRoot, "outside.ts"), "export const secret = 1\n")
    await writeFile(
      join(outsideRoot, "outside-directory", "nested.ts"),
      "export const nested = 1\n",
    )
    await symlink(join(outsideRoot, "outside.ts"), join(root, "source", "linked.ts"))
    await symlink(join(outsideRoot, "outside-directory"), join(root, "linked-directory"), "dir")
    await symlink(join(root, "source", "index.ts"), join(root, "source", "alias.ts"))

    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    const paths = scan?.files.map((file) => file.path) ?? []
    expect(paths).toContain("source/index.ts")
    expect(paths).not.toContain("source/linked.ts")
    expect(paths).not.toContain("source/alias.ts")
    expect(paths).not.toContain("linked-directory/nested.ts")
    const symlinkWarnings = (scan?.warnings ?? [])
      .filter((warning) => warning.code === "SCAN-SYMLINK")
      .map((warning) => warning.path)
    expect(symlinkWarnings).toEqual(["linked-directory", "source/alias.ts", "source/linked.ts"])
  })
})
