import { describe, expect, test } from "bun:test"
import ts from "typescript"
import { DataAccessClassifier } from "../src/analysis/adapters/typescript/data-access"
import { BoundaryAnalyzer } from "../src/analysis/boundary-analyzer"
import type { IrDataAccess, IrElement } from "../src/analysis/ir"

function classify(source: string): IrDataAccess[] {
  const file = ts.createSourceFile("sample.ts", source, ts.ScriptTarget.Latest, true)
  const found: IrDataAccess[] = []
  const visit = (node: ts.Node): void => {
    found.push(...DataAccessClassifier.classify(node, file))
    ts.forEachChild(node, visit)
  }
  visit(file)

  return found
}

describe("analyzer boundary evidence", () => {
  test("does not emit module-level boundary crossings without a behavior owner", () => {
    const moduleElement = {
      id: "FILE-scripts/dev.ts",
      type: "module",
      filePath: "scripts/dev.ts",
      dataAccess: [{ kind: "write", channel: "stdout", source: "console.error", line: 1 }],
    } as unknown as IrElement

    expect(BoundaryAnalyzer.analyze([moduleElement])).toEqual({ endpoints: [], crossings: [] })
  })

  test("does not treat arbitrary query properties or regex exec calls as database access", () => {
    expect(classify("args.query(value)")).toEqual([])
    expect(classify("/^prefix/.exec(value)")).toEqual([])
    expect(classify("values.join('stat', 'file')")).toEqual([])
    expect(classify("prompt.join('patch stat', target)")).toEqual([])
  })

  test("classifies explicit database receivers", () => {
    expect(classify("database.query('select 1')")).toContainEqual(
      expect.objectContaining({ kind: "read", channel: "database", source: "database.query" }),
    )
    expect(
      classify("this.database.connection.query('select 1')").some(
        (access) => access.channel === "database",
      ),
    ).toBe(true)
  })

  test("classifies filesystem calls by terminal callee", () => {
    expect(classify("readFile('config.json')")).toContainEqual(
      expect.objectContaining({
        kind: "read",
        channel: "filesystem",
        source: "readFile",
        target: "config.json",
      }),
    )
    expect(
      classify("fs.writeFile('config.json', value)").some(
        (access) => access.channel === "filesystem",
      ),
    ).toBe(true)
  })

  test("distinguishes database reads from writes", () => {
    expect(classify("database.query('select * from orders')")).toContainEqual(
      expect.objectContaining({ kind: "read", channel: "database" }),
    )
    expect(classify("database.query('delete from orders')")).toContainEqual(
      expect.objectContaining({ kind: "write", channel: "database" }),
    )
    expect(classify("migrations.exec('create table orders (id integer)')")).toContainEqual(
      expect.objectContaining({ kind: "write", channel: "database" }),
    )
    expect(classify("connection.prepare('insert into orders values (?)')")).toContainEqual(
      expect.objectContaining({ kind: "write", channel: "database" }),
    )
  })

  test("classifies outbound constructors and constructor targets", () => {
    const socket = classify("new WebSocket('wss://example.invalid/socket')")
    expect(socket).toContainEqual(
      expect.objectContaining({
        kind: "write",
        channel: "network",
        source: "WebSocket",
        target: "wss://example.invalid/socket",
      }),
    )
    const database = classify("new Database('app.db')")
    expect(database).toContainEqual(
      expect.objectContaining({ kind: "read", channel: "database", target: "app.db" }),
    )
  })

  test("keeps network reads and server registration distinct", () => {
    expect(classify("fetch('https://example.invalid/events')")).toContainEqual(
      expect.objectContaining({
        kind: "read",
        channel: "network",
        target: "https://example.invalid/events",
      }),
    )
    expect(classify("Bun.serve({})")).toContainEqual(
      expect.objectContaining({ kind: "write", channel: "network" }),
    )
  })
})
