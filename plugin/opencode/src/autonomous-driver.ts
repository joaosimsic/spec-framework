import {
  attemptAsync,
  fail,
  ok,
  type RefinementPhase,
  type RefinementService,
  type RefinementStatusView,
  type Result,
} from "@spec-framework/cli/plugin"

export interface RoleSession {
  id: string
}

export interface RoleSessionHost {
  create(title: string): Promise<RoleSession>
  switchAgent(sessionID: string, agent: string): Promise<void>
  prompt(sessionID: string, text: string): Promise<void>
  wait(sessionID: string): Promise<void>
  remove(sessionID: string): Promise<void>
}

interface RoleInvocation {
  agent: string
  role: string
}

const MAX_ROLE_FAILURES = 2

export class AutonomousRefinementDriver {
  private stopped = false

  constructor(
    private readonly service: RefinementService,
    private readonly sessions: RoleSessionHost,
  ) {}

  stop(): void {
    this.stopped = true
  }

  async run(runId: string): Promise<Result<RefinementStatusView, string>> {
    let failedRolePhase: RefinementPhase | null = null
    let roleFailures = 0
    while (!this.stopped) {
      const current = await this.service.status(runId)
      if (current[1] !== null || current[0] === null) return fail(current[1] ?? "run unavailable")
      const status = current[0]
      if (status.phase === "finished" || status.finalized) return ok(status)
      if (this.terminal(status.phase)) return this.finishRun(runId)
      if (status.phase === "gated") {
        const gated = await this.service.gate(runId)
        if (gated[1] !== null) return this.service.stop(runId, gated[1])
        failedRolePhase = null
        roleFailures = 0
        continue
      }
      const invocation = this.invocation(status.phase)
      if (invocation === undefined) return fail(`no invocation for phase ${status.phase}`)
      if (failedRolePhase === status.phase) roleFailures++
      if (roleFailures >= MAX_ROLE_FAILURES) {
        return this.service.stop(
          runId,
          `${invocation.agent} completed without advancing phase ${status.phase}`,
        )
      }
      const role = await this.runRole(runId, invocation)
      if (role[1] !== null) return this.service.stop(runId, role[1])
      const next = await this.service.status(runId)
      if (next[1] !== null || next[0] === null) return fail(next[1] ?? "run unavailable")
      failedRolePhase = next[0].phase === status.phase ? status.phase : null
    }
    const final = await this.service.status(runId)
    if (final[1] !== null || final[0] === null) return fail(final[1] ?? "run unavailable")
    return ok(final[0])
  }

  private terminal(phase: RefinementPhase): boolean {
    return phase === "passed" || phase === "stopped" || phase === "exhausted" || phase === "failed"
  }

  private async finishRun(runId: string): Promise<Result<RefinementStatusView, string>> {
    const finished = await this.service.finish(runId)
    if (finished[1] === null) return finished
    const current = await this.service.status(runId)
    if (current[1] !== null || current[0] === null) return fail(current[1] ?? "run unavailable")
    if (current[0].finalized === true || current[0].phase === "finished") return ok(current[0])
    return fail(finished[1])
  }

  private invocation(phase: RefinementPhase): RoleInvocation {
    switch (phase) {
      case "blind":
      case "verify-blind":
        return { agent: "spec-blind-reader", role: "blind output analyst" }
      case "judge":
      case "verify-judge":
        return { agent: "spec-judge", role: "judge" }
      case "refiner":
        return { agent: "spec-refiner", role: "refinement planner" }
      case "reviser":
        return { agent: "spec-reviser", role: "reviser" }
      case "gated":
      case "passed":
      case "stopped":
      case "exhausted":
      case "failed":
      case "finished":
        return { agent: "spec-refiner", role: phase }
    }
  }

  private async runRole(runId: string, invocation: RoleInvocation): Promise<Result<true, string>> {
    const created = await attemptAsync(() =>
      this.sessions.create(`spec-refine ${runId} ${invocation.role}`),
    )
    if (created[1] !== null || created[0] === null) {
      return fail(created[1] ?? "cannot create role session")
    }
    const sessionID = created[0].id
    const role = await this.executeRole(sessionID, runId, invocation)
    const removed = await attemptAsync(() => this.sessions.remove(sessionID))
    if (role[1] !== null) return fail(role[1])
    if (removed[1] !== null) return fail(removed[1] ?? "cannot remove role session")
    return ok(true)
  }

  private async executeRole(
    sessionID: string,
    runId: string,
    invocation: RoleInvocation,
  ): Promise<Result<true, string>> {
    const switched = await attemptAsync(() =>
      this.sessions.switchAgent(sessionID, invocation.agent),
    )
    if (switched[1] !== null) return fail(switched[1] ?? "cannot select role agent")
    const prompted = await attemptAsync(() =>
      this.sessions.prompt(
        sessionID,
        `Refinement run ${runId}. Perform the ${invocation.role} role now and record the result with the required spec_refine tool. Do not return the result only as prose.`,
      ),
    )
    if (prompted[1] !== null) return fail(prompted[1] ?? "cannot prompt role")
    const waited = await attemptAsync(() => this.sessions.wait(sessionID))
    if (waited[1] !== null) return fail(waited[1] ?? "role session did not finish")
    return ok(true)
  }
}
