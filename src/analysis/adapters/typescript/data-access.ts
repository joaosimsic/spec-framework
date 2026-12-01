import ts from "typescript"
import type { DataChannel, IrDataAccess } from "../../ir"

const TARGET_LIMIT = 200
const TARGET_CHANNELS = new Set<DataChannel>(["filesystem", "network"])

const CHANNEL_PATTERNS: Array<[DataChannel, "read" | "write", RegExp]> = [
  [
    "filesystem",
    "write",
    /\b(?:Bun\.write|writeFile|writeFileSync|appendFile|appendFileSync|mkdir|rm|unlink)\b/,
  ],
  [
    "filesystem",
    "read",
    /\b(?:Bun\.file|readFile|readFileSync|readdir|readdirSync|stat|statSync|existsSync)\b/,
  ],
  ["network", "read", /\b(?:fetch|axios|got|https?\.request)\b/],
  ["network", "write", /\b(?:WebSocket|Bun\.serve)\b/],
  ["environment", "read", /\b(?:process\.env|Bun\.env)\b/],
  ["database", "read", /\b(?:Database|sqlite|\.query|\.prepare|\.exec)\b/],
  ["queue", "write", /\b(?:publish|enqueue|\.send)\b/],
  ["queue", "read", /\b(?:consume|subscribe|\.receive)\b/],
  [
    "standard_stream",
    "write",
    /\b(?:console\.(?:log|error|warn|info)|process\.(?:stdout|stderr))\b/,
  ],
  ["external", "write", /\b(?:child_process|spawn|execSync|spawnSync)\b/],
]

export class DataAccessClassifier {
  static classify(node: ts.Node, sourceFile: ts.SourceFile): IrDataAccess[] {
    if (!ts.isCallExpression(node) && !ts.isPropertyAccessExpression(node)) return []
    const callable = ts.isCallExpression(node)
      ? node.expression.getText(sourceFile)
      : node.getText(sourceFile)
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
    const accesses: IrDataAccess[] = []

    for (const [channel, kind, pattern] of CHANNEL_PATTERNS) {
      if (!pattern.test(callable)) continue
      const target =
        ts.isCallExpression(node) && TARGET_CHANNELS.has(channel) ? this.target(node) : null
      accesses.push({
        kind,
        channel,
        source: callable.slice(0, 160),
        ...(target === null ? {} : { target }),
        line,
      })
    }

    return accesses
  }

  private static target(node: ts.CallExpression): string | null {
    const argument = node.arguments[0]
    if (argument === undefined) return null
    if (!ts.isStringLiteral(argument) && !ts.isNoSubstitutionTemplateLiteral(argument)) return null
    const value = argument.text.trim()
    if (value === "") return null

    return value.slice(0, TARGET_LIMIT)
  }
}
