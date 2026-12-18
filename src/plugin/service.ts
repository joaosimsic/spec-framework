import { fail, ok, type Result } from "../core/result"
import { EvidenceLabels } from "../evidence"
import { AnalysisRuntime } from "../workbench/analysis-runtime"
import { SecretRedactor } from "../ai/redaction"
import { SourceBrowser } from "../refinement"
import type { SourceListView, SourceReadView, SourceSearchView } from "../refinement"
import { conceptualElements } from "../query"
import { BehaviorOutline } from "../comprehension"
import { DesignService } from "../design"
import { GapEngine } from "../gap"
import { EquivalenceMatrix, EquivalenceSourceReader, type EquivalenceReport } from "../equivalence"
import { RuntimeStore } from "../runtime"
import { RuntimeCaptureFindingCatalog } from "../workbench/runtime-capture-findings"
import {
  GeneratedSpecValidator,
  type GeneratedBoundaryChannel,
  type GeneratedBoundaryRole,
  type GeneratedConceptualElement,
  type GeneratedLineagePathStatus,
  type GeneratedSpec,
} from "../spec"
import type {
  DesignOperation,
  DesignProposal,
  PluginAnalyzeView,
  PluginBoundariesView,
  PluginCheckView,
  PluginContextView,
  PluginDesignGapView,
  PluginDesignProposeView,
  PluginDesignView,
  PluginFailure,
  PluginLineageView,
  PluginQueryView,
  PluginRuntimeCaptureDetailView,
  PluginRuntimeCaptureListView,
  PluginRuntimeFindingsView,
  PluginStatusView,
} from "./types"
import { PluginRuntimeCaptureReader } from "./runtime-capture"
import { PLUGIN_CONTRACT_VERSION } from "./types"

export interface SpecPluginServiceOptions {
  runtime?: AnalysisRuntime
}

export class SpecPluginService {
  private runtimePromise: Promise<Result<AnalysisRuntime, string>> | null = null

  constructor(
    private readonly target: string,
    private readonly options: SpecPluginServiceOptions = {},
  ) {}

  async status(): Promise<Result<PluginStatusView, PluginFailure>> {
    const [runtime, runtimeError] = await this.runtime()
    if (runtimeError !== null || runtime === null)
      return this.fail("SPEC-PLUGIN-RUNTIME", runtimeError ?? "runtime unavailable")
    const project = runtime.currentProject()
    const snapshot = project === null ? null : runtime.latest(project)
    const spec = project === null ? null : runtime.spec(project)

    return ok({
      contract: PLUGIN_CONTRACT_VERSION,
      project_id: project?.id ?? null,
      snapshot_id: snapshot?.id ?? null,
      commit: snapshot?.commit ?? "",
      dirty: snapshot?.dirty ?? false,
      architecture: spec === null ? 0 : conceptualElements(spec).length,
      flows: spec?.flows.length ?? 0,
      findings: spec?.findings.length ?? 0,
      unknowns: spec?.unknowns.length ?? 0,
    })
  }

  async context(): Promise<Result<PluginContextView, PluginFailure>> {
    const [status, statusError] = await this.status()
    if (statusError !== null || status === null)
      return fail(statusError ?? { code: "SPEC-PLUGIN-STATUS", message: "status unavailable" })
    const spec = await this.spec()
    if (spec[1] !== null) return fail(spec[1])

    return ok({ status, spec: spec[0] })
  }

