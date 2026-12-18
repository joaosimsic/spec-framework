import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { IrElement, IrEntryPoint } from "../src/analysis/ir"
import type { SpecFrameworkConfig } from "../src/config"
import { GeneratedRecordFactory } from "../src/generation/records"

function entry(
  id: string,
  kind: IrEntryPoint["kind"],
  label: string,
  metadata: Record<string, string> = {},
): IrEntryPoint {
  return {
    id,
    nodeId: `FILE-${metadata["path"] ?? "src/index.ts"}`,
    kind,
    label,
    provenance: `typescript:${metadata["path"] ?? "src/index.ts"}:1`,
    confidence: "observed",
    metadata,
  }
}

const config = {
  version: 2,
  project: { name: "sample" },
  analysis: {
    roots: ["."],
    exclude: [],
    entryPoints: { include: [], exclude: [] },
    flowAnalysis: true,
    lineageLimits: {
      maxExpansionsPerEntry: 1000,
      maxPathsPerEntry: 50,
      maxStepsPerPath: 64,
      maxPathsTotal: 5000,
    },
  },
  diagnostics: {},
  checks: [],
  runtime: { scenarios: [] },
  ai: null,
} satisfies SpecFrameworkConfig

describe("generated contracts", () => {
  test("groups HTTP routes and records CLI and JSON Schema surfaces", async () => {
    const root = await mkdtemp(join(tmpdir(), "contracts-"))
    await mkdir(join(root, "schemas"), { recursive: true })
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "sample", exports: { ".": "./src/index.ts" } }),
    )
    await writeFile(
      join(root, "schemas", "order.schema.json"),
      JSON.stringify({
        $id: "https://example.test/order.schema.json",
        title: "Order",
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        required: ["quantity", "customer"],
        properties: {
          customer: { type: "string", default: "anonymous" },
          quantity: { type: "integer" },
          status: { type: "string", enum: ["pending", "shipped"], default: "pending" },
          token: { type: "string", default: "token-secret-value" },
          address: {
            type: "object",
            required: ["city"],
            properties: {
              city: { type: "string" },
              zip: { type: "string" },
            },
          },
          lines: { type: "array", items: { type: "string" } },
          credentials: {
            type: "object",
            default: { apiKey: "nested-schema-secret", user: "bob" },
          },
          tokens: {
            type: "array",
            items: { type: "string" },
            default: ["array-token-secret"],
          },
        },
      }),
    )
    const entries = [
      entry("ENTRY-http-orders", "http_route", "GET /orders", {
        method: "GET",
        route: "/orders",
        path: "src/http.ts",
      }),
      entry("ENTRY-http-order", "http_route", "GET /orders/:id", {
        method: "GET",
        route: "/orders/:id",
        path: "src/http.ts",
      }),
      entry("ENTRY-cli-spec", "cli", "spec", { path: "src/cli.ts", name: "spec" }),
    ]
    const contracts = await new GeneratedRecordFactory(root, config).contracts([], entries, [
      { path: "schemas/order.schema.json" },
    ])

    const routes = contracts.records.find((record) => record.kind === "http_routes")
    expect(routes?.surface).toEqual(["GET /orders", "GET /orders/:id"])
    expect(routes?.confidence).toBe("inferred")
    expect(contracts.records.find((record) => record.kind === "cli")?.surface).toEqual(["spec"])
    const schema = contracts.records.find((record) => record.kind === "json_schema")
    expect(schema?.surface).toContain("Order")
    expect(schema?.surface).toContain("https://example.test/order.schema.json")
    expect(schema?.surface).toContain("https://json-schema.org/draft/2020-12/schema")
    expect(schema?.surface).toContain("type object")
    expect(schema?.surface).toContain("required: customer, quantity")
    expect(schema?.surface).toContain(
      'property customer: type string, required, default: "anonymous"',
    )
    expect(schema?.surface).toContain("property quantity: type integer, required")
    expect(schema?.surface).toContain(
      'property status: type string, enum: "pending" | "shipped", default: "pending"',
    )
    expect(schema?.surface).toContain("property address.city: type string, required")
    expect(schema?.surface).toContain("address required: city")
    expect(schema?.surface).toContain("property address.zip: type string")
    expect(schema?.surface).toContain("property lines: type array items type string")
    expect(
      schema?.surface.some((entry) => entry.includes("token") && entry.includes("[REDACTED]")),
    ).toBe(true)
    expect(schema?.surface.join("\n")).not.toContain("token-secret-value")
    expect(schema?.surface).toContain(
      'property credentials: type object, default: {"apiKey": "[REDACTED]", "user": "bob"}',
    )
    expect(schema?.surface).toContain(
      'property tokens: type array items type string, default: ["[REDACTED]"]',
    )
    expect(schema?.surface.join("\n")).not.toContain("nested-schema-secret")
    expect(schema?.surface.join("\n")).not.toContain("array-token-secret")
    expect(schema?.surface).toEqual([...(schema?.surface ?? [])].sort())
    expect(schema?.owner).toBe("schemas/order.schema.json")
    expect(contracts.evidence.every((item) => item.id !== "")).toBe(true)
  })

  test("surfaces invalid, empty, and missing JSON schemas as explicit unknowns", async () => {
    const root = await mkdtemp(join(tmpdir(), "contracts-invalid-schema-"))
    await mkdir(join(root, "schemas"), { recursive: true })
    await writeFile(join(root, "package.json"), JSON.stringify({ name: "sample" }))
    await writeFile(join(root, "schemas", "broken.schema.json"), "{ not json\n")
    await writeFile(join(root, "schemas", "empty.schema.json"), "{}\n")
    const contracts = await new GeneratedRecordFactory(root, config).contracts(
      [],
      [],
      [
        { path: "schemas/broken.schema.json" },
        { path: "schemas/empty.schema.json" },
        { path: "schemas/missing.schema.json" },
      ],
    )

    const schemas = contracts.records.filter((record) => record.kind === "json_schema")
    expect(schemas).toHaveLength(3)
    expect(schemas.every((record) => record.status === "unknown")).toBe(true)
    expect(schemas.every((record) => record.confidence === "unknown")).toBe(true)
    const byOwner = new Map(schemas.map((record) => [record.owner, record]))
    expect(byOwner.get("schemas/broken.schema.json")?.unknowns).toContain(
      "unparseable JSON schema for schemas/broken.schema.json",
    )
    expect(byOwner.get("schemas/broken.schema.json")?.surface).toContain(
      "unknown: unparseable JSON schema for schemas/broken.schema.json",
    )
    expect(byOwner.get("schemas/empty.schema.json")?.unknowns).toContain(
      "empty JSON schema for schemas/empty.schema.json",
    )
    expect(byOwner.get("schemas/missing.schema.json")?.unknowns).toContain(
      "unavailable JSON schema for schemas/missing.schema.json",
    )
  })

  test("surfaces empty definition signatures as explicit unknowns", async () => {
    const root = await mkdtemp(join(tmpdir(), "contracts-empty-definition-"))
    const definitionElement = (overrides: Partial<IrElement>): IrElement => ({
      id: "SYM-src/types.ts#Missing",
      type: "interface",
      language: "typescript",
      name: "Missing",
      qualifiedName: "Missing",
      filePath: "src/types.ts",
      startLine: 1,
      endLine: 3,
      parentId: null,
      signature: "",
      visibility: "public",
      exported: true,
      references: [],
      calls: [],
      imports: [],
      inheritance: [],
      dataAccess: [],
      confidence: "observed",
      provenance: "typescript:src/types.ts:1",
      ...overrides,
    })
    const contracts = await new GeneratedRecordFactory(root, config).contracts(
      [
        definitionElement({}),
        definitionElement({
          id: "SYM-src/types.ts#blankValue",
          type: "constant",
          name: "blankValue",
          qualifiedName: "blankValue",
          signature: "   ",
        }),
        definitionElement({
          id: "SYM-src/types.ts#settings",
          type: "constant",
          name: "settings",
          qualifiedName: "settings",
          signature: 'settings = { host: "localhost" }',
        }),
      ],
      [],
      [],
    )

    const unknownType = contracts.records.find((record) => record.title === "Type Missing")
    expect(unknownType?.kind).toBe("type_definition")
    expect(unknownType?.status).toBe("unknown")
    expect(unknownType?.confidence).toBe("unknown")
    expect(unknownType?.surface).toEqual(["unknown: empty definition signature for Missing"])
    expect(unknownType?.unknowns).toContain("empty definition signature for Missing")
    const unknownValue = contracts.records.find((record) => record.title === "Value blankValue")
    expect(unknownValue?.kind).toBe("value_definition")
    expect(unknownValue?.status).toBe("unknown")
    expect(unknownValue?.unknowns).toContain("empty definition signature for blankValue")
    const settings = contracts.records.find((record) => record.title === "Value settings")
    expect(settings?.status).toBe("observed")
    expect(settings?.surface).toEqual(['settings = { host: "localhost" }'])
    expect(settings?.unknowns).toBeUndefined()
  })

  test("does not duplicate CLI contracts when package bin already exists", async () => {
    const root = await mkdtemp(join(tmpdir(), "contracts-bin-"))
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "sample", bin: { spec: "./bin/spec.ts" } }),
    )
    const contracts = await new GeneratedRecordFactory(root, config).contracts(
      [],
      [entry("ENTRY-cli-spec", "cli", "spec", { path: "bin/spec.ts", name: "spec" })],
      [],
    )

    const cli = contracts.records.filter((record) => record.kind === "cli")
    expect(cli).toHaveLength(1)
    expect(cli[0]?.id.startsWith("CON-")).toBe(true)
    expect(cli[0]?.surface).toContain("spec:./bin/spec.ts")
  })
})
