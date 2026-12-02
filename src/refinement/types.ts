import type { Result } from "../core/result"

export type IssueClassification = "defect" | "limitation" | "design_tradeoff" | "handoff"

export type IssueSeverity = "blocker" | "major" | "minor"

export type JudgmentVerdict = "pass" | "needs_refinement"

export type RefinementPhase =
  | "blind"
  | "judge"
  | "refiner"
  | "reviser"
  | "gated"
  | "advanced"
  | "passed"
  | "stopped"
  | "exhausted"
  | "failed"
  | "finished"

export interface JudgmentEvidence {
  path: string
  start_line: number
  end_line: number
  symbol?: string
}

export interface JudgmentIssue {
  id: string
  classification: IssueClassification
  severity: IssueSeverity
  criterion: string
  output_claim: string
  reality: string
  evidence: JudgmentEvidence[]
  why_it_matters: string
  confidence: number
}

export interface CriterionScore {
  name: string
  score: number
  note: string
}

export interface Judgment {
  version: 1
  verdict: JudgmentVerdict
  summary: string
  criteria: CriterionScore[]
  issues: JudgmentIssue[]
}

export interface BlindComponent {
  name: string
  responsibility: string
  confidence: "observed" | "inferred" | "unclear"
}

export interface BlindRelation {
  from: string
  to: string
  kind: string
}

export interface BlindAnalysis {
  version: 1
  system_purpose: string
  components: BlindComponent[]
  relations: BlindRelation[]
  boundaries: string[]
  confusions: string[]
}

export interface RefinementRootCause {
  module: string
  symbol: string
  explanation: string
}

export interface RefinementPlanItem {
  judgment_id: string
  root_cause: RefinementRootCause
  change: string
  tests: string[]
  risk: string
}

export interface RefinementPlan {
  version: 1
  issues: RefinementPlanItem[]
  out_of_scope: Array<{ judgment_id: string; reason: string }>
}

export interface RevisionResult {
  version: 1
  summary: string
  issues_addressed: string[]
  tests_run: Array<{ command: string; exit_code: number }>
  remaining_risks: string[]
}

export interface PacketBuildRequest {
  subjectRoot: string
  subjectName: string
  subjectCommit: string
  toolRoot: string
  toolCommit: string
  outputDirectory: string
  previousDirectory?: string
}

export interface BlindPacket {
  directory: string
  manifestPath: string
  files: string[]
  subjectName: string
  subjectCommit: string
  toolCommit: string
  specHash: string
}

export interface PacketBuilder {
  build(request: PacketBuildRequest): Promise<Result<BlindPacket, string>>
}

export interface PacketAttachment {
  path: string
  mime: string
  filename: string
}

export interface PacketView {
  output: string
  attachments: PacketAttachment[]
}

export interface SourceListView {
  files: string[]
  truncated: boolean
}

export interface SourceReadView {
  path: string
  start_line: number
  end_line: number
  text: string
}

export interface SourceSearchMatch {
  path: string
  line: number
  text: string
}

export interface SourceSearchView {
  matches: SourceSearchMatch[]
  truncated: boolean
}

export interface ArtifactView {
  kind: ArtifactKind
  text: string
}

export type ArtifactKind = "blind" | "judgment" | "plan" | "revision"

export interface WorktreeReadView {
  path: string
  start_line: number
  end_line: number
  text: string
}

export interface WorktreeCommandView {
  command: string[]
  exit_code: number
  output: string
}

export interface CapturedView {
  files: string[]
}

export interface ViewCapture {
  capture(url: string, outputDirectory: string): Promise<Result<CapturedView, string>>
}

export interface GateCommandResult {
  name: string
  command: string[]
  exitCode: number
  output: string
}

export interface GateRequest {
  workspace: ToolWorkspace
  subjectRoot: string
  iterationDirectory: string
}

export interface GateReport {
  passed: boolean
  commands: GateCommandResult[]
  deterministic: boolean
  changedPaths: string[]
  failures: string[]
}

export interface GateRunner {
  run(request: GateRequest): Promise<Result<GateReport, string>>
}

export interface ToolCheckpoint {
  path: string
  label: string
}

