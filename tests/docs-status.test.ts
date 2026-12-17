import { describe, expect, test } from "bun:test"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

const STALE_STATUS_PHRASES = [
  "human console launch remains target direction",
  "Directional source-system-sink lineage paths are target direction",
  "target direction: captured runtime session",
  "target direction: hash-bind captured runtime sessions",
  "capture is target direction from decision",
  "Workbench Run capture (target)",
  "Run (target)",
  "architecture.gen.c4",
  "requirements.gen.sdoc",
  "spec.pdf",
]

describe("documentation status", () => {
  test("index lists every decision record and every markdown link resolves", async () => {
    const decisions = await collectMarkdownFiles("docs/design-decisions")
    const indexText = await Bun.file("docs/index.md").text()
    const unlisted = decisions.filter(
      (decision) => !indexText.includes(decision.slice(decision.lastIndexOf("/") + 1)),
    )
    expect(unlisted).toEqual([])

    const documents = await collectMarkdownFiles("docs")
    documents.push("README.md")
    const brokenLinks: string[] = []
    for (const documentPath of documents) {
      const text = await Bun.file(documentPath).text()
      const directory = documentPath.includes("/")
        ? documentPath.slice(0, documentPath.lastIndexOf("/"))
        : "."
      for (const match of text.matchAll(/\]\(([^)]+)\)/g)) {
        const link = match[1].split("#")[0].trim()
        if (link === "" || link.startsWith("http://") || link.startsWith("https://")) continue
        const target = join(directory, link)
        if (!(await Bun.file(target).exists())) brokenLinks.push(`${documentPath}: ${link}`)
      }
    }
    expect(brokenLinks).toEqual([])
  })

  test("implemented slices are not labelled target direction", async () => {
    const documents = await collectMarkdownFiles("docs")
    documents.push("README.md")
    const stale: string[] = []
    for (const documentPath of documents) {
      const text = await Bun.file(documentPath).text()
      for (const phrase of STALE_STATUS_PHRASES) {
        if (text.includes(phrase)) stale.push(`${documentPath}: ${phrase}`)
      }
    }
    expect(stale).toEqual([])
  })
})

async function collectMarkdownFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await collectMarkdownFiles(path)))
    if (entry.isFile() && entry.name.endsWith(".md")) files.push(path)
  }
  return files.sort()
}
