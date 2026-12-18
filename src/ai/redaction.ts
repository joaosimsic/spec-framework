const SECRET_NAME =
  "api[_-]?key|token|secret|password|passwd|authorization|access[_-]?key|private[_-]?key"
const SECRET_LITERAL_PATTERNS = [
  /\b(?:ghp|github_pat|xox[baprs]|sk)-[A-Za-z0-9_-]{12,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
]
const SECRET_PATTERNS = [
  new RegExp(`["']?(?:${SECRET_NAME})["']?\\s*[:=]\\s*["']?[^"'\\s]+`, "gi"),
  ...SECRET_LITERAL_PATTERNS,
]
const SECRET_NAME_PATTERN = new RegExp(`(?:${SECRET_NAME})`, "i")
const QUOTED_EXPRESSION_VALUE = new RegExp(
  `(["']?\\b(?:${SECRET_NAME})\\b["']?\\s*(?:===?|!==?|:|=)\\s*)(["'])(?:\\\\.|(?!\\2).)*\\2`,
  "gi",
)
const UNQUOTED_EXPRESSION_VALUE = new RegExp(
  `(["']?\\b(?:${SECRET_NAME})\\b["']?\\s*(?:===?|!==?|:|=)\\s*)(?!=)([^\\s,;)\\]}"']+)`,
  "gi",
)

export class SecretRedactor {
  static isSecretName(name: string): boolean {
    return SECRET_NAME_PATTERN.test(name.replaceAll('"', "").replaceAll("'", ""))
  }

  static redact(value: string): string {
    return SECRET_PATTERNS.reduce(
      (current, pattern) => current.replace(pattern, "[REDACTED]"),
      value,
    )
  }

  static redactExpression(value: string): string {
    let current = value.replace(QUOTED_EXPRESSION_VALUE, "$1$2[REDACTED]$2")
    current = current.replace(UNQUOTED_EXPRESSION_VALUE, "$1[REDACTED]")

    return SECRET_LITERAL_PATTERNS.reduce(
      (text, pattern) => text.replace(pattern, "[REDACTED]"),
      current,
    )
  }

  static redactText(value: string): string {
    const marker = "\u0000redacted\u0000"
    const protectedValue = value.replaceAll("[REDACTED]", marker)
    const summarized = protectedValue
      .replace(/(\bBearer\s+)(?:[^\s"']+|"[^"]*"|'[^']*')/gi, "$1[REDACTED]")
      .replace(
        /(--?(?:token|password|secret|api[_-]?key)\s+)(?:[^\s"']+|"[^"]*"|'[^']*')/gi,
        "$1[REDACTED]",
      )
    const expressed = this.redactExpression(summarized)

    return expressed.replaceAll(marker, "[REDACTED]")
  }

  static redactFile(path: string, content: string): string {
    const name = path.split("/").at(-1) ?? path
    if (/^(?:\.env|\.npmrc|\.netrc|credentials|secrets)/i.test(name)) return ""

    return this.redact(content)
  }
}
