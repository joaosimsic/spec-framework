import type { Result } from "../core/result"
import type { IrSnapshot } from "./ir"
import type { LineageScaleLimits } from "./lineage-types"
import type { ScannedFile } from "./types"

export interface LanguageEntryPointOverride {
  kind: string
  path: string
  name?: string
}

export interface LanguageEntryPointOptions {
  include: LanguageEntryPointOverride[]
  exclude: Array<{ path: string }>
}

export interface LanguageAnalysisOptions {
  entryPoints?: LanguageEntryPointOptions
  lineageLimits?: LineageScaleLimits
}

export interface LanguageAdapter {
  readonly id: string
  readonly version: string
  readonly supportedLanguages: readonly string[]
  readonly supportedExtensions: Readonly<Record<string, string>>
  analyze(
    root: string,
    files: ScannedFile[],
    options?: LanguageAnalysisOptions,
  ): Promise<Result<IrSnapshot, string>>
}
