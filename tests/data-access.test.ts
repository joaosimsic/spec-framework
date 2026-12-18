import { describe, expect, test } from "bun:test"
import ts from "typescript"
import { DataAccessClassifier } from "../src/analysis/adapters/typescript/data-access"

function classify(source: string): string[] {
  const file = ts.createSourceFile("sample.ts", source, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    for (const access of DataAccessClassifier.classify(node, file)) {
      found.push(`${access.kind}:${access.channel}:${access.source}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)

  return found
}

describe("data access classifier", () => {
  test("classifies the callee, not the wrapper or its arguments", () => {
    const found = classify('attempt(() => database.query("select 1"))')
    expect(found.some((value) => value.includes("attempt"))).toBe(false)
    expect(found.some((value) => value.startsWith("read:database:"))).toBe(true)
  })

  test("ignores pure path and result helpers", () => {
    expect(classify('join("a", "b")')).toEqual([])
    expect(classify("ok(value)")).toEqual([])
    expect(classify("data.map((item) => item)")).toEqual([])
  })

  test("classifies filesystem writes through their accessor", () => {
    const found = classify('Bun.write("generated.txt", "value")')
    expect(found).toContain("write:filesystem:Bun.write")
  })

  test("classifies outbound requests as network reads", () => {
    expect(classify('fetch("https://example.test")')).toContain("read:network:fetch")
    expect(classify("Bun.serve({})")).toContain("write:network:Bun.serve")
  })

  test("classifies socket connections as network writes without a URL target identity", () => {
    expect(classify('socket.connect("localhost:9000")')).toContain("write:network:socket.connect")
    expect(classify("this.connect(endpoint)")).toEqual([])
  })

  test("classifies queue registration and publish calls with topic targets", () => {
    const found = classify('bus.on("orders.created", handler)')
    expect(found).toContain("read:queue:bus.on")
    expect(classify('bus.publish("orders.processed", payload)')).toContain(
      "write:queue:bus.publish",
    )
    expect(classify('bus.emit("orders.processed", payload)')).toContain("write:queue:bus.emit")
  })

  test("classifies database access through a member call", () => {
    const found = classify('this.database.connection.query("select 1")')
    expect(found.some((value) => value.startsWith("read:database:"))).toBe(true)
  })
})
