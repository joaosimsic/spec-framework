import { FindingScopeFactory, type IrFinding, type IrFindingEvidence } from "../analysis"
import { IrIdentity } from "../analysis/ir"
import { RuntimeCaptureStaticMatcher } from "./capture-static-matcher"
import type { RuntimeObservation } from "./capture-types"

const RUNTIME_UNKNOWNS = [
  "Runtime evidence covers only the declared capture scenario and session; unobserved behavior remains inferred or unknown.",
  "Static analysis may not detect dynamically registered entry points.",
]

export interface RuntimeReconciliationInput {
  scenario_id: string
  session_id: string
  observations: RuntimeObservation[]
}

interface UnexpectedSurfaceGroup {
  adapter: "http" | "cli" | "queue"
  reason: string
  observations: RuntimeObservation[]
}

export class RuntimeCaptureReconciliationEngine {
  run(input: RuntimeReconciliationInput): IrFinding[] {
    const groups = new Map<string, UnexpectedSurfaceGroup>()
    for (const observation of input.observations) {
      if (observation.session_id !== input.session_id) continue
      const reason = this.missingMatchReason(observation)
      if (reason === null) continue
      const adapter = observation.input.adapter
      const key = `${adapter}\u0000${reason}`
      const existing = groups.get(key) ?? { adapter, reason, observations: [] }
      existing.observations.push(observation)
      groups.set(key, existing)
    }
    const findings = [...groups.values()].map((group) => this.finding(input, group))
    return findings.sort((left, right) => left.id.localeCompare(right.id))
  }

  private missingMatchReason(observation: RuntimeObservation): string | null {
    const reason = observation.steps.find((step) => step.kind === "call")?.unknown_reason ?? null
    return RuntimeCaptureStaticMatcher.missingMatchReason(reason) ? reason : null
  }

  private finding(input: RuntimeReconciliationInput, group: UnexpectedSurfaceGroup): IrFinding {
    const observations = [...group.observations].sort((left, right) =>
      `${left.sequence}\u0000${left.id}`.localeCompare(`${right.sequence}\u0000${right.id}`),
    )
    const affectedIds = [...new Set(observations.map((observation) => observation.id))].sort()
    const scope = FindingScopeFactory.empty({
      scenario_id: input.scenario_id,
      session_id: input.session_id,
    })
    const evidence: IrFindingEvidence[] = observations.map((observation) => ({
      ref: observation.id,
      anchor: null,
      note: group.reason,
    }))
    const summaries = [
      ...new Set(observations.map((observation) => observation.input.summary)),
    ].sort()
    const label = this.adapterLabel(group.adapter)
    const inputDescription =
      summaries.length === 1
        ? `${label} input ${summaries[0]}`
        : `${label} inputs ${summaries.join(", ")}`
    return {
      id: IrIdentity.finding("REV-004", "runtime_unexpected_path", scope, affectedIds),
      rule_id: "REV-004",
      category: "runtime_unexpected_path",
      family: "deterministic",
      title: "Unexpected runtime path",
      severity: "warning",
      scope,
      affected_ids: affectedIds,
      evidence,
      explanation: `Observed ${inputDescription} has no matching static entry point: ${group.reason}.`,
      recommendation: `Add an explicit static entry point for this observed ${label} input, or adjust the declared scenario so it targets a declared surface.`,
      confidence: "inferred",
      unknowns: [...RUNTIME_UNKNOWNS],
      comparative: null,
    }
  }

  private adapterLabel(adapter: "http" | "cli" | "queue"): string {
    if (adapter === "http") return "HTTP"
    if (adapter === "cli") return "CLI"
    return "queue"
  }
}
