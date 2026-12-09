import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SourceBrowser } from "../src/refinement"

async function workspace(lines: number): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "source-browser-"))
  await mkdir(join(root, "spec", "generated"), { recursive: true })
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "spec", "generated", "spec.gen.json"),
    JSON.stringify({
      implementation: {
        files: [{ id: "FILE-long", path: "src/long.ts", language: "typescript" }],
      },
    }),
  )
  await writeFile(
    join(root, "src", "long.ts"),
    Array.from({ length: lines }, (_, index) => `const value${index + 1} = ${index + 1}`).join(
      "\n",
    ) + "\n",
  )
  return root
}

describe("source browser paging", () => {
  test("reports truncation and the next page for long ranges", async () => {
    const root = await workspace(620)
    const [source, error] = await SourceBrowser.create(root)
    expect(error).toBeNull()
    if (source === null) throw new Error("source unavailable")

    const [first, firstError] = await source.read("src/long.ts", 1, 620)
    expect(firstError).toBeNull()
    expect(first?.start_line).toBe(1)
    expect(first?.end_line).toBe(400)
    expect(first?.line_count).toBe(620)
    expect(first?.truncated).toBe(true)
    expect(first?.next_start_line).toBe(401)

    const [second, secondError] = await source.read(
      "src/long.ts",
      first?.next_start_line ?? 401,
      620,
    )
    expect(secondError).toBeNull()
    expect(second?.start_line).toBe(401)
    expect(second?.end_line).toBe(620)
    expect(second?.truncated).toBe(false)
    expect(second?.next_start_line).toBeNull()
  })

  test("returns a complete short range", async () => {
    const root = await workspace(40)
    const [source] = await SourceBrowser.create(root)
    if (source === null) throw new Error("source unavailable")

    const [view, error] = await source.read("src/long.ts", 10, 20)
    expect(error).toBeNull()
    expect(view?.start_line).toBe(10)
    expect(view?.end_line).toBe(20)
    expect(view?.truncated).toBe(false)
    expect(view?.text.split("\n")).toHaveLength(11)
  })
})
