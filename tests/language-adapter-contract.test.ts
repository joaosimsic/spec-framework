import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import {
  BoundaryAnalyzer,
  IR_VERSION,
  IrIdentity,
  IrValidator,
  LanguageAdapterRegistry,
  LineageAnalyzer,
  RepositoryScanner,
  TypeScriptAdapter,
  TypeScriptAnalysisExecutor,
  type IrBehaviorContract,
  type IrCallable,
  type IrDataAccess,
  type IrElement,
  type IrRelationship,
  type IrSnapshot,
  type IrSourceAnchor,
  type LanguageAdapter,
  type LanguageAnalysisOptions,
} from "../src/analysis"
import type { ScannedFile } from "../src/analysis/types"
import type { AnalysisExecutionRequest } from "../src/jobs/types"
import type { ProjectRecord } from "../src/persistence"

const fixtureRoot = join(import.meta.dir, "fixtures", "repositories", "language-adapter-basic")

const typescriptAdapterContract: LanguageAdapter = new TypeScriptAdapter()

class StubLanguageAdapter implements LanguageAdapter {
  readonly supportedLanguages: readonly string[]
  readonly supportedExtensions: Readonly<Record<string, string>>
  readonly receivedFilePaths: string[] = []

  constructor(
    readonly id: string = "stub",
    readonly version: string = "1",
    supportedLanguages: readonly string[] = ["stub"],
    supportedExtensions: Readonly<Record<string, string>> = { ".stub": "stub" },
  ) {
    this.supportedLanguages = supportedLanguages
    this.supportedExtensions = supportedExtensions
  }

  async analyze(root: string, files: ScannedFile[]): Promise<Result<IrSnapshot, string>> {
    void root
    this.receivedFilePaths.push(...files.map((file) => file.path))
    const elements: IrElement[] = []
    const relationships: IrRelationship[] = []
    const callables: IrCallable[] = []
    const behaviors: IrBehaviorContract[] = []

    for (const file of files) {
      const moduleId = IrIdentity.symbol(file.path, "widget")
      const functionId = IrIdentity.symbol(file.path, "greetWidget")
      const anchor: IrSourceAnchor = {
        filePath: file.path,
        startLine: 1,
        startColumn: 0,
        endLine: 1,
        endColumn: 10,
      }
      const dataAccess: IrDataAccess = {
        kind: "read",
        channel: "filesystem",
        source: "widget-data.txt",
        line: 1,
      }
      elements.push({
        id: moduleId,
        type: "module",
        language: "stub",
        name: "widget",
        qualifiedName: "widget",
        filePath: file.path,
        startLine: 1,
        endLine: 1,
        parentId: null,
        signature: "",
        visibility: "internal",
        exported: false,
        references: [],
        calls: [],
        imports: [],
        inheritance: [],
        dataAccess: [],
        confidence: "inferred",
        provenance: `stub-adapter:${file.path}`,
      })
      elements.push({
        id: functionId,
        type: "function",
        language: "stub",
        name: "greetWidget",
        qualifiedName: "widget.greetWidget",
        filePath: file.path,
        startLine: 1,
        endLine: 1,
        parentId: moduleId,
        signature: "greetWidget(): void",
        visibility: "public",
        exported: true,
        references: [],
        calls: [],
        imports: [],
        inheritance: [],
        dataAccess: [dataAccess],
        confidence: "inferred",
        provenance: `stub-adapter:${file.path}`,
      })
      relationships.push({
        id: IrIdentity.relationship(moduleId, "contains", functionId),
        sourceId: moduleId,
        targetId: functionId,
        type: "contains",
        resolution: "resolved",
        confidence: "inferred",
        provenance: `stub-adapter:${file.path}`,
        resolvedBy: "stub-adapter",
      })
      callables.push({
        id: `CALL-stub-${file.path}#greetWidget`,
        symbolId: functionId,
        ownerId: moduleId,
        name: "greetWidget",
        qualifiedName: "widget.greetWidget",
        kind: "function",
        scope: "production",
        filePath: file.path,
        startLine: 1,
        startColumn: 0,
        endLine: 1,
        endColumn: 10,
      })
      const behaviorId = `BEH-stub-${file.path}#greetWidget`
      const entryNodeId = `${behaviorId}-entry`
      const exitNodeId = `${behaviorId}-exit`
      behaviors.push({
        id: behaviorId,
        symbolId: functionId,
        ownerId: moduleId,
        entryPointIds: [],
        parameters: [],
        returns: [],
        throws: [],
        sideEffects: [],
        dataAccess: [dataAccess],
        externalCalls: [],
        nodes: [
          { id: entryNodeId, kind: "entry", text: null, anchor },
          { id: exitNodeId, kind: "exit", text: null, anchor },
        ],
        edges: [{ sourceId: entryNodeId, targetId: exitNodeId, label: null }],
        tests: [],
        unknowns: [],
        confidence: "inferred",
        evidence: [anchor],
      })
    }

    return ok({
      version: IR_VERSION,
      elements,
      relationships,
      entryPoints: [],
      findings: [],
      callables,
      behaviors,
      boundaries: { endpoints: [], crossings: [] },
      lineage: { nodes: [], paths: [] },
    })
  }
}