export interface ToolWorkspace {
  readonly path: string
  readonly baseCommit: string
  checkpoint(label: string, outputDirectory: string): Promise<Result<ToolCheckpoint, string>>
  revert(checkpoint: ToolCheckpoint): Promise<Result<void, string>>
  diff(): Promise<Result<string, string>>
  changedPaths(): Promise<Result<string[], string>>
  close(): Promise<Result<void, string>>
}

export interface ToolWorkspaceFactory {
  create(runDirectory: string): Promise<Result<ToolWorkspace, string>>
}

export interface Scorecard {
  iteration: number
  verdict: JudgmentVerdict
  actionable: number
  blockers: number
  majors: number
  minors: number
  criteria: Record<string, number>
}

export type UsageRole = "blind" | "judge" | "refiner" | "reviser" | "gate"

export interface DeterminismView {
  firstHash: string
  secondHash: string
  deterministic: boolean
}

export interface RefinementUsage {
  input_tokens: number
  output_tokens: number
  reasoning_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
  duration_ms: number
}

export interface IterationRecord {
  iteration: number
  packet: BlindPacket
  judgment: Judgment
  scorecard: Scorecard
  usage: Partial<Record<UsageRole, RefinementUsage>>
  determinism: DeterminismView | null
  blindFile: string
  judgmentFile: string
  planFile: string | null
  revisionFile: string | null
  gateReport: GateReport | null
  checkpoint: ToolCheckpoint | null
  reverted: boolean
}

export interface RefinementManifest {
  version: 1
  startedAt: string
  toolRoot: string
  subjectSource: string
  subjectName: string
  subjectCommit: string
  toolBaseCommit: string
  iterationsRequested: number
}

export interface RefinementStatusView {
  run_id: string
  phase: RefinementPhase
  iteration: number
  iterations: number
  subject_name: string
  subject_commit: string
  tool_base_commit: string
  actionable: number
  blockers: number
  majors: number
  minors: number
  criteria: Record<string, number>
  gate_failures: number
  worktree: string
  report_path: string | null
  diff_path: string | null
  message?: string
  started_at?: string
  updated_at?: string
}

export interface RefinementReport {
  runId: string
  phase: RefinementPhase
  message: string
  manifest: RefinementManifest
  iterations: IterationRecord[]
  reportPath: string
  diffPath: string
  worktreePath: string
}

export interface WorkbenchAssetsView {
  ready: boolean
  built: boolean
  directory: string
  entry: string
}

export interface WorkbenchAssetManager {
  check(): Promise<Result<WorkbenchAssetsView, string>>
  ensure(): Promise<Result<WorkbenchAssetsView, string>>
}

export interface RefinementArtifactPaths {
  blind: string | null
  judgment: string | null
  plan: string | null
  revision: string | null
}

export interface PersistedRefinementState {
  version: 1
  run_id: string
  phase: RefinementPhase
  iteration: number
  iterations: number
  subject_name: string
  subject_commit: string
  tool_base_commit: string
  actionable: number
  blockers: number
  majors: number
  minors: number
  criteria: Record<string, number>
  gate_failures: number
  worktree: string
  report_path: string | null
  diff_path: string | null
  started_at: string
  updated_at: string
  message: string
  latest_artifacts: RefinementArtifactPaths
}

export interface RefinementRunSummary {
  run_id: string
  phase: RefinementPhase
  iteration: number
  subject_name: string
  updated_at: string
}

export interface JudgmentSummary {
  verdict: JudgmentVerdict
  summary: string
  issue_count: number
}

export interface RefinementPatchSummary {
  path: string
  files: string[]
  additions: number
  deletions: number
  stat: string
}

export interface RefinementPatchView {
  run_id: string
  text: string
  summary: RefinementPatchSummary
}

export interface RefinementReviewView {
  run_id: string
  phase: RefinementPhase
  report: string | null
  scorecard: string
  judgment: JudgmentSummary | null
  patch: RefinementPatchSummary | null
  artifacts: RefinementArtifactPaths & {
    report: string | null
    patch: string | null
  }
  applied: boolean
}

export interface RefinementApplyView {
  run_id: string
  patch_path: string
  paths: string[]
  applied_at: string
}

export interface RefinementDoctorCheck {
  name: string
  ok: boolean
  detail: string
}

export interface RefinementDoctorView {
  ready: boolean
  checks: RefinementDoctorCheck[]
}

export interface SubjectAnalysis {
  analyze(subjectRoot: string): Promise<Result<unknown, string>>
}
