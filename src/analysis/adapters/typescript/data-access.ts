import ts from "typescript"
import type { DataChannel, IrDataAccess } from "../../ir"

const TARGET_LIMIT = 200
const TARGET_CHANNELS = new Set<DataChannel>(["filesystem", "network", "database"])
const FILESYSTEM_READ = new Set([
  "Bun.file",
  "readFile",
  "readFileSync",
  "readdir",
  "readdirSync",
  "stat",
  "statSync",
  "existsSync",
])
const FILESYSTEM_WRITE = new Set([
  "Bun.write",
  "writeFile",
  "writeFileSync",
  "appendFile",
  "appendFileSync",
  "mkdir",
  "rm",
  "unlink",
])
const FILESYSTEM_RECEIVERS = new Set(["fs", "filesystem", "node:fs", "node:fs/promises"])
const DATABASE_TERMINALS = new Set(["query", "prepare", "exec"])
const SQL_WRITE =
  /^\s*(?:insert|update|delete|create|alter|drop|replace|truncate|vacuum|attach|detach)\b/i
const DATABASE_CONSTRUCTORS = new Set(["Database", "SQLite"])
const DATABASE_RECEIVERS = new Set([
  "database",
  "db",
  "sqlite",
  "connection",
  "migration",
  "migrations",
  "statement",
  "stmt",
  "pool",
  "client",
])
const NETWORK_READ_TERMINALS = new Set(["fetch", "axios", "got", "request"])
const NETWORK_READ_RECEIVERS = new Set(["", "window", "globalThis", "self", "http", "https"])
const QUEUE_WRITE = new Set(["publish", "enqueue", "send"])
const QUEUE_READ = new Set(["consume", "subscribe", "receive"])
const CONSOLE_WRITE = new Set(["log", "error", "warn", "info"])
const EXTERNAL_WRITE = new Set(["spawn", "execSync", "spawnSync"])

interface Callee {
  terminal: string
  receiver: string
}

export class DataAccessClassifier {
  static classify(node: ts.Node, sourceFile: ts.SourceFile): IrDataAccess[] {
    const accesses = this.accesses(node, sourceFile)

    return accesses.sort((left, right) =>
      this.compare(
        `${left.kind}\u0000${left.channel}\u0000${left.line}\u0000${left.source}`,
        `${right.kind}\u0000${right.channel}\u0000${right.line}\u0000${right.source}`,
      ),
    )
  }

  private static accesses(node: ts.Node, sourceFile: ts.SourceFile): IrDataAccess[] {
    if (ts.isCallExpression(node)) return this.call(node, sourceFile)
    if (ts.isNewExpression(node)) return this.construction(node, sourceFile)
    if (ts.isPropertyAccessExpression(node)) return this.property(node, sourceFile)

    return []
  }

  private static call(node: ts.CallExpression, sourceFile: ts.SourceFile): IrDataAccess[] {
    const callee = this.callee(node.expression, sourceFile)
    if (callee === null) return []
    const target = this.target(node)
    const line = this.line(node, sourceFile)
    const source = node.expression.getText(sourceFile).slice(0, 160)
    const accesses: IrDataAccess[] = []
    const filesystem = this.filesystem(callee)
    if (filesystem !== null)
      accesses.push(this.access(filesystem, "filesystem", source, target, line))
    const network = this.network(callee)
    if (network !== null) accesses.push(this.access(network, "network", source, target, line))
    const database = this.database(callee, node)
    if (database !== null) {
      accesses.push(this.access(database, "database", source, target, line))
    }
    if (QUEUE_WRITE.has(callee.terminal)) {
      accesses.push(this.access("write", "queue", source, null, line))
    }
    if (QUEUE_READ.has(callee.terminal)) {
      accesses.push(this.access("read", "queue", source, null, line))
    }
    if (this.standardStream(callee)) {
      accesses.push(this.access("write", "standard_stream", source, null, line))
    }
    if (this.external(callee)) {
      accesses.push(this.access("write", "external", source, null, line))
    }

    return accesses
  }

  private static construction(node: ts.NewExpression, sourceFile: ts.SourceFile): IrDataAccess[] {
    const callee = this.callee(node.expression, sourceFile)
    if (callee === null) return []
    const target = this.target(node)
    const line = this.line(node, sourceFile)
    const source = node.expression.getText(sourceFile).slice(0, 160)
    if (callee.terminal === "WebSocket") {
      return [this.access("write", "network", source, target, line)]
    }
    if (DATABASE_CONSTRUCTORS.has(callee.terminal)) {
      return [this.access("read", "database", source, target, line)]
    }

    return []
  }

