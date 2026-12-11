import { isAbsolute, relative, resolve } from "node:path"
import { fail, ok, type Result } from "../core/result"
import type { RuntimeCoverageFile } from "./types"

export class LcovParser {
  static parse(root: string, text: string): Result<RuntimeCoverageFile[], string> {
    const hits = new Map<string, Set<number>>()
    let current: string | null = null
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim()
      if (line.startsWith("SF:")) {
        current = this.path(root, line.slice(3))
        continue
      }
      if (line === "end_of_record") {
        current = null
        continue
      }
      if (current === null || !line.startsWith("DA:")) continue
      const [lineNumber, hitCount] = line.slice(3).split(",")
      const parsedLine = Number.parseInt(lineNumber ?? "", 10)
      const parsedHits = Number.parseInt(hitCount ?? "", 10)
      if (!Number.isInteger(parsedLine) || parsedLine < 1) continue
      if (!Number.isInteger(parsedHits) || parsedHits < 1) continue
      const lines = hits.get(current) ?? new Set<number>()
      lines.add(parsedLine)
      hits.set(current, lines)
    }
    if (hits.size === 0) return fail("coverage file contains no executed lines")

    return ok(
      [...hits.entries()]
        .map(([path, lines]) => ({
          path,
          hit_lines: [...lines].sort((left, right) => left - right),
        }))
        .sort((left, right) => left.path.localeCompare(right.path)),
    )
  }

  private static path(root: string, value: string): string | null {
    const normalized = value.replaceAll("\\", "/")
    const absolute = isAbsolute(normalized) ? normalized : resolve(root, normalized)
    const relativePath = relative(root, absolute).replaceAll("\\", "/")
    if (relativePath === "" || relativePath.startsWith("..") || isAbsolute(relativePath)) {
      return null
    }

    return relativePath
  }
}
