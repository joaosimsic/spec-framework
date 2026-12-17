import { basename, join } from "node:path"
import { attempt, attemptAsync, fail, ok, type Result } from "../core/result"
import { RuntimeCaptureScenarioValidator } from "../runtime/capture-scenario-validator"
import type { RuntimeScenarioConfig } from "../runtime/types"
import { DEFAULT_LINEAGE_SCALE_LIMITS, type LineageScaleLimits } from "../analysis/lineage-types"

export type { RuntimeScenarioConfig } from "../runtime/types"

export const SPEC_FRAMEWORK_CONFIG_VERSION = 2

export interface EntryPointOverride {
  kind: string
  path: string
  name?: string
}

export interface AnalysisConfig {
  roots: string[]
  exclude: string[]
  entryPoints: {
    include: EntryPointOverride[]
    exclude: Array<{ path: string }>
  }
  flowAnalysis: boolean
  lineageLimits: LineageScaleLimits
}

export interface CheckConfig {
  id: string
  command: string[]
  workingDirectory: string
  timeoutMs: number
  kind: "build" | "typecheck" | "test" | "external"
}

export interface SpecFrameworkConfig {
  version: typeof SPEC_FRAMEWORK_CONFIG_VERSION
  project: { name: string }
  analysis: AnalysisConfig
  diagnostics: Record<string, unknown>
  checks: CheckConfig[]
  runtime: { scenarios: RuntimeScenarioConfig[] }
  ai: { provider: "local" | "remote" } | null
}

export class SpecFrameworkConfigLoader {
  constructor(private readonly root: string) {}

  async load(): Promise<Result<SpecFrameworkConfig, string>> {
    const path = join(this.root, "spec-framework.json")
    const [text, readError] = await attemptAsync(async () => {
      const file = Bun.file(path)
      return (await file.exists()) ? file.text() : ""
    })
    if (readError !== null || text === null)
      return fail(readError ?? "cannot read spec-framework.json")
    if (text.trim() === "") return ok(this.defaults())

    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null || parsed === null)
      return fail(parseError ?? "invalid spec-framework.json")
    if (typeof parsed !== "object" || Array.isArray(parsed))
      return fail("spec-framework.json must be an object")
    const record = parsed as Record<string, unknown>
    if (record["version"] !== SPEC_FRAMEWORK_CONFIG_VERSION) {
      return fail("unsupported spec-framework.json version")
    }
    const runtime = this.runtime(record["runtime"])
    if (runtime[1] !== null) return fail(runtime[1])

