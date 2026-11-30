import { fail, ok, type Result } from "../../core/result"
import { DesignService } from "../../design"
import { GapEngine } from "../../gap"
import type { AnalysisRuntime } from "../analysis-runtime"
import type { WorkbenchFailure } from "../failure"
import { WorkbenchFailureFactory } from "../failure"

export class DesignApiRouter {
  constructor(private readonly runtime: AnalysisRuntime) {}

  async handle(method: string, path: string[]): Promise<Result<Response, WorkbenchFailure>> {
    if (path[1] === "target" && method === "GET") return this.target()
    if (path[1] === "proposals" && method === "GET" && path.length === 2) return this.proposals()
    if (path[1] === "proposals" && method === "GET" && path.length === 4 && path[3] === "preview")
      return this.preview(path[2] ?? "")
    if (
      path[1] === "proposals" &&
      method === "POST" &&
      path.length === 4 &&
      (path[3] === "accept" || path[3] === "reject")
    )
      return this.decide(path[2] ?? "", path[3] === "accept")
    if (path[1] === "gap" && method === "GET") return this.gap()

    return fail(WorkbenchFailureFactory.notFound("unknown design endpoint"))
  }

  private async target(): Promise<Result<Response, WorkbenchFailure>> {
    const [design, designError] = await this.service().target()
    if (designError !== null || design === null)
      return fail(WorkbenchFailureFactory.internal(designError ?? "design unavailable"))

    return ok(this.envelope(design))
  }

  private async proposals(): Promise<Result<Response, WorkbenchFailure>> {
    const [proposals, proposalsError] = await this.service().proposals()
    if (proposalsError !== null || proposals === null)
      return fail(WorkbenchFailureFactory.internal(proposalsError ?? "proposals unavailable"))

    return ok(this.envelope(proposals))
  }

  private async preview(proposalId: string): Promise<Result<Response, WorkbenchFailure>> {
    const [preview, previewError] = await this.service().preview(proposalId)
    if (previewError !== null || preview === null)
      return fail(WorkbenchFailureFactory.conflict(previewError ?? "proposal preview unavailable"))

    return ok(this.envelope(preview))
  }

  private async decide(
    proposalId: string,
    accept: boolean,
  ): Promise<Result<Response, WorkbenchFailure>> {
    const [proposal, decideError] = await this.service().decide(proposalId, accept)
    if (decideError !== null || proposal === null)
      return fail(WorkbenchFailureFactory.conflict(decideError ?? "proposal was not decided"))

    return ok(this.envelope(proposal))
  }
  private async gap(): Promise<Result<Response, WorkbenchFailure>> {
    const project = this.runtime.currentProject()
    const spec = project === null ? null : this.runtime.spec(project)
    const [design, designError] = await this.service().target()
    if (designError !== null || design === null)
      return fail(WorkbenchFailureFactory.internal(designError ?? "design unavailable"))
    if (spec === null)
      return ok(
        this.envelope({
          snapshot_id: null,
          design_ready: design.elements.length > 0,
          summary: { unimplemented: 0, unplanned: 0, connections: 0 },
          findings: [],
        }),
      )

    return ok(
      this.envelope({ snapshot_id: spec.snapshot.id, ...new GapEngine().report(spec, design) }),
    )
  }

  private service(): DesignService {
    const project = this.runtime.currentProject()

    return new DesignService(project?.repositoryPath ?? this.runtime.currentPath)
  }

  private envelope(data: unknown, status = 200): Response {
    return Response.json({ data }, { status, headers: { "cache-control": "no-store" } })
  }
}
