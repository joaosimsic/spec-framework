import type {
  BlindPacket,
  PacketBuilder,
  PacketManifest,
  PacketManifestSection,
  PacketSectionView,
  SourceBrowser,
  SourceListView,
  SourceReadView,
  SourceSearchView,
  SubjectAnalysis,
  WorkbenchAssetManager,
} from "../refinement"
import type {
  ReviewerTaskCategory,
  ReviewerTaskTopicId,
  SuggestionEffort,
  SuggestionRisk,
  SuggestionTarget,
} from "./quality"

export type InterviewPhase = "tasks" | "responses" | "assessment" | "reported"

export type InterviewStatus = "evaluated" | "satisfied" | "not-satisfied" | "stale"

export interface SourceEvidence {
  path: string
  start_line: number
  end_line: number
}

export interface KeyInformation {
  fact: string
  surface_location: string
}

export interface ReviewerTask {
  id: string
  topic: ReviewerTaskTopicId
  category: ReviewerTaskCategory
  prompt: string
  evidence: SourceEvidence[]
  key_information: KeyInformation[]
}

export interface InterviewClaim {
  id: string
  text: string
  section_id: string
}

export type InformationGapKind = "missing" | "hidden"

export interface InformationGap {
  kind: InformationGapKind
  description: string
  surface_location: string | null
}

export interface InterviewResponse {
  task_id: string
  summary: string
  requires_source: boolean
  evidence_sections: string[]
  claims: InterviewClaim[]
  information_gaps: InformationGap[]
  explicit_unknowns: string[]
}

export type InterviewPacketSection = PacketManifestSection

export type InterviewPacketManifest = PacketManifest

export interface InterviewPacketViewRef {
  hash: string
  manifest_path: string
  total_bytes: number
  sections_read: string[]
}

export type InterviewPacketSectionView = PacketSectionView

export type TaskOutcome = "completed" | "not_completed" | "not_answerable_from_output"

export interface InterviewAssessment {
  task_id: string
  outcome: TaskOutcome
  fair: boolean
  why: string
  evidence: SourceEvidence[]
  evidence_sections: string[]
}

export interface InterviewAssessmentContextView {
  report_id: string
  packet_view_hash: string
  manifest: InterviewPacketManifest
  tasks: ReviewerTask[]
  responses: InterviewResponse[]
}

export interface InterviewSuggestion {
  id: string
  task_id: string
  title: string
  change: string
  expected_output: string
  target: SuggestionTarget
  effort: SuggestionEffort
  risk: SuggestionRisk
  evidence: SourceEvidence[]
}

export type SourceVerificationVerdict = "supported" | "unsupported" | "contradicted" | "unknown"

export interface SourceVerificationRow {
  claim_id: string
  verdict: SourceVerificationVerdict
  excerpt: string
  evidence: SourceEvidence[]
}

export interface InterviewSourceVerification {
  version: 2
  rows: SourceVerificationRow[]
}

export interface SourceVerificationTarget {
  claim_id: string
  task_id: string
  claim_text: string
  section_id: string
}

export interface InterviewSourceVerificationRef {
  path: string
  hash: string
  rows: number
  unsupported_claims: number
}

export interface QualityCategoryMetrics {
  tasks: number
  fair_tasks: number
  completed_fair_tasks: number
  completion_percent: number
}

export interface QualityMetrics {
  fair_tasks: number
  completed_fair_tasks: number
  reviewer_task_completion: number
  by_category: Record<ReviewerTaskCategory, QualityCategoryMetrics>
  lineage_clarity: number
  runtime_capture_clarity: number
  source_dependent_fair_answers: number
  unsupported_claims: number
  unverified_claims: number
  missing_information_gaps: number
  hidden_information_gaps: number
  information_gaps_total: number
  explicit_unknowns: number
  source_unknown_verdicts: number
  unknown_calibration: number
  refinement_actionability: number
  report_reproducible: boolean
}

export interface QualityMetricsInput {
  tasks: ReviewerTask[]
  responses: InterviewResponse[]
  assessments: InterviewAssessment[]
  sourceVerification: InterviewSourceVerification
  suggestions: InterviewSuggestion[]
  reproducible: boolean
}

export interface InterviewPacketRef {
  spec_hash: string
  subject_name: string
  subject_commit: string
  tool_commit: string
}

