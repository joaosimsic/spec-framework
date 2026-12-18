import { CanonicalJson } from "../core/canonical-json"
import { fail, ok, type Result } from "../core/result"
import { EvidenceLabels, EvidenceLabelSummaryFactory } from "../evidence"
import { AnalysisRuntime } from "../workbench/analysis-runtime"
import { RuntimeCaptureFindingCatalog } from "../workbench/runtime-capture-findings"
import { BehaviorOutline } from "../comprehension"
import {
  RuntimeCaptureStore,
  type RuntimeCaptureCatalogEntry,
  type RuntimeCaptureSnapshotRef,
} from "../runtime"
import type { GeneratedConceptualElement, GeneratedSpec } from "../spec"
import type { InterpretationRunDetails, VerificationRunDetails } from "../persistence"

export interface GeneratedQueryOptions {
  json?: boolean
  kind?: string
  name?: string
  section?: string
}

export interface GeneratedQueryRun {
  output: string
  code: number
}

export class GeneratedQuery {
  constructor(private readonly target: string) {}

  async run(options: GeneratedQueryOptions = {}): Promise<Result<GeneratedQueryRun, string>> {
    const [runtime, runtimeError] = await AnalysisRuntime.create(this.target)
    if (runtimeError !== null || runtime === null)
      return fail(runtimeError ?? "analysis runtime unavailable")
    const project = runtime.currentProject()
    const spec = project === null ? null : runtime.spec(project)
    const verification = project === null ? null : runtime.latestVerification(project)
    const interpretations = project === null ? null : runtime.latestInterpretation(project)
    if (spec === null) {
      runtime.close()
      return ok({ output: CanonicalJson.indent({ error: "no generated spec" }), code: 1 })
    }
    if (options.section !== undefined) {
      const section = await this.section(
        spec,
        options.section,
        verification,
        interpretations,
        options.name,
        runtime,
      )
      runtime.close()
      if (section[1] !== null) return fail(section[1])
      if (section[0] === null) return fail(`unknown generated section: ${options.section}`)

      return ok({
        output: CanonicalJson.indent(section[0]),
        code: 0,
      })
    }
    const elements = this.elements(spec, options)
    runtime.close()
    if (options.json) return ok({ output: CanonicalJson.indent(elements), code: 0 })

    return ok({ output: elements.map((element) => this.line(element)).join("\n"), code: 0 })
  }

  private elements(
    spec: GeneratedSpec,
    options: GeneratedQueryOptions,
  ): GeneratedConceptualElement[] {
    const name = options.name?.toLowerCase()
    return conceptualElements(spec).filter((element) => {
      if (options.kind !== undefined && element.type !== options.kind) return false
      if (name !== undefined && !element.label.toLowerCase().includes(name)) return false
      return true
    })
  }

  private line(element: GeneratedConceptualElement): string {
    const label = EvidenceLabels.display(EvidenceLabels.fromConfidence(element.confidence))
    return `${element.label} (${element.type}, ${label})`
  }

  private async section(
    spec: GeneratedSpec,
    section: string,
    verification: VerificationRunDetails | null,
    interpretations: InterpretationRunDetails | null,
    name: string | undefined,
    runtime: AnalysisRuntime,
  ): Promise<Result<unknown | null, string>> {
    if (section === "runtime-findings" || section === "runtime-reconciliation") {
      return this.runtimeFindingsSection(spec, runtime, name)
    }
    if (section === "evidence-labels") {
      return ok(EvidenceLabelSummaryFactory.summarize(spec))
    }
    if (
      section === "runtime-captures" ||
      section === "runtime-sessions" ||
      section === "runtime-observations"
    ) {
      return this.runtimeSection(spec, section, name)
    }
    const matches = (value: string): boolean =>
      name === undefined || name.trim() === "" || value.toLowerCase().includes(name.toLowerCase())
    if (section === "findings" || section === "review-findings") {
      return ok(
        spec.findings.filter(
          (finding) =>
            matches(finding.id) ||
            matches(finding.rule_id) ||
            matches(finding.category) ||
            matches(finding.title) ||
            matches(finding.explanation) ||
            matches(finding.recommendation),
        ),
      )
    }
    if (section === "boundary-endpoints") {
      return ok(
        spec.boundaries.endpoints.filter(
          (endpoint) =>
            matches(endpoint.id) ||
            matches(endpoint.kind) ||
            matches(endpoint.channel) ||
            matches(endpoint.label) ||
            matches(endpoint.target.identity ?? ""),
        ),
      )
    }
    if (section === "boundary-crossings") {
      return ok(
        spec.boundaries.crossings.filter(
          (crossing) =>
            matches(crossing.id) ||
            matches(crossing.role) ||
            matches(crossing.operation) ||
            matches(crossing.owner.component_id ?? "") ||
            matches(crossing.owner.symbol_id ?? ""),
        ),
      )
    }
    if (section === "lineage-paths") {
      return ok(
        spec.lineage.paths.filter(
          (path) =>
            matches(path.id) ||
            matches(path.entry_point_id) ||
            matches(path.status) ||
            matches(path.source_crossing_id) ||
            matches(path.sink_crossing_id ?? ""),
        ),
      )
    }
    if (section === "lineage-nodes") {
      return ok(
        spec.lineage.nodes.filter(
          (node) =>
            matches(node.id) ||
            matches(node.kind) ||
            matches(node.label) ||
            matches(node.ref ?? ""),
        ),
      )
    }
    if (section === "behavior-outlines") {
      return ok(
        spec.behaviors
          .filter(
            (behavior) =>
              matches(behavior.symbol_id) || matches(behavior.id) || matches(behavior.owner ?? ""),
          )
          .map((behavior) => ({
            id: behavior.id,
            symbol_id: behavior.symbol_id,
            owner: behavior.owner,
            outline: BehaviorOutline.text(behavior),
          })),
      )
    }
    if (section === "behaviors") {
      return ok(
        spec.behaviors.filter(
          (behavior) =>
            matches(behavior.symbol_id) || matches(behavior.id) || matches(behavior.owner ?? ""),
        ),
      )
    }
    if (section === "types") {
      return ok(
        spec.contracts.filter(
          (contract) =>
            (contract.kind === "type_definition" || contract.kind === "value_definition") &&
            (matches(contract.title) || matches(contract.surface.join(" "))),
        ),
      )
    }
    if (section === "contracts") {
      return ok(
        spec.contracts.filter(
          (contract) =>
            matches(contract.title) ||
            matches(contract.kind) ||
            matches(contract.owner ?? "") ||
            matches(contract.surface.join(" ")),
        ),
      )
    }
    const values: Record<string, unknown> = {
      project: spec.project,
      snapshot: spec.snapshot,
      architecture: spec.architecture,
      boundaries: spec.boundaries,
      lineage: spec.lineage,
      implementation: spec.implementation,
      mappings: spec.mappings,
      hypotheses: spec.hypotheses,
      requirements: spec.requirements,
      contracts: spec.contracts,
      verification: spec.verification,
      "verification-run": verification,
      interpretations,
      flows: spec.flows,
      findings: spec.findings,
      "review-findings": spec.findings,
      evidence: spec.evidence,
      unknowns: spec.unknowns,
      "evidence-labels": EvidenceLabelSummaryFactory.summarize(spec),
    }
    return ok(values[section] ?? null)
  }

