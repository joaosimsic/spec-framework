import {
  RuntimeCaptureStore,
  type RuntimeCaptureInspection,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
} from "../runtime"

export interface RuntimeBindingCheckResult {
  errors: string[]
  warnings: string[]
}

interface BindingFinding {
  error: string | null
  warning: string | null
}

export class RuntimeBindingCheck {
  constructor(
    private readonly store: RuntimeCaptureStore,
    private readonly scenarios: Map<string, RuntimeCaptureScenario>,
    private readonly current: RuntimeCaptureSnapshotRef,
  ) {}

  async run(): Promise<RuntimeBindingCheckResult> {
    const local = await this.localFindings()
    const promoted = await this.promotedFindings()

    return {
      errors: [...local.errors, ...promoted.errors],
      warnings: [...local.warnings, ...promoted.warnings],
    }
  }

  private async localFindings(): Promise<RuntimeBindingCheckResult> {
    const [captures, listError] = await this.store.listLocal(this.current)
    if (listError !== null) return { errors: [`runtime local: ${listError}`], warnings: [] }
    if (captures === null) return { errors: [], warnings: [] }
    const findings: RuntimeBindingCheckResult = { errors: [], warnings: [] }
    for (const entry of captures) {
      this.addFinding(findings, await this.localFinding(entry))
    }

    return findings
  }

  private async promotedFindings(): Promise<RuntimeBindingCheckResult> {
    const [captures, listError] = await this.store.listPromoted(this.current)
    if (listError !== null) return { errors: [`runtime promoted: ${listError}`], warnings: [] }
    if (captures === null) return { errors: [], warnings: [] }
    const findings: RuntimeBindingCheckResult = { errors: [], warnings: [] }
    for (const entry of captures) {
      this.addFinding(findings, this.promotedFinding(entry))
    }

    return findings
  }

  private async localFinding(entry: RuntimeCaptureInspection): Promise<BindingFinding> {
    const subject = `runtime local ${entry.scenario_id}/${entry.session_id}`
    if (entry.integrity !== "valid") {
      return { error: `${subject}: ${entry.reasons.join("; ") || entry.integrity}`, warning: null }
    }
    const scenario = this.scenarios.get(entry.scenario_id)
    const [verified, verifyError] = await this.store.readLocal(
      entry.scenario_id,
      entry.session_id,
      {
        scenario,
        current: this.current,
      },
    )
    if (verifyError !== null) return { error: `${subject}: ${verifyError}`, warning: null }
    if (verified?.staleness === "stale") {
      return { error: null, warning: `${subject} is stale for the current snapshot` }
    }

    return { error: null, warning: null }
  }

  private promotedFinding(entry: RuntimeCaptureInspection): BindingFinding {
    const subject = `runtime promoted ${entry.scenario_id}/${entry.session_id}`
    if (entry.integrity !== "valid") {
      return { error: `${subject}: ${entry.reasons.join("; ") || entry.integrity}`, warning: null }
    }
    if (entry.staleness === "stale") {
      return { error: null, warning: `${subject} is stale for the current snapshot` }
    }

    return { error: null, warning: null }
  }

  private addFinding(findings: RuntimeBindingCheckResult, finding: BindingFinding): void {
    if (finding.error !== null) findings.errors.push(finding.error)
    if (finding.warning !== null) findings.warnings.push(finding.warning)
  }
}
