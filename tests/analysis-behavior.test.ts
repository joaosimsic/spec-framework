import { describe, expect, test } from "bun:test"
import { mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import { BehaviorOutline } from "../src/comprehension"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "behavior-extractor-"))
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ name: "behavior-fixture", private: true }, null, 2)}\n`,
  )
  await writeFile(
    join(root, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "src", "behavior.test.ts"),
    "export function testHelper() {\n  return 1\n}\n",
  )
  await writeFile(
    join(root, "src", "behavior.ts"),
    [
      "export function decide(input: number): string {",
      "  if (input > 0) {",
      '    return "yes"',
      "  }",
      '  return "no"',
      "}",
      "",
      "export function check(token: string): string {",
      '  if (token === "super-secret") {',
      '    throw new Error("bad token")',
      "  }",
      "  return token",
      "}",
      "",
      "export const values = [1, 2].map((value) => value + 1)",
      "",
      "export interface Input {",
      "  value: number",
      "  label?: string",
      "  tags: string[]",
      "  describe(): string",
      "}",
      "",
      'export type Decision = "yes" | "no"',
      "",
      'export enum Mode { Fast = "fast", Slow = "slow" }',
      "",
      "export class ServerConfig {",
      "  private host: string",
      "  readonly port: number",
      "  enabled?: boolean",
      "",
      "  constructor(host: string, port: number) {",
      "    this.host = host",
      "    this.port = port",
      "    this.enabled = true",
      "  }",
      "",
      "  get address(): string {",
      "    return `${this.host}:${this.port}`",
      "  }",
      "",
      "  set address(value: string) {",
      '    this.host = value.split(":")[0] ?? value',
      "  }",
      "",
      "  describe(): string {",
      "    return this.address",
      "  }",
      "}",
      "",
      "export const serverSettings = {",
      '  host: "localhost",',
      "  port: 8080,",
      '  apiKey: "super-secret-value",',
      '  token: "plain-token-value",',
      '  features: ["search", "review"],',
      '  passwords: ["password-one", "password-two"],',
      '  "secret": "quoted-secret-value",',
      '  tls: { enabled: true, certPath: "/tmp/cert.pem" },',
      "}",
      "",
      "export function classify(input: Input): string {",
      "  const { value, label } = input",
      '  let result = label ?? "none"',
      "  switch (value) {",
      "    case 0:",
      '      result = "zero"',
      "      break",
      "    case 1:",
      "    case 2:",
      '      result = "small"',
      "      break",
      "    default:",
      '      result = "large"',
      "  }",
      "  try {",
      "    for (let index = 0; index < value; index++) {",
      "      if (index === 1) continue",
      "      result = `${result}-${index}`",
      "    }",
      "  } catch (error) {",
      '    return error instanceof Error ? error.message : "error"',
      "  } finally {",
      "    result = result.trim()",
      "  }",
      "  return result",
      "}",
      "",
      "export function callDecide(input: number): Decision {",
      '  return decide(input) === input.toString() ? "yes" : "no"',
      "}",
      "",
      "export function runDecide(input: number): void {",
      "  decide(input)",
      "}",
      "",
      "export let counterState = 0",
      "",
      "export function describeValue(label: string, count: number): string {",
      "  return `${label}=${count}`",
      "}",
      "",
      "export function withDefaults(",
      "  decided: string = decide(0),",
      "  count: number = counterState++,",
      "): string {",
      "  return `${decided}:${count}`",
      "}",
      "",
      "export function nestedContexts(input: number): string {",
      "  const label = decide(input)",
      "  let mutable = counterState",
      "  mutable++",
      "  if (decide(input) === label && mutable > 0) {",
      "    mutable = counterState + 1",
      "  }",
      "  for (let index = decide(input).length; index < input; index++) {",
      "    mutable = mutable + index",
      "  }",
      '  while (decide(input) === "no") {',
      "    break",
      "  }",
      "  return describeValue(label, mutable++)",
      "}",
      "",
      "export function announce(message: string): void {",
      "  console.log(message)",
      "}",
      "",
      "export function earlyReturn(input: number): void {",
      "  if (input === 0) {",
      "    return",
      "  }",
      "}",
      "",
      "export abstract class Shape {",
      "  abstract area(): number",
      "",
      '  describe(): string { return "shape" }',
      "}",
      "",
      "export class ManagedService {",
      "  constructor(private readonly label: string) {}",
      "",
      "  describe(): string {",
      "    return this.label",
      "  }",
      "}",
      "",
      "export const ExpressionService = class {",
      '  constructor(private readonly label: string = "expr") {}',
      "",
      "  describe(): string {",
      "    return this.label",
      "  }",
      "}",
      "",
      "export const FallbackService = class extends ManagedService {",
      "  constructor(label: string) {",
      "    super(label)",
      "  }",
      "}",
      "",
      "export function makeNestedService(): string {",
      "  class NestedService {",
      "    constructor(private readonly label: string) {}",
      "",
      "    describe(): string {",
      "      return this.label",
      "    }",
      "  }",
      '  return new NestedService("nested").describe()',
      "}",
      "",
      "export default class {",
      "  constructor(private readonly label: string) {}",
      "",
      "  describe(): string {",
      "    return this.label",
      "  }",
      "}",
      "",
      "export class Service {",
      '  private label = "service"',
      "",
      "  run(input: number): string {",
      "    if (input === 0) {",
      '      return "zero"',
      "    }",
      "    return this.label",
      "  }",
      "}",
      "",
    ].join("\n"),
  )
  await mkdir(join(root, "schemas"), { recursive: true })
  await writeFile(
    join(root, "schemas", "server.schema.json"),
    `${JSON.stringify(
      {
        $id: "https://example.test/server.schema.json",
        title: "Server",
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        required: ["port", "host"],
        properties: {
          host: { type: "string", default: "localhost" },
          port: { type: "integer" },
          mode: { type: "string", enum: ["fast", "slow"], default: "fast" },
          apiKey: { type: "string", default: "schema-secret-value" },
          tls: {
            type: "object",
            required: ["enabled"],
            properties: {
              enabled: { type: "boolean" },
              certPath: { type: "string" },
            },
          },
          tags: { type: "array", items: { type: "string" } },
        },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(join(root, "schemas", "broken.schema.json"), "{ not json\n")
  await writeFile(join(root, "schemas", "empty.schema.json"), "{}\n")

  return root
}

describe("behavior extraction", () => {
  test("extracts callables, branches, returns, throws, anchors, and redacted conditions", async () => {
    const root = await createRepository()
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [ir, error] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(error).toBeNull()
    if (ir === null) throw new Error("analysis unavailable")

    const decide = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#decide"))
    const check = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#check"))
    const run = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#Service.run"))
    expect(decide).toBeDefined()
    expect(check).toBeDefined()
    expect(run).toBeDefined()
    expect(decide?.nodes.some((node) => node.kind === "if")).toBe(true)
    expect(decide?.returns.length).toBeGreaterThanOrEqual(2)
    expect(check?.throws).toHaveLength(1)
    expect(check?.throws[0]?.text).toContain("new Error")
    const condition = check?.nodes.find((node) => node.kind === "if")?.text
    expect(condition?.text).toContain("[REDACTED]")
    expect(condition?.text).not.toContain("super-secret")
    expect(condition?.redacted).toBe(true)
    expect(check?.nodes.some((node) => node.kind === "throw")).toBe(true)
    expect(run?.parameters[0]).toMatchObject({ name: "input", type: "number" })
    expect(run?.nodes.every((node) => node.anchor.filePath === "src/behavior.ts")).toBe(true)
    const anonymous = ir.callables.find(
      (callable) => callable.symbolId === null && callable.filePath === "src/behavior.ts",
    )
    expect(anonymous).toBeDefined()
    expect(ir.behaviors.some((behavior) => behavior.symbolId === anonymous?.id)).toBe(true)
    expect(
      ir.callables.find((callable) => callable.filePath === "src/behavior.test.ts")?.scope,
    ).toBe("test")
    expect(ir.behaviors.map((behavior) => behavior.id)).toEqual(
      [...ir.behaviors.map((behavior) => behavior.id)].sort((left, right) =>
        left.localeCompare(right),
      ),
    )
    const classify = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#classify"))
    expect(classify).toBeDefined()
    expect(
      classify?.nodes.some(
        (node) => node.kind === "declaration" && node.text?.text.includes("result"),
      ),
    ).toBe(true)
    expect(classify?.nodes.some((node) => node.kind === "switch")).toBe(true)
    expect(classify?.nodes.some((node) => node.kind === "break")).toBe(true)
    expect(classify?.nodes.some((node) => node.kind === "continue")).toBe(true)
    expect(
      classify?.nodes.some((node) => node.kind === "loop" && node.text?.text.includes("for (")),
    ).toBe(true)
    expect(
      classify?.nodes.some(
        (node) => node.kind === "catch" && node.text?.text.includes("catch (error)"),
      ),
    ).toBe(true)
    expect(classify?.edges.some((edge) => edge.label === "case 0")).toBe(true)
    expect(classify?.edges.some((edge) => edge.label === "default")).toBe(true)
    const runDecide = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#runDecide"))
    const callNode = runDecide?.nodes.find(
      (node) => node.kind === "call" && node.text?.text.includes("decide"),
    )
    expect(callNode?.calleeId).toContain("#decide")
    const callReturn = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#callDecide"))
    expect(
      callReturn?.nodes.some(
        (node) =>
          node.kind === "call" &&
          node.text?.text.includes("decide") &&
          node.calleeId?.includes("#decide"),
      ),
    ).toBe(true)
    const withDefaults = ir.behaviors.find((behavior) =>
      behavior.symbolId.endsWith("#withDefaults"),
    )
    expect(withDefaults).toBeDefined()
    expect(withDefaults?.parameters[0]).toMatchObject({
      name: "decided",
      type: "string",
      optional: true,
      defaultValue: "decide(0)",
    })
    expect(withDefaults?.parameters[1]).toMatchObject({
      name: "count",
      type: "number",
      optional: true,
      defaultValue: "counterState++",
    })
    expect(
      withDefaults?.nodes.some(
        (node) =>
          node.kind === "call" &&
          node.text?.text.includes("decide") &&
          node.calleeId?.includes("#decide"),
      ),
    ).toBe(true)
    expect(withDefaults?.sideEffects.some((effect) => effect.text.includes("counterState++"))).toBe(
      true,
    )
    const nested = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#nestedContexts"))
    expect(nested).toBeDefined()
    const decideCalls = (nested?.nodes ?? []).filter(
      (node) => node.kind === "call" && node.text?.text.includes("decide"),
    )
    expect(decideCalls.length).toBeGreaterThanOrEqual(4)
    expect(decideCalls.every((node) => node.calleeId?.includes("#decide"))).toBe(true)
    expect(nested?.sideEffects.some((effect) => effect.text.includes("mutable++"))).toBe(true)
    expect(
      nested?.sideEffects.some((effect) => effect.text.includes("mutable = counterState + 1")),
    ).toBe(true)
    expect(
      nested?.nodes.some(
        (node) =>
          node.kind === "call" &&
          node.text?.text.includes("describeValue") &&
          node.calleeId?.includes("#describeValue"),
      ),
    ).toBe(true)
    const announceBehavior = ir.behaviors.find((behavior) =>
      behavior.symbolId.endsWith("#announce"),
    )
    expect(announceBehavior?.dataAccess.length).toBeGreaterThan(0)
    expect(announceBehavior?.dataAccess[0]?.source).toContain("console.log")
    expect(announceBehavior?.dataAccess[0]?.line).toBeGreaterThan(0)
    expect(announceBehavior?.externalCalls).toContain("console.log")
    const earlyBehavior = ir.behaviors.find((behavior) =>
      behavior.symbolId.endsWith("#earlyReturn"),
    )
    expect(earlyBehavior?.nodes.some((node) => node.kind === "return")).toBe(true)
    const shapeArea = ir.behaviors.find((behavior) => behavior.symbolId.endsWith("#Shape.area"))
    expect(shapeArea).toBeDefined()
    expect(shapeArea?.unknowns).toContain("callable body is missing")
    const anonymousArrow = ir.behaviors.find((behavior) => behavior.symbolId === anonymous?.id)
    expect(anonymousArrow?.returns.some((value) => value.text.includes("value + 1"))).toBe(true)
    const behaviorSymbolCounts = new Map<string, number>()
    for (const behavior of ir.behaviors) {
      behaviorSymbolCounts.set(
        behavior.symbolId,
        (behaviorSymbolCounts.get(behavior.symbolId) ?? 0) + 1,
      )
    }
    for (const callable of ir.callables) {
      expect(behaviorSymbolCounts.get(callable.symbolId ?? callable.id)).toBe(1)
    }
    const constructors = ir.callables.filter((callable) => callable.kind === "constructor")
    expect(constructors.length).toBeGreaterThanOrEqual(5)
    for (const callable of constructors) {
      expect(behaviorSymbolCounts.get(callable.symbolId ?? callable.id)).toBe(1)
    }
    const repeatRoot = await createRepository()
    const [repeatScan, repeatScanError] = await new RepositoryScanner().scan(repeatRoot)
    expect(repeatScanError).toBeNull()
    if (repeatScan === null) throw new Error("repeat scan unavailable")
    const [repeatIr, repeatError] = await new TypeScriptAdapter().analyze(
      repeatRoot,
      repeatScan.files,
    )
    expect(repeatError).toBeNull()
    if (repeatIr === null) throw new Error("repeat analysis unavailable")
    expect(repeatIr.behaviors.map((behavior) => behavior.id)).toEqual(
      ir.behaviors.map((behavior) => behavior.id),
    )
    expect(JSON.stringify(repeatIr.behaviors)).toEqual(JSON.stringify(ir.behaviors))
  })

  test("carries behavior contracts into generated spec v8", async () => {
    const root = await createRepository()
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [ir, error] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(error).toBeNull()
    if (ir === null) throw new Error("analysis unavailable")
    const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
    const architecture = await new ConceptualArchitectureBuilder().build({
      projectName: "behavior-fixture",
      root,
      elements: ir.elements,
      relationships: ir.relationships,
      entryPoints: ir.entryPoints,
      flows,
    })
    const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
    expect(configError).toBeNull()
    if (config === null) throw new Error("config unavailable")
    const project: ProjectRecord = {
      id: "PROJ-1",
      name: "behavior-fixture",
      repositoryPath: root,
      analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
      createdAt: "2026-01-01T00:00:00.000Z",
    }
    const snapshot: SnapshotRecord = {
      id: "SNAP-1",
      projectId: project.id,
      runId: "RUN-1",
      commit: "abc",
      dirty: false,
      analyzer: "typescript",
      analyzerVersion: "1",
      schemaVersion: 3,
      ruleVersion: "1",
      promptVersion: "1",
      modelVersion: "none",
      fingerprint: "fixture",
      nodeCount: ir.elements.length,
      edgeCount: ir.relationships.length,
      flowCount: flows.length,
      findingCount: ir.findings.length,
      mapping: null,
      coverage: {
        mapped: [],
        partial: [],
        unmapped: [],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
      createdAt: "2026-01-01T00:00:00.000Z",
    }
    const spec = await new GeneratedSpecBuilder().build({
      root,
      config,
      project,
      snapshot,
      elements: ir.elements,
      relationships: ir.relationships,
      entryPoints: ir.entryPoints,
      files: scan.files.map((file) => ({ path: file.path })),
      flows,
      callables: ir.callables,
      behaviors: ir.behaviors,
      findings: ir.findings,
      boundaries: ir.boundaries,
      lineage: ir.lineage,
      architecture,
      hypotheses: [],
    })
    expect(spec.version).toBe(8)
    expect(spec.behaviors).toHaveLength(ir.behaviors.length)
    const check = spec.behaviors.find((behavior) => behavior.symbol_id.endsWith("#check"))
    expect(check?.nodes.some((node) => node.kind === "if")).toBe(true)
    const condition = check?.nodes.find((node) => node.kind === "if")?.text
    expect(condition?.text).toContain("[REDACTED]")
    expect(condition?.redacted).toBe(true)
    const definitions = spec.contracts.filter((contract) => contract.kind === "type_definition")
    expect(definitions.some((contract) => contract.title === "Type Input")).toBe(true)
    expect(definitions.some((contract) => contract.title === "Type Decision")).toBe(true)
    expect(definitions.some((contract) => contract.title === "Type Mode")).toBe(true)
    const inputDefinition = definitions.find((contract) => contract.title === "Type Input")
    expect(inputDefinition?.surface[0]).toContain("value: number")
    expect(inputDefinition?.surface[0]).toContain("label?: string")
    expect(inputDefinition?.surface[0]).toContain("tags: string[]")
    expect(inputDefinition?.surface[0]).toContain("describe(): string")
    expect(
      definitions.find((contract) => contract.title === "Type Decision")?.surface[0],
    ).toContain('"yes" | "no"')
    const modeDefinition = definitions.find((contract) => contract.title === "Type Mode")
    expect(modeDefinition?.surface[0]).toContain('Fast = "fast"')
    expect(modeDefinition?.surface[0]).toContain('Slow = "slow"')
    const classDefinition = definitions.find((contract) => contract.title === "Type ServerConfig")
    expect(classDefinition?.surface[0]).toContain("export class ServerConfig")
    expect(classDefinition?.surface[0]).toContain("host: string")
    expect(classDefinition?.surface[0]).toContain("port: number")
    expect(classDefinition?.surface[0]).toContain("enabled?: boolean")
    expect(classDefinition?.surface[0]).toContain("constructor(host: string, port: number)")
    expect(classDefinition?.surface[0]).toContain("get address(): string")
    expect(classDefinition?.surface[0]).toContain("set address(value: string)")
    expect(classDefinition?.surface[0]).toContain("describe(): string")
    expect(classDefinition?.surface[0]).not.toContain("this.host = host")
    expect(classDefinition?.surface[0]).not.toContain("return this.address")
    const valueDefinitions = spec.contracts.filter(
      (contract) => contract.kind === "value_definition",
    )
    const settingsDefinition = valueDefinitions.find(
      (contract) => contract.title === "Value serverSettings",
    )
    expect(settingsDefinition?.surface[0]).toContain('host: "localhost"')
    expect(settingsDefinition?.surface[0]).toContain("port: 8080")
    expect(settingsDefinition?.surface[0]).toContain('apiKey: "[REDACTED]"')
    expect(settingsDefinition?.surface[0]).toContain('token: "[REDACTED]"')
    expect(settingsDefinition?.surface[0]).toContain('features: ["search", "review"]')
    expect(settingsDefinition?.surface[0]).toContain("tls: { enabled: true")
    expect(settingsDefinition?.surface[0]).toContain('certPath: "/tmp/cert.pem"')
    expect(settingsDefinition?.surface[0]).not.toContain("super-secret-value")
    expect(settingsDefinition?.surface[0]).not.toContain("plain-token-value")
    expect(settingsDefinition?.surface[0]).toContain('passwords: ["[REDACTED]", "[REDACTED]"]')
    expect(settingsDefinition?.surface[0]).toContain('"secret": "[REDACTED]"')
    expect(settingsDefinition?.surface[0]).not.toContain("password-one")
    expect(settingsDefinition?.surface[0]).not.toContain("password-two")
    expect(settingsDefinition?.surface[0]).not.toContain("quoted-secret-value")
    const schemaContracts = spec.contracts.filter((contract) => contract.kind === "json_schema")
    const serverSchema = schemaContracts.find(
      (contract) => contract.owner === "schemas/server.schema.json",
    )
    expect(serverSchema?.status).toBe("observed")
    expect(serverSchema?.surface).toContain("Server")
    expect(serverSchema?.surface).toContain("https://example.test/server.schema.json")
    expect(serverSchema?.surface).toContain("required: host, port")
    expect(serverSchema?.surface).toContain(
      'property host: type string, required, default: "localhost"',
    )
    expect(serverSchema?.surface).toContain("property port: type integer, required")
    expect(serverSchema?.surface).toContain(
      'property mode: type string, enum: "fast" | "slow", default: "fast"',
    )
    expect(serverSchema?.surface).toContain("property tls.enabled: type boolean, required")
    expect(serverSchema?.surface).toContain("tls required: enabled")
    expect(serverSchema?.surface).toContain("property tls.certPath: type string")
    expect(serverSchema?.surface).toContain("property tags: type array items type string")
    expect(
      serverSchema?.surface.some(
        (entry) => entry.includes("apiKey") && entry.includes("[REDACTED]"),
      ),
    ).toBe(true)
    expect(serverSchema?.surface.join("\n")).not.toContain("schema-secret-value")
    const brokenSchema = schemaContracts.find(
      (contract) => contract.owner === "schemas/broken.schema.json",
    )
    expect(brokenSchema?.status).toBe("unknown")
    expect(brokenSchema?.confidence).toBe("unknown")
    expect(brokenSchema?.unknowns).toContain(
      "unparseable JSON schema for schemas/broken.schema.json",
    )
    const emptySchema = schemaContracts.find(
      (contract) => contract.owner === "schemas/empty.schema.json",
    )
    expect(emptySchema?.status).toBe("unknown")
    expect(emptySchema?.unknowns).toContain("empty JSON schema for schemas/empty.schema.json")
    expect(
      spec.unknowns.some(
        (unknown) => unknown.reason === "unparseable JSON schema for schemas/broken.schema.json",
      ),
    ).toBe(true)
    expect(
      spec.unknowns.some(
        (unknown) => unknown.reason === "empty JSON schema for schemas/empty.schema.json",
      ),
    ).toBe(true)
    expect(spec.flows.every((flow) => flow.paths !== undefined && flow.paths.length > 0)).toBe(true)
    const generatedClassify = spec.behaviors.find((behavior) =>
      behavior.symbol_id.endsWith("#classify"),
    )
    expect(generatedClassify?.nodes.some((node) => node.kind === "switch")).toBe(true)
    expect(generatedClassify?.edges.some((edge) => edge.label === "case 0")).toBe(true)
    expect(generatedClassify).toBeDefined()
    if (generatedClassify === undefined) return
    const outline = BehaviorOutline.text(generatedClassify)
    expect(outline).toContain("classify(")
    expect(outline).toContain("declaration: result")
    expect(outline).toContain("when case 0")
    expect(outline).toContain("catch (error)")
    const runDecideGenerated = spec.behaviors.find((behavior) =>
      behavior.symbol_id.endsWith("#runDecide"),
    )
    expect(JSON.stringify(runDecideGenerated?.nodes)).toContain("callee_id")
    const generatedAnnounce = spec.behaviors.find((behavior) =>
      behavior.symbol_id.endsWith("#announce"),
    )
    expect(generatedAnnounce?.data_access[0]?.source).toContain("console.log")
    expect(generatedAnnounce?.data_access[0]?.line).toBeGreaterThan(0)
    expect(generatedAnnounce?.external_calls).toContain("console.log")
    const generatedWithDefaults = spec.behaviors.find((behavior) =>
      behavior.symbol_id.endsWith("#withDefaults"),
    )
    expect(generatedWithDefaults?.parameters[0]?.default_value).toBe("decide(0)")
    expect(
      generatedWithDefaults?.side_effects.some((effect) => effect.text.includes("counterState++")),
    ).toBe(true)
    const testBehavior = spec.behaviors.find((behavior) => behavior.tests.length > 0)
    expect(testBehavior).toBeDefined()
  }, 30000)
})
