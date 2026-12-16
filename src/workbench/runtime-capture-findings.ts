import type { IrFinding } from "../analysis"
import { SpecFrameworkConfigLoader } from "../config"
import { fail, ok, type Result } from "../core/result"
import {
  RuntimeCaptureStaticIndex,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
  type RuntimeCaptureSource,
} from "../runtime"
import type { AnalysisRuntime } from "./analysis-runtime"
import { RuntimeCaptureFindingArtifacts } from "./runtime-capture-finding-artifacts"
import { RuntimeCaptureStaticIndexFactory } from "./runtime-capture-static-index"

export interface RuntimeCaptureFindingEntry {
  source: RuntimeCaptureSource
  scenario_id: string
  scenario_name: string
  session_id: string
  finding: IrFinding
}

export interface RuntimeCaptureFindingCatalogOptions {
  staticIndex(snapshot: RuntimeCaptureSnapshotRef): RuntimeCaptureStaticIndex | null
}

export class RuntimeCaptureFindingCatalog {
  constructor(
    private readonly root: string,
    private readonly options: RuntimeCaptureFindingCatalogOptions,
  ) {}

  static forAnalysis(root: string, analysis: AnalysisRuntime): RuntimeCaptureFindingCatalog {
    const factory = new RuntimeCaptureStaticIndexFactory(analysis)
    return new RuntimeCaptureFindingCatalog(root, {
      staticIndex: (snapshot) => factory.build(snapshot),
    })
  }

  async list(
    snapshot: RuntimeCaptureSnapshotRef | undefined,
  ): Promise<Result<RuntimeCaptureFindingEntry[], string>> {
    if (snapshot === undefined) return ok([])
    const index = this.options.staticIndex(snapshot)
    if (index === null) return ok([])
    const scenarioResult = await this.scenarios()
    if (scenarioResult[1] !== null) return fail(scenarioResult[1])
    const read = await new RuntimeCaptureFindingArtifacts(this.root).read(
      snapshot,
      scenarioResult[0],
      index,
    )
    if (read[1] !== null) return fail(read[1])
    return ok(this.unique(read[0]))
  }

  private async scenarios(): Promise<Result<Map<string, RuntimeCaptureScenario>, string>> {
    const [config, configError] = await new SpecFrameworkConfigLoader(this.root).load()
    if (configError !== null || config === null) {
      return fail(configError ?? "spec-framework.json configuration is unavailable")
    }
    const scenarios = config.runtime.scenarios.filter(
      (scenario): scenario is RuntimeCaptureScenario => !("coverage" in scenario),
    )
    return ok(new Map(scenarios.map((scenario) => [scenario.id, scenario] as const)))
  }

  private unique(entries: RuntimeCaptureFindingEntry[]): RuntimeCaptureFindingEntry[] {
    const sorted = [...entries].sort((left, right) => {
      if (left.source !== right.source) return left.source === "local" ? -1 : 1
      return `${left.finding.id}\u0000${left.scenario_id}\u0000${left.session_id}`.localeCompare(
        `${right.finding.id}\u0000${right.scenario_id}\u0000${right.session_id}`,
      )
    })
    const seen = new Set<string>()
    return sorted.filter((entry) => {
      if (seen.has(entry.finding.id)) return false
      seen.add(entry.finding.id)
      return true
    })
  }
}
