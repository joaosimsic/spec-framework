import { createHash } from "node:crypto"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { ChecklistItem } from "./types"

export class ChecklistCatalog {
  constructor(private readonly path: string) {}

  async items(): Promise<Result<ChecklistItem[], string>> {
    const [text, readError] = await attemptAsync(() => Bun.file(this.path).text())
    if (readError !== null || text === null) return fail(readError ?? "checklist is unavailable")
    return ok(ChecklistCatalog.parse(text))
  }

  static parse(markdown: string): ChecklistItem[] {
    const lines = markdown.split(/\r?\n/)
    const items: ChecklistItem[] = []
    let section = 0
    let ordinal = 0
    let current: {
      section: number
      ordinal: number
      checked: boolean
      lineStart: number
      parts: string[]
    } | null = null
    const flush = (lineEnd: number): void => {
      if (current === null) return
      const text = current.parts.join(" ").replaceAll(/\s+/g, " ").trim()
      items.push({
        id: `${current.section}.${current.ordinal}`,
        section: current.section,
        ordinal: current.ordinal,
        text,
        hash: ChecklistCatalog.hash(text),
        checked: current.checked,
        lineStart: current.lineStart,
        lineEnd,
      })
      current = null
    }
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index] ?? ""
      const heading = /^##\s+(\d+)\./.exec(line)
      if (heading !== null) {
        flush(index - 1)
        section = Number(heading[1])
        ordinal = 0
        continue
      }
      const box = /^\s*-\s+\[([ xX])\]\s+(.*)$/.exec(line)
      if (box !== null) {
        flush(index - 1)
        ordinal++
        current = {
          section,
          ordinal,
          checked: box[1] !== " ",
          lineStart: index,
          parts: [box[2] ?? ""],
        }
        continue
      }
      if (current !== null && /^\s+\S/.test(line)) {
        current.parts.push(line.trim())
        continue
      }
      if (line.trim() === "") flush(index - 1)
    }
    flush(lines.length - 1)
    return items
  }

  static hash(text: string): string {
    return createHash("sha256")
      .update(text.replaceAll(/\s+/g, " ").trim(), "utf8")
      .digest("hex")
      .slice(0, 16)
  }

  static toggle(markdown: string, hash: string): Result<string, string> {
    const items = ChecklistCatalog.parse(markdown)
    const item = items.find((entry) => entry.hash === hash && !entry.checked)
    if (item === undefined) return fail("unchecked checklist item was not found")
    const lines = markdown.split(/\r?\n/)
    const line = lines[item.lineStart]
    if (line === undefined) return fail("checklist item line is unavailable")
    lines[item.lineStart] = line.replace(/\[ \]/, "[x]")
    return ok(lines.join("\n"))
  }
}
