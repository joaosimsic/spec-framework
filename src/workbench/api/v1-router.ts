import { attempt, attemptAsync, fail, ok, type Result } from "../../core/result"
import { EvidenceLabelSummaryFactory } from "../../evidence"
import { AnalysisIds, type SnapshotRecord } from "../../persistence"
import type { WorkbenchFailure } from "../failure"
import { WorkbenchFailureFactory } from "../failure"
import type { AnalysisRuntime } from "../analysis-runtime"
import { WorkbenchSourceReader } from "../source-reader"
import { RuntimeCaptureReviewFindings } from "../runtime-capture-review"
import { FindingStatusValue } from "../finding-status"
import { DesignApiRouter } from "./design-router"
import type { JobEvent } from "../../jobs"
import type { SystemNode, SystemProjection } from "../../implementation"
import { JobEventBus } from "../../jobs"

const MAX_BODY_BYTES = 1024 * 1024

export class AnalysisApiRouter {
  constructor(private readonly runtime: AnalysisRuntime) {}

  async handle(
    request: Request,
    url: URL,
    segments: string[],
  ): Promise<Result<Response, WorkbenchFailure>> {
    const path = segments.slice(2)
    const method = request.method
    if (path[0] === "projects") return this.projects(request, method, url, path)
    if (path[0] === "jobs") return this.jobs(request, method, url, path)
    if (path[0] === "elements") return this.elements(method, path)
    if (path[0] === "flows") return this.flows(method, path)
    if (path[0] === "findings") return this.findingsRoute(request, method, path)
    if (path[0] === "snapshots") return this.snapshots(method, path)
    if (path[0] === "design") return new DesignApiRouter(this.runtime).handle(method, path)

    return fail(WorkbenchFailureFactory.notFound("unknown analysis endpoint"))
  }