export interface InterviewReport {
  version: 2
  report_id: string
  created_at: string
  subject_name: string
  scope: string
  output_hash: string
  packet: InterviewPacketRef
  packet_view?: InterviewPacketViewRef
  source_verification: InterviewSourceVerificationRef
  status: InterviewStatus
  tasks: ReviewerTask[]
  responses: InterviewResponse[]
  assessments: InterviewAssessment[]
  suggestions: InterviewSuggestion[]
  metrics: QualityMetrics
}

export interface InterviewState {
  version: 2
  report_id: string
  subject_name: string
  scope: string
  output_hash: string
  packet: BlindPacket
  source_verification: InterviewSourceVerification | null
  phase: InterviewPhase
  tasks: ReviewerTask[]
  responses: InterviewResponse[]
  report_path: string | null
}

export interface InterviewRegistryEntry {
  report_id: string
  status: InterviewStatus
  created_at: string
  updated_at: string
  subject_name: string
  output_hash: string
  packet_view_hash: string | null
  source_verification_hash: string | null
  fair_tasks: number
  completed_fair_tasks: number
  source_dependent_fair_answers: number
  unsupported_claims: number
  quality_gate: string | null
  message: string | null
}

export interface InterviewRegistry {
  version: 2
  reports: InterviewRegistryEntry[]
}

export interface InterviewTaskPayload {
  version: 2
  scope: string
  tasks: ReviewerTask[]
}

export interface InterviewResponsePayload {
  version: 2
  responses: InterviewResponse[]
}

export interface InterviewAssessmentPayload {
  version: 2
  assessments: InterviewAssessment[]
  suggestions: InterviewSuggestion[]
}

export interface QualityGateSuggestionReview {
  suggestion_id: string
  actionable: boolean
  note: string
}

export type QualityGateOutcome = "satisfied" | "not-satisfied"

export interface QualityGate {
  version: 2
  outcome: QualityGateOutcome
  packet_view_hash: string
  source_verification_hash: string
  summary: string
  reasons: string[]
  failures: string[]
  suggestion_reviews: QualityGateSuggestionReview[]
}

export interface InterviewStatusView {
  report_id: string
  phase: InterviewPhase
  output_hash: string
  subject_name: string
  scope: string
  tasks: number
  responses: number
  assessments: number
  suggestions: number
  packet_view_hash: string | null
  source_verification_rows: number
  source_verification_required: number
  unsupported_claims: number
  sections: number
  sections_read: number
  report_path: string | null
}

export interface InterviewReportView {
  report_id: string
  status: InterviewStatus
  report: string
  path: string
}

export interface InterviewArtifactView {
  kind: "tasks" | "responses"
  text: string
}

export type LegacyEvidenceKind =
  "interview-registry" | "interview-report" | "interview-state" | "equivalence-report"

export interface LegacyEvidence {
  kind: LegacyEvidenceKind
  identifier: string | null
  path: string
  version: number | null
  classification: "legacy-old-goal-evidence"
  message: string
}

export interface ValidationStartView {
  output_hash: string
  pending: InterviewRegistryEntry[]
  stale: InterviewRegistryEntry[]
  legacy: LegacyEvidence[]
}

export interface ValidationContextView {
  report: InterviewReport
  manifest: InterviewPacketManifest
}

export interface ValidationView {
  report_id: string
  status: QualityGateOutcome
  summary: string
  path: string
  gate: QualityGate
  actionable_suggestions: string[]
}

export interface ActiveInterview {
  reportId: string
  directory: string
  subjectName: string
  scope: string
  outputHash: string
  packet: BlindPacket
  sourceVerification: InterviewSourceVerification | null
  packetManifest: InterviewPacketManifest | null
  sectionsRead: string[]
  source: SourceBrowser
  phase: InterviewPhase
  tasks: ReviewerTask[]
  responses: InterviewResponse[]
  report: InterviewReport | null
  reportPath: string | null
}

export interface ValidationGateServiceOptions {
  analyzer?: SubjectAnalysis
  now?: () => string
}

export interface InterviewServiceOptions {
  packetBuilder?: PacketBuilder
  analyzer?: SubjectAnalysis
  assets?: WorkbenchAssetManager
  now?: () => string
  reportId?: () => string
}

export type InterviewSourceListView = SourceListView
export type InterviewSourceReadView = SourceReadView
export type InterviewSourceSearchView = SourceSearchView
