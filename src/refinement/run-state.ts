import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { RefinementPolicy } from "./policy"
import type { RunCatalog, CatalogRun } from "./run-catalog"
import type { SourceBrowser } from "./source-browser"
import type { PreparedSubject } from "./subject"
import type {
  ArtifactKind,
  BlindPacket,
  CandidateRejection,
  CandidateWorkspace,
  EvaluationRecord,
  GateReport,
  Judgment,
  PacketDeltaSectionName,
  PersistedRefinementState,
  RefinementManifest,
  RefinementPhase,
  RefinementRunSummary,
  RefinementStatusView,
  RefinementUsage,
  RunWorkspace,
  Scorecard,
  UsageRole,
} from "./types"
import type { WorktreeEditor } from "./worktree-editor"

export interface ActiveRun {
  id: string
  directory: string
  subject: PreparedSubject
  workspace: RunWorkspace
  source: SourceBrowser
  maxRevisions: number | null
  deferredIssueIds: string[]
  plannedIssueIds: string[]
  maxGateRetries: number
  maxVerificationRetries: number
  revision: number
  attempt: number
  verificationRetries: number
  phase: RefinementPhase
  message: string
  evaluations: EvaluationRecord[]
  rejections: CandidateRejection[]
  expectedDelta: PacketDeltaSectionName[]
  packet: BlindPacket | null
  acceptedPacket: BlindPacket | null
  blindPath: string | null
  judgment: Judgment | null
  planFile: string | null
  revisionFile: string | null
  acceptedRevision: number
  acceptedScorecard: Scorecard | null
  candidate: CandidateWorkspace | null
  candidatePatchFile: string | null
  worktreeEditor: WorktreeEditor | null
  gateReport: GateReport | null
  gateFile: string | null
  gateFailures: number
  startedAt: string
  updatedAt: string
  finalized: boolean
  reportPath: string | null
  diffPath: string | null
  usage: Partial<Record<UsageRole, RefinementUsage>>
  phaseStartedAt: string
}

export class RefinementRunState {
  constructor(
    private readonly catalog: RunCatalog,
    private readonly now: () => string,
    private readonly baseDirectory: string,
  ) {}

  async persist(run: ActiveRun): Promise<Result<RefinementStatusView, string>> {
    run.updatedAt = this.now()
    const written = await this.catalog.write(this.persisted(run))
    if (written[1] !== null) return fail(written[1])

    return ok(this.view(run))
  }

  view(run: ActiveRun): RefinementStatusView {
    const scorecard = run.evaluations.at(-1)?.scorecard ?? run.acceptedScorecard
    const started = Date.parse(run.phaseStartedAt)
    const current = Date.parse(this.now())
    return {
      run_id: run.id,
      phase: run.phase,
      revision: run.revision,
      max_revisions: run.maxRevisions,
      attempt: run.attempt,
      max_gate_retries: run.maxGateRetries,
      verification_retries: run.verificationRetries,
      max_verification_retries: run.maxVerificationRetries,
      accepted_revision: run.acceptedRevision,
      subject_name: run.subject.name,
      subject_commit: run.subject.commit,
      tool_base_commit: run.workspace.baseCommit,
      actionable: scorecard?.actionable ?? 0,
      blockers: scorecard?.blockers ?? 0,
      majors: scorecard?.majors ?? 0,
      minors: scorecard?.minors ?? 0,
      criteria: scorecard?.criteria ?? {},
      gate_failures: run.gateFailures,
      deferred_issues: run.deferredIssueIds,
      worktree: run.candidate?.path ?? run.workspace.path,
      report_path: run.reportPath,
      diff_path: run.diffPath,
      finalized: run.finalized,
      message: run.message,
      started_at: run.startedAt,
      updated_at: run.updatedAt,
      phase_started_at: run.phaseStartedAt,
      phase_elapsed_ms:
        Number.isFinite(started) && Number.isFinite(current) ? Math.max(0, current - started) : 0,
      latest_usage: run.usage,
    }
  }