  private async projects(
    request: Request,
    method: string,
    url: URL,
    path: string[],
  ): Promise<Result<Response, WorkbenchFailure>> {
    if (path.length === 1 && method === "GET") {
      return ok(this.envelope(this.runtime.projects.list().map((project) => this.project(project))))
    }
    if (path.length === 1 && method === "POST") return this.register(request)

    if (path.length === 2 && path[1] === "current" && method === "GET") {
      const current = this.runtime.currentProject()
      if (current === null) return fail(this.missing("PROJECT-NOT-FOUND", "no project registered"))

      return ok(this.envelope(this.project(current)))
    }

    const projectId = path[1] ?? ""
    const project =
      projectId === "current"
        ? this.runtime.currentProject()
        : this.runtime.projectRecords.find(projectId)
    if (project === null) return fail(this.missing("PROJECT-NOT-FOUND", "project not found"))

    if (path.length === 2 && method === "GET") return ok(this.envelope(this.project(project)))
    if (path.length === 2 && method === "DELETE") {
      const [, removeError] = this.runtime.projects.remove(projectId)
      if (removeError !== null) return fail(WorkbenchFailureFactory.notFound(removeError))

      return ok(this.envelope({ id: projectId, removed: true }))
    }
    if (path.length === 3 && path[2] === "analyze" && method === "POST") {
      const [job, jobError] = this.runtime.jobs.start(project)
      if (jobError !== null || job === null) {
        return fail(WorkbenchFailureFactory.internal(jobError ?? "analysis did not start"))
      }

      return ok(this.envelope(this.job(job), undefined, 202))
    }
    if (path.length === 3 && path[2] === "compare" && method === "GET") {
      return this.compare(url, project.id)
    }
    if (path.length === 3 && path[2] === "analysis" && method === "GET") {
      const snapshots = this.runtime.snapshots
        .list(project.id)
        .map((snapshot) => this.snapshot(snapshot))

      return ok(this.envelope({ snapshots, latest: snapshots[0] ?? null }))
    }
    if (path.length === 3 && path[2] === "spec" && method === "GET") {
      const spec = this.runtime.spec(project)
      if (spec === null)
        return fail(this.missing("ANALYSIS-NOT-FOUND", "generated spec unavailable"))

      return ok(this.envelope(spec))
    }
    if (path.length === 3 && path[2] === "evidence-labels" && method === "GET") {
      const spec = this.runtime.spec(project)
      if (spec === null) {
        return fail(this.missing("ANALYSIS-NOT-FOUND", "generated spec unavailable"))
      }
      return ok(this.envelope(EvidenceLabelSummaryFactory.summarize(spec)))
    }
    if (path.length === 3 && path[2] === "behaviors" && method === "GET") {
      const spec = this.runtime.spec(project)
      if (spec === null)
        return fail(this.missing("ANALYSIS-NOT-FOUND", "generated spec unavailable"))
      const symbol = url.searchParams.get("symbol")
      const owner = url.searchParams.get("owner")
      const behaviors = spec.behaviors
        .filter((behavior) => symbol === null || behavior.symbol_id === symbol)
        .filter((behavior) => owner === null || behavior.owner === owner)

      return ok(this.envelope(behaviors))
    }
    if (path.length === 3 && path[2] === "types" && method === "GET") {
      const spec = this.runtime.spec(project)
      if (spec === null)
        return fail(this.missing("ANALYSIS-NOT-FOUND", "generated spec unavailable"))
      const definitions = spec.contracts.filter(
        (contract) => contract.kind === "type_definition" || contract.kind === "value_definition",
      )

      return ok(this.envelope(definitions))
    }
    if (path.length === 3 && path[2] === "contracts" && method === "GET") {
      const spec = this.runtime.spec(project)
      if (spec === null)
        return fail(this.missing("ANALYSIS-NOT-FOUND", "generated spec unavailable"))
      const kind = url.searchParams.get("kind")
      const contracts =
        kind === null || kind === ""
          ? spec.contracts
          : spec.contracts.filter((contract) => contract.kind === kind)

      return ok(this.envelope(contracts))
    }
    if (path.length === 3 && path[2] === "architecture" && method === "GET") {
      return this.architecture(project, url)
    }
    if (path.length === 3 && path[2] === "elements" && method === "GET") {
      return this.projectElements(project, url)
    }
    if (path.length === 3 && path[2] === "graph" && method === "GET") {
      return this.graph(project, url)
    }
    if (path.length === 3 && path[2] === "implementation" && method === "GET") {
      return this.implementation(project, url)
    }
    if (path.length === 3 && path[2] === "unassigned" && method === "GET") {
      return this.unassigned(project, url)
    }
    if (path.length === 3 && path[2] === "source" && method === "GET") {
      return this.source(project.id, url)
    }
    if (path.length === 3 && path[2] === "hypotheses" && method === "GET") {
      return this.hypotheses(project, url)
    }
    if (path.length === 3 && path[2] === "findings" && method === "GET") {
      const snapshot = this.runtime.snapshots.latest(project.id)
      if (snapshot === null) return fail(this.missing("ANALYSIS-NOT-FOUND", "analysis unavailable"))

      return ok(this.envelope(this.runtime.findingsView(snapshot)))
    }
    if (
      path.length === 3 &&
      (path[2] === "boundaries" || path[2] === "lineage") &&
      method === "GET"
    ) {
      const spec = this.runtime.spec(project)
      if (spec === null) {
        return fail(this.missing("ANALYSIS-NOT-FOUND", "generated spec unavailable"))
      }
      return ok(this.envelope(path[2] === "boundaries" ? spec.boundaries : spec.lineage))
    }
    if (path.length === 3 && path[2] === "flows" && method === "GET") {
      const snapshot = this.runtime.snapshots.latest(project.id)
      if (snapshot === null) return fail(this.missing("ANALYSIS-NOT-FOUND", "analysis unavailable"))

      return ok(this.envelope(this.runtime.flows.list(snapshot.id)))
    }
    if (path.length === 3 && path[2] === "entry-points" && method === "GET") {
      const snapshot = this.runtime.snapshots.latest(project.id)
      if (snapshot === null) return fail(this.missing("ANALYSIS-NOT-FOUND", "analysis unavailable"))

      return ok(
        this.envelope(
          this.runtime.entryPoints
            .list(snapshot.id)
            .map((entryPoint) => this.entryPoint(entryPoint)),
        ),
      )
    }

    return fail(WorkbenchFailureFactory.notFound("unknown project endpoint"))
  }