  private async runtimeFindingsSection(
    spec: GeneratedSpec,
    runtime: AnalysisRuntime,
    name?: string,
  ): Promise<Result<unknown, string>> {
    const catalog = RuntimeCaptureFindingCatalog.forAnalysis(this.target, runtime)
    const listed = await catalog.list({
      commit: spec.snapshot.commit,
      snapshot_id: spec.snapshot.id,
      analyzer_version: spec.snapshot.analyzer_version,
    })
    if (listed[1] !== null) return fail(listed[1])
    const query = name?.trim().toLowerCase() ?? ""
    return ok(
      listed[0].filter((entry) => {
        if (query === "") return true
        return [
          entry.source,
          entry.scenario_id,
          entry.scenario_name,
          entry.session_id,
          entry.finding.id,
          entry.finding.rule_id,
          entry.finding.category,
          entry.finding.title,
        ].some((value) => value.toLowerCase().includes(query))
      }),
    )
  }

  private async runtimeSection(
    spec: GeneratedSpec,
    section: string,
    name?: string,
  ): Promise<Result<unknown, string>> {
    const store = new RuntimeCaptureStore(this.target)
    const current: RuntimeCaptureSnapshotRef = {
      commit: spec.snapshot.commit,
      snapshot_id: spec.snapshot.id,
      analyzer_version: spec.snapshot.analyzer_version,
    }
    const local = await store.catalogLocal(current)
    if (local[1] !== null) return fail(local[1])
    const promoted = await store.catalogPromoted(current)
    if (promoted[1] !== null) return fail(promoted[1])
    const entries = [
      ...local[0].map((entry) => ({ source: "local" as const, entry })),
      ...promoted[0].map((entry) => ({ source: "promoted" as const, entry })),
    ]
      .filter(({ entry }) => this.runtimeEntryMatches(entry, name))
      .map(({ source, entry }) => ({ ...entry, source }))
    if (section === "runtime-sessions") {
      return ok(
        entries.flatMap((entry) =>
          entry.session === null
            ? []
            : [
                {
                  source: entry.source,
                  integrity: entry.inspection.integrity,
                  staleness: entry.inspection.staleness,
                  session: entry.session,
                },
              ],
        ),
      )
    }
    if (section === "runtime-observations") {
      return ok(
        entries.flatMap((entry) =>
          entry.observations.map((observation) => ({
            source: entry.source,
            scenario_id: entry.inspection.scenario_id,
            staleness: entry.inspection.staleness,
            observation,
          })),
        ),
      )
    }
    return ok({ current, local: local[0], promoted: promoted[0] })
  }

  private runtimeEntryMatches(entry: RuntimeCaptureCatalogEntry, name?: string): boolean {
    if (name === undefined || name.trim() === "") return true
    const query = name.toLowerCase()
    const scenarioName = entry.scenario?.name.toLowerCase() ?? ""
    return (
      entry.inspection.scenario_id.toLowerCase().includes(query) ||
      entry.inspection.session_id.toLowerCase().includes(query) ||
      scenarioName.includes(query)
    )
  }
}

export function conceptualElements(spec: GeneratedSpec): GeneratedConceptualElement[] {
  return [
    spec.architecture.system,
    ...spec.architecture.subsystems,
    ...spec.architecture.components,
    ...spec.architecture.interfaces,
    ...spec.architecture.data_stores,
    ...spec.architecture.external_systems,
  ]
}
