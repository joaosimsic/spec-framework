import type { Result } from "../core/result"
import type { CriterionName } from "./criteria"
import type { ComprehensionQuestion } from "../comprehension"

export type IssueClassification = "defect" | "limitation" | "design_tradeoff" | "handoff"

export type IssueSeverity = "blocker" | "major" | "minor"

export type JudgmentVerdict = "pass" | "needs_refinement"

export type EvaluationKind = "baseline" | "verification"

export type RefinementPhase =
  | "blind"
  | "judge"
  | "refiner"
  | "reviser"
  | "gated"
  | "verify-blind"
  | "verify-judge"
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
  criterion: CriterionName
  output_claim: string
  reality: string
  evidence: JudgmentEvidence[]
  why_it_matters: string
  confidence: number
}

export interface CriterionScore {
  name: CriterionName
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

export interface ComprehensionAnswer {
  question: ComprehensionQuestion
  answer: string
  clear: boolean
}

export interface BlindAnalysis {
  version: 1
  system_purpose: string
  answers: ComprehensionAnswer[]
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

export type PacketDeltaSectionName =
  "components" | "relations" | "boundaries" | "flows" | "findings" | "unknowns" | "coverage"

export interface PacketDeltaSection {
  added: string[]
  removed: string[]
  changed: string[]
}

export interface PacketDelta {
  version: 2
  components: PacketDeltaSection
  relations: PacketDeltaSection
  boundaries: PacketDeltaSection
  flows: PacketDeltaSection
  findings: PacketDeltaSection
  unknowns: PacketDeltaSection
  coverage: PacketDeltaSection
  changed_sections: PacketDeltaSectionName[]
}

export interface RefinementPlanItem {
  judgment_id: string
  root_cause: RefinementRootCause
  change: string
  reproduction: string
  expected_delta: PacketDeltaSectionName[]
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

export interface PresentedPacketSection {
  id: string
  title: string
  text: string
  required: boolean
}

export interface PresentedPacket {
  version: 1
  sections: PresentedPacketSection[]
}

export interface PresentedRefinementPacket extends PresentedPacket {
  attachments: PacketAttachment[]
}

export interface PacketManifestSection {
  id: string
  title: string
  bytes: number
  hash: string
  required: boolean
}

export interface PacketManifest {
  version: 1
  hash: string
  total_bytes: number
  sections: PacketManifestSection[]
}

export interface PacketSectionView {
  id: string
  title: string
  text: string
  bytes: number
}

export interface RefinementPacketView {
  manifest: PacketManifest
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
  line_count: number
  truncated: boolean
  next_start_line: number | null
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

export type ArtifactKind = "blind" | "judgment" | "plan" | "revision" | "gate" | "patch"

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
  evaluationDirectory: string
}

export interface GateDeterminism {
  firstHash: string
  secondHash: string
  firstPath?: string
  secondPath?: string
  diffPath?: string
  diff?: string
}

export interface GateReport {
  passed: boolean
  commands: GateCommandResult[]
  deterministic: boolean
  determinism?: GateDeterminism | null
  changedPaths: string[]
  failures: string[]
}

export interface RefinementCheckView {
  check_id: string
  directory: string
  report_path: string
  passed: boolean
  deterministic: boolean
  determinism?: GateDeterminism | null
  failures: string[]
  commands: GateCommandResult[]
  changed_paths: string[]
}

export interface GateRunner {
  run(request: GateRequest): Promise<Result<GateReport, string>>
}

export interface ToolWorkspace {
  readonly path: string
  readonly baseCommit: string
  diff(): Promise<Result<string, string>>
  changedPaths(): Promise<Result<string[], string>>
  close(): Promise<Result<void, string>>
}

export interface CandidateWorkspace extends ToolWorkspace {
  readonly headCommit: string | null
  commit(label: string): Promise<Result<string, string>>
}

export interface RunWorkspace extends ToolWorkspace {
  readonly acceptedCommit: string
  createCandidate(label: string): Promise<Result<CandidateWorkspace, string>>
  promote(candidate: CandidateWorkspace): Promise<Result<true, string>>
  discard(candidate: CandidateWorkspace): Promise<Result<true, string>>
  acceptedDiff(): Promise<Result<string, string>>
}

export interface ToolWorkspaceFactory {
  create(runDirectory: string): Promise<Result<RunWorkspace, string>>
}

export interface Scorecard {
  revision: number
  verdict: JudgmentVerdict
  actionable: number
  blockers: number
  majors: number
  minors: number
  criteria: Record<CriterionName, number>
}

export type UsageRole = "blind" | "judge" | "refiner" | "reviser" | "gate"

export interface RefinementUsage {
  input_tokens: number
  output_tokens: number
  reasoning_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  cost: number
  duration_ms: number
}

export interface EvaluationRecord {
  revision: number
  attempt: number
  kind: EvaluationKind
  packet: BlindPacket
  judgment: Judgment
  scorecard: Scorecard
  usage: Partial<Record<UsageRole, RefinementUsage>>
  blindFile: string
  judgmentFile: string
  planFile: string | null
  revisionFile: string | null
  candidatePatchFile: string | null
  gateFile: string | null
  gateReport: GateReport | null
  accepted: boolean
  rejection: string | null
}

export interface CandidateRejection {
  revision: number
  attempt: number
  reason: string
  planFile: string | null
  candidatePatchFile: string | null
  gateFile: string | null
  deltaFile: string | null
  expectedDelta: PacketDeltaSectionName[]
  changedSections: PacketDeltaSectionName[]
}

export interface RefinementManifest {
  version: 4
  startedAt: string
  toolRoot: string
  subjectSource: string
  subjectName: string
  subjectCommit: string
  toolBaseCommit: string
  maxRevisions: number | null
  maxGateRetries: number
  maxVerificationRetries: number
}

export interface RefinementStatusView {
  run_id: string
  phase: RefinementPhase
  revision: number
  max_revisions: number | null
  attempt: number
  max_gate_retries: number
  verification_retries: number
  max_verification_retries: number
  accepted_revision: number
  subject_name: string
  subject_commit: string
  tool_base_commit: string
  actionable: number
  blockers: number
  majors: number
  minors: number
  criteria: Record<string, number>
  gate_failures: number
  deferred_issues: string[]
  worktree: string
  report_path: string | null
  diff_path: string | null
  finalized: boolean
  message?: string
  started_at?: string
  updated_at?: string
  phase_started_at?: string
  phase_elapsed_ms?: number
  latest_usage?: Partial<Record<UsageRole, RefinementUsage>>
}

export interface RefinementReport {
  runId: string
  phase: RefinementPhase
  message: string
  manifest: RefinementManifest
  evaluations: EvaluationRecord[]
  rejections: CandidateRejection[]
  acceptedRevision: number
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
  gate: string | null
}

export interface PersistedRefinementState {
  version: 4
  run_id: string
  phase: RefinementPhase
  revision: number
  max_revisions: number | null
  attempt: number
  max_gate_retries: number
  verification_retries: number
  max_verification_retries: number
  accepted_revision: number
  subject_name: string
  subject_commit: string
  tool_base_commit: string
  actionable: number
  blockers: number
  majors: number
  minors: number
  criteria: Record<string, number>
  gate_failures: number
  deferred_issues: string[]
  worktree: string
  report_path: string | null
  diff_path: string | null
  started_at: string
  updated_at: string
  phase_started_at: string
  message: string
  latest_usage: Partial<Record<UsageRole, RefinementUsage>>
  latest_artifacts: RefinementArtifactPaths
}

export interface RefinementRunSummary {
  run_id: string
  phase: RefinementPhase
  revision: number
  max_revisions: number | null
  attempt: number
  max_gate_retries: number
  verification_retries: number
  max_verification_retries: number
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

export interface RefinementRejectedPatch {
  revision: number
  attempt: number
  path: string
  rejection: string
}

export interface RefinementReviewView {
  run_id: string
  phase: RefinementPhase
  report: string | null
  scorecard: string
  judgment: JudgmentSummary | null
  patch: RefinementPatchSummary | null
  accepted_revision: number
  rejected_patches: RefinementRejectedPatch[]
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