  private async findingsRoute(
    request: Request,
    method: string,
    path: string[],
  ): Promise<Result<Response, WorkbenchFailure>> {
    const findingId = path[1] ?? ""
    const review = new RuntimeCaptureReviewFindings(this.runtime.currentPath, this.runtime)
    const generated = this.runtime.findFinding(findingId)
    const runtime = generated === null ? await review.find(findingId) : ok(null)
    if (runtime[1] !== null) {
      return fail(WorkbenchFailureFactory.unavailable(runtime[1]))
    }
    const found = generated ?? runtime[0]
    if (found === null) return fail(this.missing("FINDING-NOT-FOUND", "finding not found"))
    if (path.length === 2 && method === "GET") return ok(this.envelope(found.finding))
    if (path.length !== 2 || method !== "PATCH") {
      return fail(WorkbenchFailureFactory.notFound("unknown finding endpoint"))
    }

    const [body, bodyError] = await this.body(request)
    if (bodyError !== null) return fail(bodyError)
    if (body === null || !this.isRecord(body)) {
      return fail(WorkbenchFailureFactory.badRequest("body must be an object"))
    }
    const status = body["status"]
    if (!FindingStatusValue.valid(status)) {
      return fail(WorkbenchFailureFactory.badRequest("status is not valid"))
    }
    if (body["annotation"] !== undefined && typeof body["annotation"] !== "string") {
      return fail(WorkbenchFailureFactory.badRequest("annotation must be a string"))
    }
    const annotation =
      typeof body["annotation"] === "string" ? body["annotation"] : (found.finding.annotation ?? "")
    const now = new Date().toISOString()
    const targetKind = generated === null ? "runtime_finding" : "finding"
    this.runtime.annotations.save({
      id: AnalysisIds.prefix("ANN-", `${findingId}\u0000${now}`),
      projectId: found.snapshot.projectId,
      snapshotId: found.snapshot.id,
      targetKind,
      targetId: findingId,
      status,
      rationale: annotation,
      author: typeof body["author"] === "string" ? body["author"] : "workbench",
      createdAt: now,
    })
    const updated =
      generated === null ? await review.find(findingId) : ok(this.runtime.findFinding(findingId))
    if (updated[1] !== null) {
      return fail(WorkbenchFailureFactory.unavailable(updated[1]))
    }
    const updatedFinding = updated[0]?.finding ?? {
      ...found.finding,
      status,
      annotation,
    }

    return ok(this.envelope(updatedFinding))
  }

  private compare(url: URL, projectId?: string): Result<Response, WorkbenchFailure> {
    const fromId = url.searchParams.get("from")
    const toId = url.searchParams.get("to")
    if (fromId === null || fromId === "" || toId === null || toId === "") {
      return fail(WorkbenchFailureFactory.badRequest("from and to snapshot ids are required"))
    }
    const from = this.runtime.snapshots.find(fromId)
    const to = this.runtime.snapshots.find(toId)
    if (
      from === null ||
      to === null ||
      from.projectId !== to.projectId ||
      (projectId !== undefined && (from.projectId !== projectId || to.projectId !== projectId))
    ) {
      return fail(this.missing("SNAPSHOT-NOT-FOUND", "snapshot not found"))
    }
    const comparison = this.runtime.compare(fromId, toId)
    if (comparison === null) {
      return fail(this.missing("SNAPSHOT-NOT-FOUND", "snapshot not found"))
    }
    return ok(this.envelope(comparison))
  }

  private snapshots(method: string, path: string[]): Result<Response, WorkbenchFailure> {
    if (method !== "GET" || path.length !== 4 || path[2] !== "compare") {
      return fail(WorkbenchFailureFactory.notFound("unknown snapshot endpoint"))
    }
    const fromId = path[1] ?? ""
    const toId = path[3] ?? ""
    if (fromId === "" || toId === "") {
      return fail(this.missing("SNAPSHOT-NOT-FOUND", "snapshot not found"))
    }
    const comparison = this.runtime.compare(fromId, toId)
    if (comparison === null) {
      return fail(this.missing("SNAPSHOT-NOT-FOUND", "snapshot not found"))
    }
    return ok(this.envelope(comparison))
  }

  private flows(method: string, path: string[]): Result<Response, WorkbenchFailure> {
    if (method !== "GET") return fail(WorkbenchFailureFactory.notFound("unknown flow endpoint"))
    const flowId = path[1] ?? ""
    const found = this.runtime.findFlow(flowId)
    if (found === null) return fail(this.missing("FLOW-NOT-FOUND", "flow not found"))
    if (path.length === 2) return ok(this.envelope(found.flow))
    if (path[2] === "trace-to-origin") {
      const reversed = { ...found.flow, steps: [...found.flow.steps].reverse() }

      return ok(this.envelope(reversed))
    }

    return fail(WorkbenchFailureFactory.notFound("unknown flow endpoint"))
  }