  private static property(
    node: ts.PropertyAccessExpression,
    sourceFile: ts.SourceFile,
  ): IrDataAccess[] {
    const text = node.getText(sourceFile).trim()
    if (text !== "process.env" && text !== "Bun.env") return []
    const line = this.line(node, sourceFile)

    return [this.access("read", "environment", text, null, line)]
  }

  private static filesystem(callee: Callee): "read" | "write" | null {
    const full = this.full(callee)
    if (FILESYSTEM_READ.has(full)) return "read"
    if (FILESYSTEM_WRITE.has(full)) return "write"
    if (!this.filesystemReceiver(callee.receiver)) return null
    if (FILESYSTEM_READ.has(callee.terminal)) return "read"
    if (FILESYSTEM_WRITE.has(callee.terminal)) return "write"

    return null
  }

  private static network(callee: Callee): "read" | "write" | null {
    if (callee.terminal === "WebSocket" || callee.terminal === "serve") return "write"
    if (!NETWORK_READ_TERMINALS.has(callee.terminal)) return null
    if (!NETWORK_READ_RECEIVERS.has(callee.receiver)) return null

    return "read"
  }

  private static database(callee: Callee, node: ts.CallExpression): "read" | "write" | null {
    if (DATABASE_CONSTRUCTORS.has(callee.terminal)) return "read"
    if (!DATABASE_TERMINALS.has(callee.terminal)) return null
    const receiver = this.lastSegment(callee.receiver)
    if (!DATABASE_RECEIVERS.has(receiver)) return null
    const sql = this.literalArgument(node)

    return sql !== null && SQL_WRITE.test(sql) ? "write" : "read"
  }

  private static standardStream(callee: Callee): boolean {
    if (callee.receiver === "console" && CONSOLE_WRITE.has(callee.terminal)) return true

    return (
      callee.receiver === "process.stdout" ||
      callee.receiver === "process.stderr" ||
      callee.receiver.startsWith("process.stdout.") ||
      callee.receiver.startsWith("process.stderr.")
    )
  }

  private static external(callee: Callee): boolean {
    if (EXTERNAL_WRITE.has(callee.terminal)) return true

    return callee.receiver === "child_process" || callee.receiver.startsWith("child_process.")
  }

  private static filesystemReceiver(receiver: string): boolean {
    if (receiver === "") return true
    if (FILESYSTEM_RECEIVERS.has(receiver)) return true

    return (
      receiver.startsWith("fs.") || receiver.startsWith("fs/") || receiver.startsWith("node:fs")
    )
  }

  private static callee(expression: ts.Expression, sourceFile: ts.SourceFile): Callee | null {
    if (ts.isIdentifier(expression)) return { terminal: expression.text, receiver: "" }
    if (!ts.isPropertyAccessExpression(expression)) return null
    const receiver = expression.expression.getText(sourceFile).trim()

    return { terminal: expression.name.text, receiver }
  }

  private static full(callee: Callee): string {
    return callee.receiver === "" ? callee.terminal : `${callee.receiver}.${callee.terminal}`
  }

  private static lastSegment(value: string): string {
    const segments = value.split(".")

    return segments.at(-1) ?? value
  }

  private static target(node: ts.CallExpression | ts.NewExpression): string | null {
    const value = this.literalArgument(node)
    if (value === null) return null

    return value.slice(0, TARGET_LIMIT)
  }

  private static literalArgument(node: ts.CallExpression | ts.NewExpression): string | null {
    const argument = node.arguments?.[0]
    if (argument === undefined) return null
    if (!ts.isStringLiteral(argument) && !ts.isNoSubstitutionTemplateLiteral(argument)) return null
    const value = argument.text.trim()
    if (value === "") return null

    return value
  }

  private static access(
    kind: "read" | "write",
    channel: DataChannel,
    source: string,
    target: string | null,
    line: number,
  ): IrDataAccess {
    const extracted = target !== null && TARGET_CHANNELS.has(channel) ? { target } : {}

    return { kind, channel, source, ...extracted, line }
  }

  private static line(node: ts.Node, sourceFile: ts.SourceFile): number {
    return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
  }

  private static compare(left: string, right: string): number {
    if (left < right) return -1
    if (left > right) return 1

    return 0
  }
}
