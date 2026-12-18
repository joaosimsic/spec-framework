import ts from "typescript"
import type { DataChannel, IrDataAccess } from "../../ir"

const TARGET_LIMIT = 200
const TARGET_CHANNELS = new Set<DataChannel>([
  "filesystem",
  "network",
  "database",
  "environment",
  "queue",
  "external",
])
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
const SOCKET_CONNECT_RECEIVER = /(?:socket|net|tcp)$/i
const QUEUE_WRITE = new Set(["publish", "enqueue", "send", "emit"])
const QUEUE_READ = new Set(["consume", "subscribe", "receive", "on"])
const QUEUE_RECEIVER = /(?:event.?bus|events?|emitter|bus|queue|channel|topic|publisher)$/i
const STREAM_RECEIVER = /(?:stream|controller|writer|sink)$/i
const SOCKET_RECEIVER = /(?:websocket|socket|ws)$/i
const ENVIRONMENT_PROPERTY = /^(?:process|Bun)\.env(?:\.([A-Za-z_][A-Za-z0-9_]*))?$/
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
      const databaseTarget = DATABASE_CONSTRUCTORS.has(callee.terminal) ? target : null
      accesses.push(this.access(database, "database", source, databaseTarget, line))
    }
    const messaging = this.messaging(callee, source)
    if (messaging !== null) {
      const messagingTarget = messaging.channel === "queue" ? target : null
      accesses.push(this.access(messaging.kind, messaging.channel, source, messagingTarget, line))
    }
    if (this.standardStream(callee)) {
      accesses.push(this.access("write", "standard_stream", source, null, line))
    }
    const external = this.externalTarget(node, callee)
    if (external !== null) {
      accesses.push(this.access("write", "external", source, external.target, line))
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
    const match = ENVIRONMENT_PROPERTY.exec(text)
    if (match === null) return []
    if (ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node) return []
    const line = this.line(node, sourceFile)
    const key = match[1] ?? null

    return [this.access("read", "environment", text, key, line)]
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
    if (callee.terminal === "connect" && SOCKET_CONNECT_RECEIVER.test(callee.receiver)) {
      return "write"
    }
    if (
      callee.terminal === "createConnection" &&
      (callee.receiver === "" || SOCKET_CONNECT_RECEIVER.test(callee.receiver))
    ) {
      return "write"
    }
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

  private static messaging(
    callee: Callee,
    source: string,
  ): { kind: "read" | "write"; channel: DataChannel } | null {
    if (!QUEUE_WRITE.has(callee.terminal) && !QUEUE_READ.has(callee.terminal)) return null
    const kind = QUEUE_WRITE.has(callee.terminal) ? "write" : "read"
    if (callee.terminal === "enqueue" && STREAM_RECEIVER.test(callee.receiver)) {
      return { kind, channel: "event_stream" }
    }
    if (callee.terminal === "send" && SOCKET_RECEIVER.test(callee.receiver)) {
      return { kind, channel: "network" }
    }
    if (QUEUE_RECEIVER.test(callee.receiver) || QUEUE_RECEIVER.test(source)) {
      return { kind, channel: "queue" }
    }

    return null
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

  private static externalTarget(
    node: ts.CallExpression,
    callee: Callee,
  ): { target: string | null } | null {
    const external =
      EXTERNAL_WRITE.has(callee.terminal) ||
      callee.receiver === "child_process" ||
      callee.receiver.startsWith("child_process.")
    if (!external) return null

    return { target: this.processTarget(node) }
  }

  private static processTarget(node: ts.CallExpression): string | null {
    const argument = node.arguments?.[0]
    if (argument === undefined) return null

    return this.processArgument(argument)
  }

  private static processArgument(node: ts.Node): string | null {
    const literal = this.literalValue(node)
    if (literal !== null) return literal
    if (ts.isArrayLiteralExpression(node)) {
      const first = node.elements[0]
      if (first === undefined) return null

      return this.literalValue(first)
    }
    if (!ts.isObjectLiteralExpression(node)) return null
    const property = node.properties.find(
      (item): item is ts.PropertyAssignment =>
        ts.isPropertyAssignment(item) && ts.isIdentifier(item.name) && item.name.text === "cmd",
    )
    if (property === undefined) return null

    return this.processArgument(property.initializer)
  }

  private static literalValue(node: ts.Node): string | null {
    if (!ts.isStringLiteral(node) && !ts.isNoSubstitutionTemplateLiteral(node)) return null
    const value = node.text.trim()
    if (value === "") return null

    return value.slice(0, TARGET_LIMIT)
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