  private async architecture(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [projection, projectionError] = await this.projection(project, url)
    if (projectionError !== null || projection === null) {
      return fail(this.missing("ANALYSIS-NOT-FOUND", projectionError ?? "analysis unavailable"))
    }

    return ok(
      this.envelope({
        project_id: projection.projectId,
        snapshot_id: projection.snapshotId,
        commit: projection.commit,
        root_id: projection.rootId,
        coverage: projection.coverage,
        summary: projection.summary,
        unknowns: projection.unknowns ?? [],
      }),
    )
  }

  private async projectElements(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [projection, projectionError] = await this.projection(project, url)
    if (projectionError !== null || projection === null) {
      return fail(this.missing("ANALYSIS-NOT-FOUND", projectionError ?? "analysis unavailable"))
    }
    const type = url.searchParams.get("type")
    const parentId = url.searchParams.get("parent_id")
    const query = url.searchParams.get("query")?.toLowerCase() ?? ""
    const limit = this.bounded(url.searchParams.get("limit"), 100, 1000)
    const offset = this.bounded(url.searchParams.get("offset"), 0, 100000)
    const nodes = projection.nodes
      .filter((node) => type === null || node.kind === type)
      .filter((node) => parentId === null || node.parentId === parentId)
      .filter(
        (node) =>
          query === "" ||
          node.label.toLowerCase().includes(query) ||
          node.filePath?.toLowerCase().includes(query),
      )
    const page = nodes.slice(offset, offset + limit)

    return ok(
      this.envelope(page, {
        total: nodes.length,
        limit,
        offset,
        truncated: offset + limit < nodes.length,
      }),
    )
  }

