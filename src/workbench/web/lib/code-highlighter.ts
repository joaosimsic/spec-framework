export type CodeTokenKind = "plain" | "keyword" | "string" | "comment"

export interface CodeToken {
  kind: CodeTokenKind
  text: string
}

const KEYWORDS = new Set([
  "as",
  "async",
  "await",
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "default",
  "delete",
  "do",
  "else",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "from",
  "function",
  "if",
  "implements",
  "import",
  "in",
  "instanceof",
  "interface",
  "let",
  "new",
  "null",
  "of",
  "return",
  "static",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "type",
  "typeof",
  "undefined",
  "var",
  "void",
  "while",
  "with",
  "yield",
])

export class CodeHighlighter {
  static tokenize(line: string, language: string): CodeToken[] {
    if (language === "json") return CodeHighlighter.json(line)

    return CodeHighlighter.script(line)
  }

  private static script(line: string): CodeToken[] {
    const tokens: CodeToken[] = []
    let index = 0
    while (index < line.length) {
      const character = line[index] ?? ""
      const next = line[index + 1] ?? ""
      if (character === "/" && next === "/") {
        tokens.push({ kind: "comment", text: line.slice(index) })
        break
      }
      if (character === '"' || character === "'" || character === "`") {
        const end = CodeHighlighter.stringEnd(line, index, character)
        tokens.push({ kind: "string", text: line.slice(index, end) })
        index = end
        continue
      }
      if (/[A-Za-z_$]/.test(character)) {
        const end = CodeHighlighter.identifierEnd(line, index)
        const value = line.slice(index, end)
        tokens.push({ kind: KEYWORDS.has(value) ? "keyword" : "plain", text: value })
        index = end
        continue
      }
      tokens.push({ kind: "plain", text: character })
      index++
    }

    return tokens
  }

  private static json(line: string): CodeToken[] {
    const tokens: CodeToken[] = []
    let index = 0
    while (index < line.length) {
      const character = line[index] ?? ""
      if (character === '"') {
        const end = CodeHighlighter.stringEnd(line, index, character)
        tokens.push({ kind: "string", text: line.slice(index, end) })
        index = end
        continue
      }
      if (/[A-Za-z]/.test(character)) {
        const end = CodeHighlighter.identifierEnd(line, index)
        const value = line.slice(index, end)
        tokens.push({ kind: "keyword", text: value })
        index = end
        continue
      }
      tokens.push({ kind: "plain", text: character })
      index++
    }

    return tokens
  }

  private static stringEnd(line: string, start: number, quote: string): number {
    let index = start + 1
    while (index < line.length) {
      if (line[index] === "\\") {
        index += 2
        continue
      }
      if (line[index] === quote) return index + 1
      index++
    }

    return line.length
  }

  private static identifierEnd(line: string, start: number): number {
    let index = start + 1
    while (index < line.length && /[A-Za-z0-9_$]/.test(line[index] ?? "")) index++

    return index
  }
}