    return ok({
      version: SPEC_FRAMEWORK_CONFIG_VERSION,
      project: this.project(record["project"]),
      analysis: this.analysis(record["analysis"]),
      diagnostics: this.record(record["diagnostics"]),
      checks: this.checks(record["checks"]),
      runtime: runtime[0],
      ai: this.ai(record["ai"]),
    })
  }

  private defaults(): SpecFrameworkConfig {
    return {
      version: SPEC_FRAMEWORK_CONFIG_VERSION,
      project: { name: basename(this.root) },
      analysis: {
        roots: ["."],
        exclude: [],
        entryPoints: { include: [], exclude: [] },
        flowAnalysis: true,
        lineageLimits: { ...DEFAULT_LINEAGE_SCALE_LIMITS },
      },
      diagnostics: {},
      checks: [],
      runtime: { scenarios: [] },
      ai: null,
    }
  }

  private project(value: unknown): { name: string } {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { name: basename(this.root) }
    }
    const name = (value as Record<string, unknown>)["name"]

    return {
      name: typeof name === "string" && name.trim() !== "" ? name.trim() : basename(this.root),
    }
  }

  private analysis(value: unknown): AnalysisConfig {
    const record = this.record(value)
    const analysis = this.record(record["analysis"] ?? record)
    const roots = this.strings(analysis["roots"])
    const exclude = this.strings(analysis["exclude"])
    const entries = this.record(analysis["entry_points"] ?? analysis["entryPoints"])
    const include = this.entryEntries(entries["include"])
    const omitted = this.entryEntries(entries["exclude"]).map((entry) => ({ path: entry.path }))
    const flowAnalysis = analysis["flow_analysis"] ?? analysis["flowAnalysis"]
    const lineage = this.record(analysis["lineage"])

    return {
      roots: roots.length === 0 ? ["."] : roots,
      exclude,
      entryPoints: { include, exclude: omitted },
      flowAnalysis: typeof flowAnalysis === "boolean" ? flowAnalysis : true,
      lineageLimits: this.lineageLimits(lineage),
    }
  }

  private lineageLimits(value: Record<string, unknown>): LineageScaleLimits {
    return {
      maxExpansionsPerEntry: this.positiveInteger(
        value["max_expansions_per_entry"],
        DEFAULT_LINEAGE_SCALE_LIMITS.maxExpansionsPerEntry,
      ),
      maxPathsPerEntry: this.positiveInteger(
        value["max_paths_per_entry"],
        DEFAULT_LINEAGE_SCALE_LIMITS.maxPathsPerEntry,
      ),
      maxStepsPerPath: this.positiveInteger(
        value["max_steps_per_path"],
        DEFAULT_LINEAGE_SCALE_LIMITS.maxStepsPerPath,
      ),
      maxPathsTotal: this.positiveInteger(
        value["max_paths_total"],
        DEFAULT_LINEAGE_SCALE_LIMITS.maxPathsTotal,
      ),
    }
  }

  private positiveInteger(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback
  }

  private checks(value: unknown): CheckConfig[] {
    if (!Array.isArray(value)) return []

    return value.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return []
      const record = entry as Record<string, unknown>
      const id = record["id"]
      const command = record["command"]
      if (
        typeof id !== "string" ||
        !Array.isArray(command) ||
        !command.every((item) => typeof item === "string")
      ) {
        return []
      }
      if (command.length === 0) return []
      const kind = record["kind"]
      return [
        {
          id,
          command,
          workingDirectory:
            typeof record["workingDirectory"] === "string" ? record["workingDirectory"] : ".",
          timeoutMs: typeof record["timeoutMs"] === "number" ? record["timeoutMs"] : 120000,
          kind:
            kind === "build" || kind === "typecheck" || kind === "test" || kind === "external"
              ? kind
              : "external",
        },
      ]
    })
  }

  private runtime(value: unknown): Result<{ scenarios: RuntimeScenarioConfig[] }, string> {
    const record = this.record(value)
    const scenarios = Array.isArray(record["scenarios"]) ? record["scenarios"] : []
    const parsed: RuntimeScenarioConfig[] = []
    for (const entry of scenarios) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        return fail("runtime scenario must be an object")
      }
      const scenario = entry as Record<string, unknown>
      if ("coverage" in scenario) {
        if ("kind" in scenario)
          return fail("runtime scenario cannot mix coverage and capture fields")
        const coverage = this.coverageScenario(scenario)
        if (coverage[1] !== null) return fail(coverage[1])
        parsed.push(coverage[0])
        continue
      }
      const capture = new RuntimeCaptureScenarioValidator().structure(scenario)
      if (capture[1] !== null) return fail(capture[1])
      parsed.push(capture[0])
    }
    if (new Set(parsed.map((scenario) => scenario.id)).size !== parsed.length) {
      return fail("runtime scenario ids must be unique")
    }
    return ok({ scenarios: parsed })
  }

  private coverageScenario(
    scenario: Record<string, unknown>,
  ): Result<{ id: string; coverage: string }, string> {
    const id = scenario["id"]
    const coverage = scenario["coverage"]
    if (typeof id !== "string" || id.trim() === "") {
      return fail("runtime scenario has invalid id")
    }
    if (typeof coverage !== "string" || coverage.trim() === "") {
      return fail("runtime coverage scenario has no coverage path")
    }
    return ok({ id: id.trim(), coverage: coverage.trim() })
  }

  private ai(value: unknown): SpecFrameworkConfig["ai"] {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null
    const provider = (value as Record<string, unknown>)["provider"]

    return provider === "local" || provider === "remote" ? { provider } : null
  }

  private entryEntries(value: unknown): EntryPointOverride[] {
    if (!Array.isArray(value)) return []
    return value.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return []
      const record = entry as Record<string, unknown>
      if (typeof record["path"] !== "string") return []
      return [
        {
          kind: typeof record["kind"] === "string" ? record["kind"] : "cli",
          path: record["path"],
          ...(typeof record["name"] === "string" && record["name"].trim() !== ""
            ? { name: record["name"].trim() }
            : {}),
        },
      ]
    })
  }

  private strings(value: unknown): string[] {
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : []
  }

  private record(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
  }
}
