export type JsonDiffKind = "context" | "addition" | "removal"

export interface JsonDiffLine {
  kind: JsonDiffKind
  text: string
  oldLine: number | null
  newLine: number | null
}

export class JsonLineDiff {
  static compare(before: unknown, after: unknown): JsonDiffLine[] {
    const oldLines = JSON.stringify(before, null, 2).split("\n")
    const newLines = JSON.stringify(after, null, 2).split("\n")
    const lengths: number[][] = Array.from({ length: oldLines.length + 1 }, () =>
      Array.from({ length: newLines.length + 1 }, () => 0),
    )
    for (let oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex--) {
      for (let newIndex = newLines.length - 1; newIndex >= 0; newIndex--) {
        const row = lengths[oldIndex] ?? []
        row[newIndex] =
          oldLines[oldIndex] === newLines[newIndex]
            ? JsonLineDiff.at(lengths, oldIndex + 1, newIndex + 1) + 1
            : Math.max(
                JsonLineDiff.at(lengths, oldIndex + 1, newIndex),
                JsonLineDiff.at(lengths, oldIndex, newIndex + 1),
              )
      }
    }

    const result: JsonDiffLine[] = []
    let oldIndex = 0
    let newIndex = 0
    while (oldIndex < oldLines.length || newIndex < newLines.length) {
      const oldText = oldLines[oldIndex]
      const newText = newLines[newIndex]
      if (oldText !== undefined && newText !== undefined && oldText === newText) {
        result.push({
          kind: "context",
          text: oldText,
          oldLine: oldIndex + 1,
          newLine: newIndex + 1,
        })
        oldIndex++
        newIndex++
        continue
      }
      if (
        oldText !== undefined &&
        (newText === undefined ||
          JsonLineDiff.at(lengths, oldIndex + 1, newIndex) >=
            JsonLineDiff.at(lengths, oldIndex, newIndex + 1))
      ) {
        result.push({
          kind: "removal",
          text: oldText,
          oldLine: oldIndex + 1,
          newLine: null,
        })
        oldIndex++
        continue
      }
      if (newText !== undefined) {
        result.push({
          kind: "addition",
          text: newText,
          oldLine: null,
          newLine: newIndex + 1,
        })
      }
      newIndex++
    }

    return result
  }

  private static at(lengths: number[][], row: number, column: number): number {
    return lengths[row]?.[column] ?? 0
  }
}