  async query(input: {
    name?: string
    ref?: string
    kind?: string
  }): Promise<Result<PluginQueryView, PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })
    const handle = input.ref ?? input.name
    const elements = conceptualElements(spec).filter((element) => {
      if (
        handle !== undefined &&
        element.id !== handle &&
        element.label.toLowerCase() !== handle.toLowerCase()
      )
        return false
      if (input.kind !== undefined && element.type !== input.kind) return false
      return true
    })

    return ok({ snapshot_id: spec.snapshot.id, commit: spec.snapshot.commit, elements })
  }

  async behaviors(input: { name?: string }): Promise<
    Result<
      {
        snapshot_id: string
        commit: string
        behaviors: Array<{
          id: string
          symbol_id: string
          owner: string | null
          entry_points: string[]
          outline: string[]
        }>
        definitions: Array<{
          id: string
          kind: string
          title: string
          owner: string | null
          surface: string[]
          unknowns?: string[]
        }>
      },
      PluginFailure
    >
  > {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })
    const query = (input.name ?? "").trim().toLowerCase()
    const matches = (value: string): boolean => query === "" || value.toLowerCase().includes(query)
    const definitions = spec.contracts
      .filter(
        (contract) =>
          (contract.kind === "type_definition" || contract.kind === "value_definition") &&
          (matches(contract.title) || matches(contract.surface.join(" "))),
      )
      .map((contract) => ({
        id: contract.id,
        kind: contract.kind,
        title: contract.title,
        owner: contract.owner,
        surface: contract.surface,
        ...(contract.unknowns === undefined ? {} : { unknowns: contract.unknowns }),
      }))
    const behaviors = spec.behaviors
      .filter(
        (behavior) =>
          matches(behavior.symbol_id) || matches(behavior.id) || matches(behavior.owner ?? ""),
      )
      .map((behavior) => ({
        id: behavior.id,
        symbol_id: behavior.symbol_id,
        owner: behavior.owner,
        entry_points: behavior.entry_points,
        outline: BehaviorOutline.lines(behavior),
      }))

    return ok({
      snapshot_id: spec.snapshot.id,
      commit: spec.snapshot.commit,
      behaviors,
      definitions,
    })
  }

  async flows(): Promise<Result<unknown[], PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })

    return ok(spec.flows)
  }

  async findings(): Promise<Result<unknown[], PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })

    return ok(spec.findings)
  }

  async boundaries(
    input: { name?: string; channel?: GeneratedBoundaryChannel; role?: GeneratedBoundaryRole } = {},
  ): Promise<Result<PluginBoundariesView, PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })
    const query = (input.name ?? "").trim().toLowerCase()
    const matches = (...values: Array<string | null | undefined>): boolean =>
      query === "" || values.some((value) => value?.toLowerCase().includes(query) ?? false)
    const endpointById = new Map(
      spec.boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint] as const),
    )
    const crossings = spec.boundaries.crossings.filter((crossing) => {
      const endpoint = endpointById.get(crossing.endpoint_id)
      if (endpoint === undefined) return false
      if (input.channel !== undefined && endpoint.channel !== input.channel) return false
      if (input.role !== undefined && crossing.role !== input.role) return false
      return matches(
        crossing.id,
        crossing.endpoint_id,
        crossing.operation,
        crossing.owner.component_id ?? "",
        crossing.owner.symbol_id ?? "",
        endpoint.id,
        endpoint.kind,
        endpoint.channel,
        endpoint.label,
        endpoint.target.identity,
      )
    })
    const crossingEndpointIds = new Set(crossings.map((crossing) => crossing.endpoint_id))
    const endpoints = spec.boundaries.endpoints.filter((endpoint) => {
      if (input.channel !== undefined && endpoint.channel !== input.channel) return false
      if (input.role !== undefined && !endpoint.roles.includes(input.role)) return false
      if (query === "") return true
      return (
        crossingEndpointIds.has(endpoint.id) ||
        matches(
          endpoint.id,
          endpoint.kind,
          endpoint.channel,
          endpoint.label,
          endpoint.target.identity,
        )
      )
    })

    return ok({
      snapshot_id: spec.snapshot.id,
      commit: spec.snapshot.commit,
      endpoints,
      crossings,
    })
  }

  async lineage(
    input: { name?: string; entry_point?: string; status?: GeneratedLineagePathStatus } = {},
  ): Promise<Result<PluginLineageView, PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })
    const query = (input.name ?? "").trim().toLowerCase()
    const entryPoint = (input.entry_point ?? "").trim().toLowerCase()
    const matches = (...values: Array<string | null | undefined>): boolean =>
      query === "" || values.some((value) => value?.toLowerCase().includes(query) ?? false)
    const nodeById = new Map(spec.lineage.nodes.map((node) => [node.id, node] as const))
    const pathMatches = (path: GeneratedSpec["lineage"]["paths"][number]): boolean => {
      if (input.status !== undefined && path.status !== input.status) return false
      if (
        entryPoint !== "" &&
        !path.entry_point_id.toLowerCase().includes(entryPoint) &&
        !path.id.toLowerCase().includes(entryPoint)
      ) {
        return false
      }
      if (query === "") return true
      const nodeValues = path.steps.flatMap((step) => {
        const node = nodeById.get(step.node_id)
        return node === undefined ? [] : [node.id, node.label, node.kind, node.ref]
      })
      return matches(
        path.id,
        path.entry_point_id,
        path.source_crossing_id,
        path.sink_crossing_id,
        path.status,
        ...nodeValues,
      )
    }
    const paths = spec.lineage.paths.filter(pathMatches)
    const filtered = query !== "" || entryPoint !== "" || input.status !== undefined
    const pathNodeIds = new Set(paths.flatMap((path) => path.steps.map((step) => step.node_id)))
    const nodes = filtered
      ? spec.lineage.nodes.filter(
          (node) =>
            pathNodeIds.has(node.id) ||
            (query !== "" && matches(node.id, node.kind, node.label, node.ref)),
        )
      : spec.lineage.nodes

    return ok({
      snapshot_id: spec.snapshot.id,
      commit: spec.snapshot.commit,
      nodes,
      paths,
    })
  }

  async snapshots(): Promise<Result<unknown[], PluginFailure>> {
    const [runtime, runtimeError] = await this.runtime()
    if (runtimeError !== null || runtime === null)
      return fail({ code: "SPEC-PLUGIN-RUNTIME", message: runtimeError ?? "runtime unavailable" })
    const project = runtime.currentProject()
    if (project === null)
      return fail({ code: "SPEC-PLUGIN-PROJECT", message: "project unavailable" })

    return ok(runtime.snapshots.list(project.id))
  }

  runtimeCaptures(): Promise<Result<PluginRuntimeCaptureListView, PluginFailure>> {
    return new PluginRuntimeCaptureReader(this.target, () => this.runtime()).list()
  }

  runtimeCapture(
    scenarioId: string,
    sessionId: string,
    source: "local" | "promoted" = "local",
  ): Promise<Result<PluginRuntimeCaptureDetailView, PluginFailure>> {
    return new PluginRuntimeCaptureReader(this.target, () => this.runtime()).show(
      scenarioId,
      sessionId,
      source,
    )
  }

  async runtimeFindings(): Promise<Result<PluginRuntimeFindingsView, PluginFailure>> {
    const [runtime, runtimeError] = await this.runtime()
    if (runtimeError !== null || runtime === null) {
      return fail({ code: "SPEC-PLUGIN-RUNTIME", message: runtimeError ?? "runtime unavailable" })
    }
    const project = runtime.currentProject()
    if (project === null) return ok({ snapshot_id: null, findings: [] })
    const snapshot = runtime.latest(project)
    if (snapshot === null) return ok({ snapshot_id: null, findings: [] })
    const catalog = RuntimeCaptureFindingCatalog.forAnalysis(this.target, runtime)
    const listed = await catalog.list({
      commit: snapshot.commit,
      snapshot_id: snapshot.id,
      analyzer_version: snapshot.analyzerVersion,
    })
    if (listed[1] !== null) {
      return fail({ code: "SPEC-PLUGIN-RUNTIME-CAPTURE", message: listed[1] })
    }
    return ok({ snapshot_id: snapshot.id, findings: listed[0] })
  }

  async equivalenceSourceList(query = ""): Promise<Result<SourceListView, PluginFailure>> {
    const [source, error] = await SourceBrowser.create(this.target)
    if (error !== null || source === null) {
      return fail({ code: "SPEC-PLUGIN-SOURCE", message: error ?? "source unavailable" })
    }

    return ok(source.list(query))
  }

  async equivalenceSourceRead(
    path: string,
    startLine = 1,
    endLine?: number,
  ): Promise<Result<SourceReadView, PluginFailure>> {
    const [source, error] = await SourceBrowser.create(this.target)
    if (error !== null || source === null) {
      return fail({ code: "SPEC-PLUGIN-SOURCE", message: error ?? "source unavailable" })
    }
    const [view, readError] = await source.read(path, startLine, endLine)
    if (readError !== null || view === null) {
      return fail({ code: "SPEC-PLUGIN-SOURCE", message: readError ?? "source unavailable" })
    }

    return ok({ ...view, text: SecretRedactor.redact(view.text) })
  }

  async equivalenceSourceSearch(query: string): Promise<Result<SourceSearchView, PluginFailure>> {
    const [source, error] = await SourceBrowser.create(this.target)
    if (error !== null || source === null) {
      return fail({ code: "SPEC-PLUGIN-SOURCE", message: error ?? "source unavailable" })
    }
    const [view, searchError] = await source.search(query)
    if (searchError !== null || view === null) {
      return fail({ code: "SPEC-PLUGIN-SOURCE", message: searchError ?? "search failed" })
    }

    return ok({
      ...view,
      matches: view.matches.map((match) => ({
        ...match,
        text: SecretRedactor.redact(match.text),
      })),
    })
  }

  async equivalence(): Promise<Result<EquivalenceReport, PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null) {
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })
    }
    const [source, sourceError] = await EquivalenceSourceReader.read(this.target)
    if (sourceError !== null || source === null) {
      return fail({ code: "SPEC-PLUGIN-SOURCE", message: sourceError ?? "source unavailable" })
    }
    const [runtime, runtimeError] = await RuntimeStore.read(this.target)
    if (runtimeError !== null) {
      return fail({ code: "SPEC-PLUGIN-RUNTIME", message: runtimeError })
    }
    if (
      runtime !== null &&
      (runtime.source_hash !== source.hash || runtime.inventory_hash !== source.inventory_hash)
    ) {
      return fail({
        code: "SPEC-PLUGIN-RUNTIME",
        message: "runtime evidence is stale; rerun spec runtime collect",
      })
    }

    return ok(EquivalenceMatrix.build(spec, source, runtime))
  }

  async validate(): Promise<Result<PluginCheckView, PluginFailure>> {
    const [spec, specError] = await this.spec()
    if (specError !== null || spec === null)
      return fail(specError ?? { code: "SPEC-PLUGIN-SPEC", message: "generated spec unavailable" })
    const validator = new GeneratedSpecValidator()
    const findings: string[] = []
    const [validated, validationError] = validator.check(spec)
    if (validationError !== null) findings.push(validationError)
    if (validated !== null) {
      const [, referenceError] = validator.checkReferences(validated)
      if (referenceError !== null) findings.push(referenceError)
    }

    return ok({ errors: findings.length, warnings: 0, findings })
  }

  async analyze(): Promise<Result<PluginAnalyzeView, PluginFailure>> {
    const [runtime, runtimeError] = await this.runtime()
    if (runtimeError !== null || runtime === null)
      return fail({ code: "SPEC-PLUGIN-RUNTIME", message: runtimeError ?? "runtime unavailable" })
    const project = runtime.currentProject()
    if (project === null)
      return fail({ code: "SPEC-PLUGIN-PROJECT", message: "project unavailable" })
    const [job, jobError] = runtime.jobs.start(project)
    if (jobError !== null || job === null)
      return fail({ code: "SPEC-PLUGIN-ANALYZE", message: jobError ?? "analysis did not start" })

    return ok({ job_id: job.id, state: job.state, project_id: project.id })
  }

  async designTarget(): Promise<Result<PluginDesignView, PluginFailure>> {
    const service = new DesignService(this.target)
    const [design, designError] = await service.target()
    if (designError !== null || design === null)
      return this.fail("SPEC-PLUGIN-DESIGN", designError ?? "design unavailable")
    const [proposals, proposalsError] = await service.proposals()
    if (proposalsError !== null || proposals === null)
      return this.fail("SPEC-PLUGIN-DESIGN", proposalsError ?? "proposals unavailable")

    return ok({
      design,
      pending: proposals.filter((proposal) => proposal.status === "pending").length,
    })
  }

  async designPropose(
    operation: DesignOperation,
    rationale: string,
    title?: string,
  ): Promise<Result<PluginDesignProposeView, PluginFailure>> {
    const service = new DesignService(this.target)
    const [proposal, proposalError] = await service.propose(operation, rationale, title)
    if (proposalError !== null || proposal === null)
      return this.fail("SPEC-PLUGIN-DESIGN", proposalError ?? "proposal was not created")

    return ok({ proposal })
  }

  async designProposals(): Promise<Result<DesignProposal[], PluginFailure>> {
    const service = new DesignService(this.target)
    const [proposals, proposalsError] = await service.proposals()
    if (proposalsError !== null || proposals === null)
      return this.fail("SPEC-PLUGIN-DESIGN", proposalsError ?? "proposals unavailable")

    return ok(proposals)
  }

  async designGap(): Promise<Result<PluginDesignGapView, PluginFailure>> {
    const service = new DesignService(this.target)
    const [design, designError] = await service.target()
    if (designError !== null || design === null)
      return this.fail("SPEC-PLUGIN-DESIGN", designError ?? "design unavailable")
    const [spec, specError] = await this.spec()
    if (specError !== null) return fail(specError)
    if (spec === null) {
      return ok({
        snapshot_id: null,
        design_ready: design.elements.length > 0,
        summary: { unimplemented: 0, unplanned: 0, connections: 0 },
        findings: [],
      })
    }

    return ok({ snapshot_id: spec.snapshot.id, ...new GapEngine().report(spec, design) })
  }

  private async spec(): Promise<Result<GeneratedSpec | null, PluginFailure>> {
    const [runtime, runtimeError] = await this.runtime()
    if (runtimeError !== null || runtime === null)
      return fail({ code: "SPEC-PLUGIN-RUNTIME", message: runtimeError ?? "runtime unavailable" })
    const project = runtime.currentProject()
    if (project === null) return ok(null)

    return ok(runtime.spec(project))
  }

  private async runtime(): Promise<Result<AnalysisRuntime, string>> {
    if (this.options.runtime !== undefined) return ok(this.options.runtime)
    if (this.runtimePromise === null) this.runtimePromise = AnalysisRuntime.create(this.target)

    return this.runtimePromise
  }

  private fail(code: string, message: string): Result<never, PluginFailure> {
    return fail({ code, message })
  }
}

export function summarizeElement(element: GeneratedConceptualElement): string {
  return `${element.label} - ${element.type} (${EvidenceLabels.displayConfidence(element.confidence)})`
}
