import { fail, ok, type Result } from "../../../core/result"
import { BoundaryAnalyzer } from "../../boundary-analyzer"
import { LineageAnalyzer } from "../../lineage-analyzer"
import { IR_VERSION, type IrSnapshot } from "../../ir"
import { IrValidator } from "../../ir-validator"
import { DEFAULT_LINEAGE_SCALE_LIMITS } from "../../lineage-types"
import type { LanguageAdapter, LanguageAnalysisOptions } from "../../language-adapter"
import type { ScannedFile } from "../../types"
import { TypeScriptCallableCensus } from "./callables"
import { ElementIndex } from "./element-index"
import { TypeScriptBehaviorExtractor } from "./behavior"
import { TypeScriptEdgeExtractor } from "./edges"
import { TypeScriptEntryPointExtractor } from "./entry-points"
import { TypeScriptProgramBuilder } from "./program"
import { TypeScriptElementExtractor } from "./symbols"

export class TypeScriptAdapter implements LanguageAdapter {
  readonly id = "typescript"
  readonly version = "2"
  readonly supportedLanguages: readonly string[] = ["typescript", "javascript"]
  readonly supportedExtensions: Readonly<Record<string, string>> = {
    ".ts": "typescript",
    ".tsx": "typescript",
    ".mts": "typescript",
    ".cts": "typescript",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
  }

  async analyze(
    root: string,
    files: ScannedFile[],
    options: LanguageAnalysisOptions = {},
  ): Promise<Result<IrSnapshot, string>> {
    const entryPointOptions = options.entryPoints ?? { include: [], exclude: [] }
    const lineageLimits = options.lineageLimits ?? DEFAULT_LINEAGE_SCALE_LIMITS
    if (files.length === 0) {
      return ok({
        version: IR_VERSION,
        elements: [],
        relationships: [],
        entryPoints: [],
        findings: [],
        callables: [],
        behaviors: [],
        boundaries: { endpoints: [], crossings: [] },
        lineage: { nodes: [], paths: [] },
      })
    }

    const [typeScript, programError] = new TypeScriptProgramBuilder().build(root, files)
    if (programError !== null || typeScript === null) {
      return fail(programError ?? "TypeScript program unavailable")
    }

    const index = new ElementIndex()
    const elements = []
    for (const file of files) {
      const sourceFile = typeScript.program.getSourceFile(file.absolutePath)
      if (sourceFile === undefined) continue
      const extracted = new TypeScriptElementExtractor(typeScript.checker).extract(sourceFile, file)
      elements.push(...extracted.elements)
      for (const span of extracted.index.all()) index.add(span)
    }

    const callables = TypeScriptCallableCensus.collect(typeScript, files, elements)
    const edges = new TypeScriptEdgeExtractor(typeScript, files, elements, index).extract()
    const [entryPoints, entryError] = await new TypeScriptEntryPointExtractor(
      root,
      typeScript,
      files,
      elements,
      index,
      entryPointOptions,
    ).extract()
    if (entryError !== null || entryPoints === null) {
      return fail(entryError ?? "entry points unavailable")
    }
    const behaviors = new TypeScriptBehaviorExtractor(
      typeScript,
      files,
      elements,
      callables,
      index,
      entryPoints,
    ).extract()

    const sortedElements = elements.sort((left, right) => left.id.localeCompare(right.id))
    const boundaries = BoundaryAnalyzer.analyze(sortedElements)
    const lineage = LineageAnalyzer.analyze(
      sortedElements,
      edges.relationships,
      entryPoints,
      behaviors,
      boundaries,
      lineageLimits,
    )

    return IrValidator.validate({
      version: IR_VERSION,
      elements: sortedElements,
      relationships: edges.relationships,
      entryPoints,
      findings: edges.findings,
      callables,
      behaviors,
      boundaries,
      lineage,
    })
  }
}