  persisted(run: ActiveRun): PersistedRefinementState {
    const view = this.view(run)
    const record = run.evaluations.at(-1)

    return {
      version: 4,
      run_id: view.run_id,
      phase: view.phase,
      revision: view.revision,
      max_revisions: view.max_revisions,
      attempt: view.attempt,
      max_gate_retries: view.max_gate_retries,
      verification_retries: view.verification_retries,
      max_verification_retries: view.max_verification_retries,
      accepted_revision: view.accepted_revision,
      subject_name: view.subject_name,
      subject_commit: view.subject_commit,
      tool_base_commit: view.tool_base_commit,
      actionable: view.actionable,
      blockers: view.blockers,
      majors: view.majors,
      minors: view.minors,
      criteria: view.criteria,
      gate_failures: view.gate_failures,
      deferred_issues: view.deferred_issues,
      worktree: view.worktree,
      report_path: view.report_path,
      diff_path: view.diff_path,
      started_at: run.startedAt,
      updated_at: run.updatedAt,
      phase_started_at: run.phaseStartedAt,
      message: run.message,
      latest_usage: run.usage,
      latest_artifacts: {
        blind: run.blindPath ?? record?.blindFile ?? null,
        judgment: record?.judgmentFile ?? null,
        plan: run.planFile ?? record?.planFile ?? null,
        revision: run.revisionFile ?? record?.revisionFile ?? null,
        gate: run.gateFile ?? record?.gateFile ?? null,
      },
    }
  }

  stateView(state: PersistedRefinementState): RefinementStatusView {
    const started = Date.parse(state.phase_started_at)
    const current = Date.parse(this.now())
    return {
      run_id: state.run_id,
      phase: state.phase,
      revision: state.revision,
      max_revisions: state.max_revisions,
      attempt: state.attempt,
      max_gate_retries: state.max_gate_retries,
      verification_retries: state.verification_retries,
      max_verification_retries: state.max_verification_retries,
      accepted_revision: state.accepted_revision,
      subject_name: state.subject_name,
      subject_commit: state.subject_commit,
      tool_base_commit: state.tool_base_commit,
      actionable: state.actionable,
      blockers: state.blockers,
      majors: state.majors,
      minors: state.minors,
      criteria: state.criteria,
      gate_failures: state.gate_failures,
      deferred_issues: state.deferred_issues,
      worktree: state.worktree,
      report_path: state.report_path,
      diff_path: state.diff_path,
      finalized: state.diff_path !== null,
      message: state.message,
      started_at: state.started_at,
      updated_at: state.updated_at,
      phase_started_at: state.phase_started_at,
      phase_elapsed_ms:
        Number.isFinite(started) && Number.isFinite(current) ? Math.max(0, current - started) : 0,
      latest_usage: state.latest_usage,
    }
  }

  summary(entry: CatalogRun): RefinementRunSummary {
    return {
      run_id: entry.id,
      phase: entry.state.phase,
      revision: entry.state.revision,
      max_revisions: entry.state.max_revisions,
      attempt: entry.state.attempt,
      max_gate_retries: entry.state.max_gate_retries,
      verification_retries: entry.state.verification_retries,
      max_verification_retries: entry.state.max_verification_retries,
      subject_name: entry.state.subject_name,
      updated_at: entry.state.updated_at,
    }
  }

  manifest(run: ActiveRun): RefinementManifest {
    return {
      version: 4,
      startedAt: run.startedAt,
      toolRoot: this.baseDirectory,
      subjectSource: run.subject.source,
      subjectName: run.subject.name,
      subjectCommit: run.subject.commit,
      toolBaseCommit: run.workspace.baseCommit,
      maxRevisions: run.maxRevisions,
      maxGateRetries: run.maxGateRetries,
      maxVerificationRetries: run.maxVerificationRetries,
    }
  }

  async writeManifest(run: ActiveRun): Promise<void> {
    await this.writeJson(join(run.directory, "manifest.json"), this.manifest(run))
  }

  evaluationDirectory(run: ActiveRun): string {
    if (run.revision === 0) {
      return join(run.directory, "iterations", RefinementPolicy.number(0))
    }

    return join(
      run.directory,
      "iterations",
      RefinementPolicy.number(run.revision),
      "attempts",
      RefinementPolicy.number(run.attempt),
    )
  }

  artifactPath(run: ActiveRun, kind: ArtifactKind): string | null {
    if (kind === "blind") return run.blindPath ?? run.evaluations.at(-1)?.blindFile ?? null
    if (kind === "judgment") return run.evaluations.at(-1)?.judgmentFile ?? null
    if (kind === "plan") return run.planFile ?? run.evaluations.at(-1)?.planFile ?? null
    if (kind === "gate") return run.gateFile ?? run.evaluations.at(-1)?.gateFile ?? null
    if (kind === "patch") {
      return run.candidatePatchFile ?? run.evaluations.at(-1)?.candidatePatchFile ?? null
    }
    return run.revisionFile ?? run.evaluations.at(-1)?.revisionFile ?? null
  }

  async writeJson(path: string, value: unknown): Promise<Result<true, string>> {
    await mkdir(dirname(path), { recursive: true })
    const [written, writeError] = await attemptAsync(() =>
      Bun.write(path, `${JSON.stringify(value, null, 2)}\n`),
    )
    if (writeError !== null || written === 0) return fail(writeError ?? "write failed")
    return ok(true)
  }
}
