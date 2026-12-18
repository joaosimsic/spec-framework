import { fail, ok, type Result } from "../core/result"
import { SpecFrameworkConfigLoader } from "../config"
import type {
  AnalysisExecutionRequest,
  AnalysisExecutionResult,
  AnalysisExecutor,
} from "../jobs/types"
import { BoundaryAnalyzer } from "./boundary-analyzer"
import { IR_VERSION, type IrSnapshot } from "./ir"
import { IrValidator } from "./ir-validator"
import type { LanguageAdapter } from "./language-adapter"
import { LanguageAdapterRegistry } from "./language-adapter-registry"
import { LineageAnalyzer } from "./lineage-analyzer"
import type { LineageScaleLimits } from "./lineage-types"
import { RepositoryScanner } from "./scanner"
import { FlowAnalyzer } from "../flows/analyzer"
import { GitStateReader } from "./git-state"

export interface TypeScriptExecutorOptions {
  exclusions?: string[]
  adapters?: readonly LanguageAdapter[]
  registry?: LanguageAdapterRegistry
}

interface AdapterAnalysis {
  adapter: LanguageAdapter
  snapshot: IrSnapshot
}

export class TypeScriptAnalysisExecutor implements AnalysisExecutor {
  private readonly git = new GitStateReader()
  private readonly registry: LanguageAdapterRegistry | null
  private readonly registrationError: string | null
  private readonly scanner: RepositoryScanner

  constructor(options: TypeScriptExecutorOptions = {}) {
    const [registry, registryError] = LanguageAdapterRegistry.fromOptions(options)
    this.registrationError = registryError
    this.registry = registry
    this.scanner = new RepositoryScanner({
      exclusions: options.exclusions,
      ...(registry === null ? {} : { registry }),
    })
  }

  async execute(
    request: AnalysisExecutionRequest,
  ): Promise<Result<AnalysisExecutionResult, string>> {
    if (this.registrationError !== null) return fail(this.registrationError)
    if (this.registry === null) return fail("language adapter registry unavailable")
    if (this.registry.adapters().length === 0) return fail("no language adapter registered")

    request.report({ phase: "git", progress: 0.05, message: "reading repository state" })
    const [state, stateError] = this.git.read(request.project.repositoryPath)
    if (stateError !== null) return fail(stateError)
    if (state === null) return fail("repository state unavailable")

    request.report({ phase: "scan", progress: 0.15, message: "scanning source files" })
    const [scan, scanError] = await this.scanner.scan(request.project.repositoryPath)
    if (scanError !== null) return fail(scanError)
    if (scan === null) return fail("scanner returned no result")
    if (request.signal.aborted) return fail("analysis cancelled")

    const [config, configError] = await new SpecFrameworkConfigLoader(
      request.project.repositoryPath,
    ).load()
    if (configError !== null || config === null) {
      return fail(configError ?? "spec-framework.json unavailable")
    }

    const analyses: AdapterAnalysis[] = []
    for (const adapter of this.registry.adapters()) {
      const adapterFiles = scan.files.filter((file) =>
        adapter.supportedLanguages.some(
          (supportedLanguage) =>
            supportedLanguage.trim().toLowerCase() === file.language.trim().toLowerCase(),
        ),
      )
      if (adapterFiles.length === 0) continue
      if (request.signal.aborted) return fail("analysis cancelled")

      request.report({
        phase: "analysis",
        progress: 0.35,
        message: `analyzing ${adapterFiles.length} ${adapter.id} source files`,
      })
      const [snapshot, snapshotError] = await adapter.analyze(
        request.project.repositoryPath,
        adapterFiles,
        {
          entryPoints: config.analysis.entryPoints,
          lineageLimits: config.analysis.lineageLimits,
        },
      )
      if (snapshotError !== null || snapshot === null) {
        return fail(snapshotError ?? `${adapter.id} analysis failed`)
      }
      const [validatedSnapshot, validationError] = IrValidator.validate(snapshot)
      if (validationError !== null || validatedSnapshot === null) {
        return fail(validationError ?? `${adapter.id} analysis produced invalid IR`)
      }
      analyses.push({ adapter, snapshot: validatedSnapshot })
    }
    if (request.signal.aborted) return fail("analysis cancelled")

    const [merged, mergeError] = this.mergeAnalyses(
      analyses.map((analysis) => analysis.snapshot),
      config.analysis.lineageLimits,
    )
    if (mergeError !== null || merged === null) {
      return fail(mergeError ?? "language adapter results could not be merged")
    }

    const contributingAdapters =
      analyses.length > 0 ? analyses.map((analysis) => analysis.adapter) : this.registry.adapters()
    const flows = config.analysis.flowAnalysis
      ? new FlowAnalyzer().analyze(merged.elements, merged.relationships, merged.entryPoints)
      : []
    request.report({ phase: "resolve", progress: 0.95, message: "resolving relationships" })

    return ok({
      commit: state.commit,
      dirty: !state.clean,
      analyzer: contributingAdapters.map((adapter) => adapter.id).join("+"),
      analyzerVersion: contributingAdapters.map((adapter) => adapter.version).join("+"),
      ruleVersion: "1",
      promptVersion: "1",
      modelVersion: "none",
      files: scan.files,
      nodes: merged.elements,
      edges: merged.relationships,
      entryPoints: merged.entryPoints,
      flows,
      callables: merged.callables,
      behaviors: merged.behaviors,
      findings: merged.findings,
      boundaries: merged.boundaries,
      lineage: merged.lineage,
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
    })
  }

  private mergeAnalyses(
    snapshots: IrSnapshot[],
    lineageLimits: LineageScaleLimits,
  ): Result<IrSnapshot, string> {
    const elements = snapshots
      .flatMap((snapshot) => snapshot.elements)
      .sort((left, right) => left.id.localeCompare(right.id))
    const relationships = snapshots
      .flatMap((snapshot) => snapshot.relationships)
      .sort((left, right) => left.id.localeCompare(right.id))
    const entryPoints = snapshots
      .flatMap((snapshot) => snapshot.entryPoints)
      .sort((left, right) => left.id.localeCompare(right.id))
    const findings = snapshots
      .flatMap((snapshot) => snapshot.findings)
      .sort((left, right) => left.id.localeCompare(right.id))
    const callables = snapshots
      .flatMap((snapshot) => snapshot.callables)
      .sort(
        (left, right) =>
          left.filePath.localeCompare(right.filePath) ||
          left.startLine - right.startLine ||
          left.startColumn - right.startColumn ||
          left.id.localeCompare(right.id),
      )
    const behaviors = snapshots
      .flatMap((snapshot) => snapshot.behaviors)
      .sort((left, right) => left.id.localeCompare(right.id))
    const boundaries = BoundaryAnalyzer.analyze(elements)
    const lineage = LineageAnalyzer.analyze(
      elements,
      relationships,
      entryPoints,
      behaviors,
      boundaries,
      lineageLimits,
    )

    return IrValidator.validate({
      version: IR_VERSION,
      elements,
      relationships,
      entryPoints,
      findings,
      callables,
      behaviors,
      boundaries,
      lineage,
    })
  }
}