class RecordingTypeScriptAdapter implements LanguageAdapter {
  private readonly delegate = new TypeScriptAdapter()
  readonly receivedFilePaths: string[] = []

  get id(): string {
    return this.delegate.id
  }

  get version(): string {
    return this.delegate.version
  }

  get supportedLanguages(): readonly string[] {
    return this.delegate.supportedLanguages
  }

  get supportedExtensions(): Readonly<Record<string, string>> {
    return this.delegate.supportedExtensions
  }

  async analyze(
    root: string,
    files: ScannedFile[],
    options?: LanguageAnalysisOptions,
  ): Promise<Result<IrSnapshot, string>> {
    this.receivedFilePaths.push(...files.map((file) => file.path))

    return this.delegate.analyze(root, files, options)
  }
}

function executionRequest(): AnalysisExecutionRequest {
  const project: ProjectRecord = {
    id: "PROJ-language-adapter-contract",
    name: "language-adapter-basic",
    repositoryPath: fixtureRoot,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: true, flowAnalysis: true },
    createdAt: "2026-12-17T00:00:00.000Z",
  }

  return { project, signal: new AbortController().signal, report: () => undefined }
}

describe("language adapter contract", () => {
  test("TypeScript adapter satisfies the shared contract and default registry claims", async () => {
    expect(typescriptAdapterContract.id).toBe("typescript")
    expect(typescriptAdapterContract.supportedLanguages).toEqual(["typescript", "javascript"])
    expect(typescriptAdapterContract.supportedExtensions[".ts"]).toBe("typescript")
    expect(typescriptAdapterContract.supportedExtensions[".tsx"]).toBe("typescript")
    expect(typescriptAdapterContract.supportedExtensions[".mts"]).toBe("typescript")
    expect(typescriptAdapterContract.supportedExtensions[".cts"]).toBe("typescript")
    expect(typescriptAdapterContract.supportedExtensions[".js"]).toBe("javascript")
    expect(typescriptAdapterContract.supportedExtensions[".jsx"]).toBe("javascript")
    expect(typescriptAdapterContract.supportedExtensions[".mjs"]).toBe("javascript")
    expect(typescriptAdapterContract.supportedExtensions[".cjs"]).toBe("javascript")

    const [registry, registryError] = LanguageAdapterRegistry.createDefault()
    expect(registryError).toBeNull()
    if (registry === null) throw new Error("default registry unavailable")
    expect(registry.adapterForLanguage("typescript")?.id).toBe("typescript")
    expect(registry.adapterForLanguage("JAVASCRIPT")?.id).toBe("typescript")
    expect(registry.languageForExtension(".ts")).toBe("typescript")
    expect(registry.languageForExtension(".js")).toBe("javascript")
    expect(registry.languageForExtension("tsx")).toBe("typescript")
    expect(registry.adapterForExtension(".cjs")?.id).toBe("typescript")
    expect(registry.adapterForLanguage("python")).toBeNull()

    const [, duplicateLanguageError] = registry.register(
      new StubLanguageAdapter("stub-claiming-typescript", "1", ["typescript"], {
        ".claimed": "typescript",
      }),
    )
    expect(duplicateLanguageError).not.toBeNull()

    const [registeredRegistry, registerError] = LanguageAdapterRegistry.create([
      new TypeScriptAdapter(),
    ])
    expect(registerError).toBeNull()
    if (registeredRegistry === null) throw new Error("registry unavailable")
    const [, duplicateIdError] = registeredRegistry.register(new TypeScriptAdapter())
    expect(duplicateIdError).toContain("already registered")
    const [, duplicateExtensionError] = registeredRegistry.register(
      new StubLanguageAdapter("stub-claiming-extension", "1", ["stub-claimed"], {
        ".ts": "stub-claimed",
      }),
    )
    expect(duplicateExtensionError).toContain("already claimed")
  })

  test("scanner derives languages from the registered adapters", async () => {
    const [defaultScan, defaultScanError] = await new RepositoryScanner().scan(fixtureRoot)
    expect(defaultScanError).toBeNull()
    if (defaultScan === null) throw new Error("scan unavailable")
    const defaultPaths = defaultScan.files.map((file) => file.path)
    expect(defaultPaths).toContain("src/reader.ts")
    expect(defaultScan.files.find((file) => file.path === "src/reader.ts")?.language).toBe(
      "typescript",
    )
    expect(
      defaultScan.files.find((file) => file.path === "schemas/widget.schema.json")?.language,
    ).toBe("json")
    expect(defaultPaths).not.toContain("src/widget.stub")
    expect(defaultPaths).not.toContain("src/notes.py")

    const stubAdapter = new StubLanguageAdapter()
    const [registry, registryError] = LanguageAdapterRegistry.create([
      new TypeScriptAdapter(),
      stubAdapter,
    ])
    expect(registryError).toBeNull()
    if (registry === null) throw new Error("registry unavailable")
    const [scan, scanError] = await new RepositoryScanner({ registry }).scan(fixtureRoot)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    expect(scan.files.find((file) => file.path === "src/widget.stub")?.language).toBe("stub")
    expect(scan.files.map((file) => file.path)).not.toContain("src/notes.py")
    const stubFile = scan.files.find((file) => file.path === "src/widget.stub")
    if (stubFile === undefined) throw new Error("stub file unscanned")
    expect(registry.adapterForFile(stubFile)?.id).toBe("stub")
  })

  test("stub adapter snapshot validates and flows through boundary and lineage analysis", async () => {
    const stubAdapter = new StubLanguageAdapter()
    const contractAdapter: LanguageAdapter = stubAdapter
    const [registry, registryError] = LanguageAdapterRegistry.create([contractAdapter])
    expect(registryError).toBeNull()
    if (registry === null) throw new Error("registry unavailable")
    const [scan, scanError] = await new RepositoryScanner({ registry }).scan(fixtureRoot)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const stubFiles = scan.files.filter((file) => file.language === "stub")
    expect(stubFiles.map((file) => file.path)).toEqual(["src/widget.stub"])

    const [snapshot, snapshotError] = await stubAdapter.analyze(fixtureRoot, stubFiles)
    expect(snapshotError).toBeNull()
    if (snapshot === null) throw new Error("stub snapshot unavailable")
    const [validated, validationError] = IrValidator.validate(snapshot)
    expect(validationError).toBeNull()
    if (validated === null) throw new Error("stub snapshot invalid")

    const boundaries = BoundaryAnalyzer.analyze(validated.elements)
    const stubFunctionId = IrIdentity.symbol("src/widget.stub", "greetWidget")
    expect(
      boundaries.crossings.some((crossing) => crossing.owner.implementationId === stubFunctionId),
    ).toBe(true)
    const lineage = LineageAnalyzer.analyze(
      validated.elements,
      validated.relationships,
      validated.entryPoints,
      validated.behaviors,
      boundaries,
    )
    const [downstream, downstreamError] = IrValidator.validate({
      ...validated,
      boundaries,
      lineage,
    })
    expect(downstreamError).toBeNull()
    expect(downstream?.boundaries.crossings.length).toBe(boundaries.crossings.length)
  })

  test("executor dispatches by registered language and merges deterministically", async () => {
    const recordingAdapter = new RecordingTypeScriptAdapter()
    const stubAdapter = new StubLanguageAdapter()
    const executor = new TypeScriptAnalysisExecutor({
      adapters: [recordingAdapter, stubAdapter],
    })
    const [result, resultError] = await executor.execute(executionRequest())
    expect(resultError).toBeNull()
    if (result === null) throw new Error("executor result unavailable")

    expect(recordingAdapter.receivedFilePaths).toEqual(["src/reader.ts"])
    expect(stubAdapter.receivedFilePaths).toEqual(["src/widget.stub"])
    expect(result.analyzer).toBe("stub+typescript")
    expect(result.analyzerVersion).toBe("1+2")
    const stubFunctionId = IrIdentity.symbol("src/widget.stub", "greetWidget")
    expect(result.nodes.some((element) => element.id === stubFunctionId)).toBe(true)
    expect(result.nodes.some((element) => element.language === "typescript")).toBe(true)
    expect(
      result.boundaries.crossings.some(
        (crossing) => crossing.owner.implementationId === stubFunctionId,
      ),
    ).toBe(true)
    expect(result.files.map((file) => file.path)).toContain("schemas/widget.schema.json")
    expect(result.files.map((file) => file.path)).not.toContain("src/notes.py")

    const elementIds = result.nodes.map((element) => element.id)
    expect(elementIds).toEqual([...elementIds].sort((left, right) => left.localeCompare(right)))
    const mergedSnapshot: IrSnapshot = {
      version: IR_VERSION,
      elements: result.nodes,
      relationships: result.edges,
      entryPoints: result.entryPoints,
      findings: result.findings,
      callables: result.callables,
      behaviors: result.behaviors,
      boundaries: result.boundaries,
      lineage: result.lineage,
    }
    const [validatedMerged, mergedValidationError] = IrValidator.validate(mergedSnapshot)
    expect(mergedValidationError).toBeNull()
    expect(validatedMerged?.elements.length).toBe(result.nodes.length)

    const secondStubAdapter = new StubLanguageAdapter()
    const secondExecutor = new TypeScriptAnalysisExecutor({
      adapters: [new RecordingTypeScriptAdapter(), secondStubAdapter],
    })
    const [secondResult, secondError] = await secondExecutor.execute(executionRequest())
    expect(secondError).toBeNull()
    if (secondResult === null) throw new Error("second executor result unavailable")
    expect(JSON.stringify(secondResult.nodes)).toBe(JSON.stringify(result.nodes))
    expect(JSON.stringify(secondResult.boundaries)).toBe(JSON.stringify(result.boundaries))
    expect(JSON.stringify(secondResult.lineage)).toBe(JSON.stringify(result.lineage))
  })

  test("TypeScript-only executor output matches the direct adapter output", async () => {
    const executor = new TypeScriptAnalysisExecutor()
    const [result, resultError] = await executor.execute(executionRequest())
    expect(resultError).toBeNull()
    if (result === null) throw new Error("executor result unavailable")
    expect(result.analyzer).toBe("typescript")
    expect(result.analyzerVersion).toBe("2")

    const [scan, scanError] = await new RepositoryScanner().scan(fixtureRoot)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const typeScriptFiles = scan.files.filter(
      (file) => file.language === "typescript" || file.language === "javascript",
    )
    const [direct, directError] = await typescriptAdapterContract.analyze(
      fixtureRoot,
      typeScriptFiles,
    )
    expect(directError).toBeNull()
    if (direct === null) throw new Error("direct snapshot unavailable")
    expect(JSON.stringify(result.nodes)).toBe(JSON.stringify(direct.elements))
    expect(JSON.stringify(result.edges)).toBe(JSON.stringify(direct.relationships))
    expect(JSON.stringify(result.entryPoints)).toBe(JSON.stringify(direct.entryPoints))
    expect(JSON.stringify(result.callables)).toBe(JSON.stringify(direct.callables))
    expect(JSON.stringify(result.behaviors)).toBe(JSON.stringify(direct.behaviors))
    expect(JSON.stringify(result.boundaries)).toBe(JSON.stringify(direct.boundaries))
    expect(JSON.stringify(result.lineage)).toBe(JSON.stringify(direct.lineage))
  })

  test("unregistered language files are never sent to any adapter", async () => {
    const stubAdapter = new StubLanguageAdapter()
    const recordingAdapter = new RecordingTypeScriptAdapter()
    const executor = new TypeScriptAnalysisExecutor({
      adapters: [stubAdapter, recordingAdapter],
    })
    const [result, resultError] = await executor.execute(executionRequest())
    expect(resultError).toBeNull()
    if (result === null) throw new Error("executor result unavailable")

    const receivedFilePaths = [
      ...recordingAdapter.receivedFilePaths,
      ...stubAdapter.receivedFilePaths,
    ]
    expect(receivedFilePaths).not.toContain("src/notes.py")
    expect(receivedFilePaths).not.toContain("schemas/widget.schema.json")
    expect(recordingAdapter.receivedFilePaths).not.toContain("src/widget.stub")
    expect(stubAdapter.receivedFilePaths).not.toContain("src/reader.ts")
  })
})