  private async graph(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [projection, projectionError] = await this.projection(project, url)
    if (projectionError !== null || projection === null) {
      return fail(this.missing("ANALYSIS-NOT-FOUND", projectionError ?? "analysis unavailable"))
    }
    const depth = this.bounded(url.searchParams.get("depth"), 2, 8)
    const root = url.searchParams.get("root") ?? projection.rootId
    if (!projection.nodes.some((node) => node.id === root)) {
      return fail(this.missing("ELEMENT-NOT-FOUND", "graph root not found"))
    }
    const visible = this.expand(projection, root, depth)
    const ids = new Set(visible.map((node) => node.id))
    const relationParam = url.searchParams.get("include_relationships")
    const includeRelationships = relationParam !== "false"
    const edges = includeRelationships
      ? projection.edges.filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId))
      : []
    const limit = this.bounded(url.searchParams.get("limit"), 500, 5000)
    const nodes = visible.slice(0, limit)

    return ok(
      this.envelope(
        { nodes: nodes.map((node) => this.node(node)), edges: edges.slice(0, limit) },
        { depth, truncated: visible.length > nodes.length || edges.length > limit },
      ),
    )
  }

  private async implementation(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [projection, projectionError] = await this.projection(project, url)
    if (projectionError !== null || projection === null) {
      return fail(this.missing("ANALYSIS-NOT-FOUND", projectionError ?? "analysis unavailable"))
    }

    return ok(
      this.envelope({
        files: projection.implementation.files.map((node) => this.node(node)),
        symbols: projection.implementation.symbols.map((node) => this.node(node)),
        mappings: projection.implementation.mappings.map((mapping) => this.mapping(mapping)),
      }),
    )
  }

  private async unassigned(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [projection, projectionError] = await this.projection(project, url)
    if (projectionError !== null || projection === null) {
      return fail(this.missing("ANALYSIS-NOT-FOUND", projectionError ?? "analysis unavailable"))
    }
    const ids = new Set(projection.coverage.unassigned)
    const files = projection.implementation.files.filter((node) => ids.has(node.id))

    return ok(this.envelope(files.map((node) => this.node(node))))
  }

  private async source(projectId: string, url: URL): Promise<Result<Response, WorkbenchFailure>> {
    const path = url.searchParams.get("path") ?? ""
    if (path === "") return fail(WorkbenchFailureFactory.badRequest("path is required"))
    const start = url.searchParams.get("start")
    const end = url.searchParams.get("end")
    const range =
      start === null || end === null ? undefined : { start: Number(start), end: Number(end) }
    const [source, sourceError] = await new WorkbenchSourceReader(this.runtime).read(
      projectId,
      path,
      range,
    )
    if (sourceError !== null || source === null)
      return fail(this.missing("SOURCE-NOT-FOUND", sourceError ?? "source unavailable"))

    return ok(this.envelope(source))
  }

  private async hypotheses(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [projection, projectionError] = await this.projection(project, url)
    if (projectionError !== null || projection === null) {
      return fail(this.missing("ANALYSIS-NOT-FOUND", projectionError ?? "analysis unavailable"))
    }

    return ok(
      this.envelope(
        projection.hypotheses.map((hypothesis) => ({
          id: hypothesis.id,
          conceptual_id: hypothesis.conceptualId,
          text: hypothesis.text,
          evidence: hypothesis.evidence,
          confidence: hypothesis.confidence,
          provider: hypothesis.provider,
          model: hypothesis.model,
          prompt_version: hypothesis.promptVersion,
          status: hypothesis.status,
        })),
      ),
    )
  }

  private entryPoint(entryPoint: {
    id: string
    nodeId: string
    kind: string
    label: string
    provenance: string
    confidence: string
    metadata: Record<string, string>
  }): unknown {
    return {
      id: entryPoint.id,
      node_id: entryPoint.nodeId,
      kind: entryPoint.kind,
      label: entryPoint.label,
      provenance: entryPoint.provenance,
      confidence: entryPoint.confidence,
      metadata: entryPoint.metadata,
    }
  }

  private mapping(mapping: {
    id: string
    conceptualId: string
    implementationId: string
    confidence: string
    evidence: string[]
    provenance: string
  }): unknown {
    return {
      id: mapping.id,
      conceptual_id: mapping.conceptualId,
      implementation_id: mapping.implementationId,
      confidence: mapping.confidence,
      evidence: mapping.evidence,
      provenance: mapping.provenance,
    }
  }

  private async elements(
    method: string,
    path: string[],
  ): Promise<Result<Response, WorkbenchFailure>> {
    if (method !== "GET") return fail(WorkbenchFailureFactory.notFound("unknown element endpoint"))
    const elementId = path[1] ?? ""
    const found = await this.findElement(elementId)
    if (found === null) return fail(this.missing("ELEMENT-NOT-FOUND", "element not found"))
    const relation = path[2]

    if (path.length === 2) {
      return ok(this.envelope(this.node(found.node)))
    }
    if (relation === "children") {
      const children = found.projection.nodes.filter((node) => node.parentId === elementId)
      return ok(this.envelope(children.map((node) => this.node(node))))
    }
    if (relation === "relationships") {
      const incoming = found.projection.edges.filter((edge) => edge.targetId === elementId)
      const outgoing = found.projection.edges.filter((edge) => edge.sourceId === elementId)

      return ok(this.envelope({ incoming, outgoing }))
    }
    if (relation === "implementation") {
      const mappings = found.projection.implementation.mappings.filter(
        (mapping) => mapping.conceptualId === elementId,
      )
      const ids = new Set(mappings.map((mapping) => mapping.implementationId))
      const nodes = [
        ...found.projection.implementation.files,
        ...found.projection.implementation.symbols,
      ].filter((node) => ids.has(node.id))

      return ok(
        this.envelope({
          nodes: nodes.map((node) => this.node(node)),
          mappings,
        }),
      )
    }

    return fail(WorkbenchFailureFactory.notFound("unknown element endpoint"))
  }

  private async projection(
    project: {
      id: string
      name: string
      repositoryPath: string
      analysisOptions: unknown
      createdAt: string
    },
    url: URL,
  ): Promise<Result<SystemProjection | null, string>> {
    const snapshotId = url.searchParams.get("snapshot_id") ?? undefined
    return this.runtime.system.build(project as never, snapshotId)
  }

  private async findElement(
    elementId: string,
  ): Promise<{ projection: SystemProjection; node: SystemNode } | null> {
    for (const project of this.runtime.projects.list()) {
      const [projection] = await this.runtime.system.build(project)
      if (projection === null) continue
      const node = projection.nodes.find((candidate) => candidate.id === elementId)
      if (node !== undefined) return { projection, node }
    }

    return null
  }

  private expand(projection: SystemProjection, rootId: string, depth: number): SystemNode[] {
    const byParent = new Map<string, SystemNode[]>()
    for (const node of projection.nodes) {
      if (node.parentId === null) continue
      const children = byParent.get(node.parentId) ?? []
      children.push(node)
      byParent.set(node.parentId, children)
    }
    const seen = new Set<string>()
    const result: SystemNode[] = []
    let frontier = projection.nodes.filter((node) => node.id === rootId)
    for (let level = 0; level <= depth; level++) {
      for (const node of frontier) {
        if (seen.has(node.id)) continue
        seen.add(node.id)
        result.push(node)
      }
      frontier = frontier.flatMap((node) => byParent.get(node.id) ?? [])
    }

    return result
  }

  private node(node: SystemNode): unknown {
    return {
      id: node.id,
      label: node.label,
      kind: node.kind,
      kind_label: node.kindLabel,
      parent_id: node.parentId,
      child_count: node.childCount,
      confidence: node.confidence,
      provenance: node.provenance,
      source: node.source,
      file_path: node.filePath ?? null,
      start_line: node.startLine ?? null,
      end_line: node.endLine ?? null,
      signature: node.signature ?? null,
      visibility: node.visibility ?? null,
      exported: node.exported ?? null,
      entry_point_kind: node.entryPointKind ?? null,
      mapping_source: node.mappingSource ?? null,
      label_role: node.labelRole ?? null,
      label_anchor: node.labelAnchor ?? null,
      label_evidence: node.labelEvidence ?? [],
      summary: node.summary ?? null,
      entry_points: node.entryPoints ?? [],
      public_surface: node.publicSurface ?? [],
      data_access: node.dataAccess ?? [],
      tests: node.tests ?? [],
      unknowns: node.unknowns ?? [],
      hypothesis:
        node.hypothesis === undefined
          ? null
          : {
              id: node.hypothesis.id,
              conceptual_id: node.hypothesis.conceptualId,
              text: node.hypothesis.text,
              evidence: node.hypothesis.evidence,
              confidence: node.hypothesis.confidence,
              provider: node.hypothesis.provider,
              model: node.hypothesis.model,
              prompt_version: node.hypothesis.promptVersion,
              status: node.hypothesis.status,
            },
    }
  }

  private bounded(value: string | null, fallback: number, maximum: number): number {
    const parsed = value === null ? fallback : Number(value)
    if (!Number.isInteger(parsed) || parsed < 0) return fallback

    return Math.min(parsed, maximum)
  }

  private async register(request: Request): Promise<Result<Response, WorkbenchFailure>> {
    if (request.method !== "POST") {
      return fail(WorkbenchFailureFactory.notFound("unknown project endpoint"))
    }
    const [body, bodyError] = await this.body(request)
    if (bodyError !== null) return fail(bodyError)
    if (body === null || !this.isRecord(body)) {
      return fail(WorkbenchFailureFactory.badRequest("body must be an object"))
    }
    const repositoryPath = body["repository_path"]
    if (typeof repositoryPath !== "string" || repositoryPath.trim() === "") {
      return fail(WorkbenchFailureFactory.badRequest("repository_path must be a non-empty string"))
    }
    if (body["name"] !== undefined && typeof body["name"] !== "string") {
      return fail(WorkbenchFailureFactory.badRequest("name must be a string"))
    }
    const [options, optionsError] = this.analysisOptions(body["analysis_options"])
    if (optionsError !== null) return fail(WorkbenchFailureFactory.badRequest(optionsError))

    const [project, registerError] = await this.runtime.projects.register({
      name: typeof body["name"] === "string" ? body["name"] : undefined,
      repositoryPath,
      analysisOptions: options,
    })
    if (registerError !== null || project === null) {
      return fail(this.missing("PROJECT-INVALID", registerError ?? "registration failed"))
    }

    return ok(this.envelope(this.project(project), undefined, 201))
  }

  private async jobs(
    request: Request,
    method: string,
    url: URL,
    path: string[],
  ): Promise<Result<Response, WorkbenchFailure>> {
    const jobId = path[1] ?? ""
    const job = this.runtime.jobs.get(jobId)
    if (job === null) return fail(this.missing("JOB-NOT-FOUND", "job not found"))

    if (path.length === 2 && method === "GET") return ok(this.envelope(this.job(job)))
    if (path.length === 3 && path[2] === "events" && method === "GET") {
      return ok(this.events(jobId))
    }
    if (path.length === 3 && path[2] === "cancel" && method === "POST") {
      const [cancelled, cancelError] = this.runtime.jobs.cancel(jobId)
      if (cancelError !== null || cancelled === null) {
        return fail(WorkbenchFailureFactory.conflict(cancelError ?? "job cannot be cancelled"))
      }

      return ok(this.envelope(this.job(cancelled)))
    }

    void url
    return fail(WorkbenchFailureFactory.notFound("unknown job endpoint"))
  }

  private events(jobId: string): Response {
    const history = this.runtime.jobs.history(jobId)
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const encoder = new TextEncoder()
        let closed = false
        const send = (event: JobEvent): void => {
          if (closed) return
          controller.enqueue(encoder.encode(this.frame(event)))
          if (!JobEventBus.terminal(event)) return
          closed = true
          controller.close()
        }
        for (const event of history) send(event)
        if (closed) return
        const unsubscribe = this.runtime.jobs.subscribe(jobId, send)
        if (closed) unsubscribe()
      },
    })

    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
        connection: "keep-alive",
      },
    })
  }

  private frame(event: JobEvent): string {
    return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`
  }

  private snapshot(snapshot: SnapshotRecord): unknown {
    return {
      id: snapshot.id,
      project_id: snapshot.projectId,
      run_id: snapshot.runId,
      commit: snapshot.commit,
      dirty: snapshot.dirty,
      analyzer: snapshot.analyzer,
      analyzer_version: snapshot.analyzerVersion,
      schema_version: snapshot.schemaVersion,
      rule_version: snapshot.ruleVersion,
      prompt_version: snapshot.promptVersion,
      model_version: snapshot.modelVersion,
      fingerprint: snapshot.fingerprint,
      node_count: snapshot.nodeCount,
      edge_count: snapshot.edgeCount,
      flow_count: snapshot.flowCount,
      finding_count: snapshot.findingCount,
      created_at: snapshot.createdAt,
    }
  }

  private project(project: {
    id: string
    name: string
    repositoryPath: string
    analysisOptions: {
      staticAnalysis: boolean
      semanticAnalysis: boolean
      flowAnalysis: boolean
    }
    createdAt: string
  }): unknown {
    return {
      id: project.id,
      name: project.name,
      repository_path: project.repositoryPath,
      analysis_options: {
        static_analysis: project.analysisOptions.staticAnalysis,
        semantic_analysis: project.analysisOptions.semanticAnalysis,
        flow_analysis: project.analysisOptions.flowAnalysis,
      },
      created_at: project.createdAt,
    }
  }

  private job(job: {
    id: string
    projectId: string
    state: string
    phase: string
    progress: number
    message: string
    error: string | null
    snapshotId: string | null
    createdAt: string
    startedAt: string | null
    finishedAt: string | null
  }): unknown {
    return {
      id: job.id,
      project_id: job.projectId,
      state: job.state,
      phase: job.phase,
      progress: job.progress,
      message: job.message,
      error: job.error,
      snapshot_id: job.snapshotId,
      created_at: job.createdAt,
      started_at: job.startedAt,
      finished_at: job.finishedAt,
    }
  }

  private async body(request: Request): Promise<Result<unknown, WorkbenchFailure>> {
    const [text, textError] = await attemptAsync(() => request.text())
    if (textError !== null || text === null) {
      return fail(WorkbenchFailureFactory.badRequest(textError ?? "cannot read request body"))
    }
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return fail(WorkbenchFailureFactory.badRequest("request body is too large"))
    }
    const [parsed, parseError] = attempt(() => JSON.parse(text) as unknown)
    if (parseError !== null) return fail(WorkbenchFailureFactory.badRequest("invalid JSON body"))

    return ok(parsed)
  }

  private analysisOptions(value: unknown): Result<Record<string, boolean> | undefined, string> {
    if (value === undefined) return ok(undefined)
    if (!this.isRecord(value)) return fail("analysis_options must be an object")
    const result: Record<string, boolean> = {}
    const keys = [
      ["static_analysis", "staticAnalysis"],
      ["semantic_analysis", "semanticAnalysis"],
      ["flow_analysis", "flowAnalysis"],
    ] as const
    for (const [wire, local] of keys) {
      const entry = value[wire]
      if (entry === undefined) continue
      if (typeof entry !== "boolean") return fail(`analysis_options.${wire} must be a boolean`)
      result[local] = entry
    }

    return ok(result)
  }

  private envelope(data: unknown, meta?: unknown, status = 200): Response {
    return Response.json(
      { data, ...(meta === undefined ? {} : { meta }) },
      { status, headers: { "cache-control": "no-store" } },
    )
  }

  private missing(code: string, message: string): WorkbenchFailure {
    return { code, message, status: 404 }
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
