import { describe, expect, test } from "bun:test"
import ts from "typescript"
import { DataAccessClassifier } from "../src/analysis/adapters/typescript/data-access"
import type { IrDataAccess } from "../src/analysis/ir"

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

function targetOf(source: string, channel: IrDataAccess["channel"]): string | undefined {
  return classify(source).find((access) => access.channel === channel)?.target
}

describe("data access target extraction", () => {
  test("extracts a filesystem path from a literal argument", () => {
    expect(targetOf('Bun.write("artifact.json", "value")', "filesystem")).toBe("artifact.json")
  })

  test("extracts a filesystem path from a no-substitution template", () => {
    expect(targetOf("writeFile(`/tmp/artifact.log`, value)", "filesystem")).toBe(
      "/tmp/artifact.log",
    )
  })

  test("extracts an absolute URL from a network call", () => {
    expect(targetOf('fetch("https://ingest.invalid/events")', "network")).toBe(
      "https://ingest.invalid/events",
    )
  })

  test("omits the target for a non-literal argument", () => {
    expect(targetOf("fetch(endpoint)", "network")).toBeUndefined()
    expect(targetOf('fetch(endpoint, { method: "POST" })', "network")).toBeUndefined()
    expect(targetOf("Bun.write(path, payload)", "filesystem")).toBeUndefined()
  })
})
