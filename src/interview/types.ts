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
  EquivalenceCoverage,
  EquivalenceMetrics,
  EquivalenceReport,
  EquivalenceThresholds,
} from "../equivalence"
import type {
  AnswerCorrectness,
  GateCriterionName,
  QuestionCategory,
  SuggestionEffort,
  SuggestionRisk,
  SuggestionTarget,
} from "./criteria"

export type InterviewPhase = "questions" | "answers" | "assessment" | "reported"

export type InterviewStatus = "interviewed" | "validated" | "rejected" | "stale"

export type QuestionKind = "anchor" | "dynamic"

export interface QuestionEvidence {
  path: string
  start_line: number
  end_line: number
}

export interface InterviewQuestion {
  id: string
  kind: QuestionKind
  category: QuestionCategory
  prompt: string
  evidence: QuestionEvidence[]
  matrix_row_ids: string[]
}

export interface InterviewClaim {
  key: string
  value: string
  section_id: string
}

export interface InterviewAnswer {
  question_id: string
  answer: string
  clear: boolean
  answerable_from_output: boolean
  evidence_sections?: string[]
  claims: InterviewClaim[]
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

export interface InterviewGrade {
  question_id: string
  correctness: AnswerCorrectness
  fair: boolean
  score: number
  why: string
  evidence: QuestionEvidence[]
  evidence_sections: string[]
}

export interface InterviewGradingContextView {
  report_id: string
  packet_view_hash: string
  manifest: InterviewPacketManifest
  questions: InterviewQuestion[]
  answers: InterviewAnswer[]
}

export interface InterviewSuggestion {
  id: string
  question_id: string
  title: string
  change: string
  expected_output: string
  target: SuggestionTarget
  effort: SuggestionEffort
  risk: SuggestionRisk
  evidence: QuestionEvidence[]
}

export interface InterviewMetrics {
  output_awareness: number
  question_awareness: number
  coverage: number
  overall: number
}

export type InterviewSourceVerdict =
  "represented" | "missing" | "wrong" | "unknown" | "not_applicable"

export type InterviewSourceComparison =
  "match" | "mismatch" | "absent" | "unknown" | "not_applicable"

export type InterviewSourceSamplePolicy = "bounded-discrepancies-and-area-sample"

export interface InterviewSourceReviewRow {
  row_id: string
  verdict: InterviewSourceVerdict
  expected_excerpt: string
  observed_excerpt: string
  comparison: InterviewSourceComparison
  answer: string
  evidence: QuestionEvidence[]
}

export interface InterviewSourceReview {
  version: 1
  matrix_hash: string
  sample_policy: InterviewSourceSamplePolicy
  rows: InterviewSourceReviewRow[]
}

export interface InterviewSourceAgreementMismatch {
  row_id: string
  expected: string
  verdict: InterviewSourceVerdict
}

export interface InterviewSourceAgreement {
  reviewed_rows: number
  matched_rows: number
  mismatched_rows: number
  unknown_rows: number
  agreement: number
  mismatches: InterviewSourceAgreementMismatch[]
}

export interface InterviewSourceReviewRef extends InterviewSourceAgreement {
  path: string
  hash: string
  sample_policy: InterviewSourceSamplePolicy
  required_rows: number
}

export interface InterviewSourceRowView {
  row_id: string
  level: EquivalenceReport["rows"][number]["level"]
  category: string
  expected: string
  source_anchor: EquivalenceReport["rows"][number]["source_anchor"]
  scope: EquivalenceReport["rows"][number]["scope"]
}

export interface InterviewEquivalenceRef {
  matrix_path: string
  hash: string
  source_hash: string
  inventory_hash: string
  snapshot_id: string
  commit: string
  spec_version: number
  metrics: EquivalenceMetrics
  coverage: EquivalenceCoverage
  thresholds: EquivalenceThresholds
}

export interface InterviewReport {
  version: 1
  report_id: string
  created_at: string
  subject_name: string
  output_hash: string
  packet: BlindPacket
  packet_view?: InterviewPacketViewRef
  equivalence: InterviewEquivalenceRef
  source_review: InterviewSourceReviewRef
  status: InterviewStatus
  questions: InterviewQuestion[]
  answers: InterviewAnswer[]
  grades: InterviewGrade[]
  suggestions: InterviewSuggestion[]
  metrics: InterviewMetrics
}

export interface InterviewState {
  version: 1
  report_id: string
  subject_name: string
  output_hash: string
  packet: BlindPacket
  matrix: EquivalenceReport
  source_review: InterviewSourceReview | null
  phase: InterviewPhase
  questions: InterviewQuestion[]
  answers: InterviewAnswer[]
  report_path: string | null
}

export interface InterviewRegistryEntry {
  report_id: string
  status: InterviewStatus
  created_at: string
  updated_at: string
  subject_name: string
  output_hash: string
  packet_view_hash?: string | null
  matrix_hash?: string | null
  source_review_hash?: string | null
  output_awareness: number
  question_awareness: number
  overall: number
  verdict: string | null
  message: string | null
}

export interface InterviewRegistry {
  version: 1
  reports: InterviewRegistryEntry[]
}

export interface InterviewQuestionPayload {
  version: 1
  questions: Array<{
    id: string
    category: QuestionCategory
    prompt: string
    evidence: QuestionEvidence[]
    matrix_row_ids: string[]
  }>
}

export interface InterviewAnswerPayload {
  version: 1
  answers: InterviewAnswer[]
}

export interface InterviewAssessmentPayload {
  version: 1
  grades: InterviewGrade[]
  suggestions: InterviewSuggestion[]
}

export interface ValidationCriterion {
  name: GateCriterionName
  score: number
  note: string
}

export interface ValidationSuggestionReview {
  suggestion_id: string
  improve: boolean
  worth_implementing: boolean
  note: string
}

export interface ValidationGate {
  version: 1
  verdict: "validated" | "rejected"
  packet_view_hash: string
  matrix_hash: string
  summary: string
  criteria: ValidationCriterion[]
  reasons: string[]
  suggestions: ValidationSuggestionReview[]
}

export interface InterviewStatusView {
  report_id: string
  phase: InterviewPhase
  output_hash: string
  subject_name: string
  questions: number
  answers: number
  grades: number
  suggestions: number
  packet_view_hash: string | null
  matrix_rows: number
  matrix_required_areas: number
  matrix_covered_areas: number
  matrix_percent: number
  source_review_rows: number
  source_review_required: number
  source_agreement: number
  source_matched: number
  source_mismatched: number
  source_unknown: number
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
  kind: "questions" | "answers"
  text: string
}

export interface ValidationStartView {
  output_hash: string
  pending: InterviewRegistryEntry[]
  stale: InterviewRegistryEntry[]
}

export interface ValidationContextView {
  report: InterviewReport
  manifest: InterviewPacketManifest
}

export interface ValidationView {
  report_id: string
  status: InterviewStatus
  summary: string
  path: string
  gate: ValidationGate
  actionable_suggestions: string[]
}

export interface ActiveInterview {
  reportId: string
  directory: string
  subjectName: string
  outputHash: string
  packet: BlindPacket
  matrix: EquivalenceReport
  sourceReview: InterviewSourceReview | null
  packetManifest: InterviewPacketManifest | null
  sectionsRead: string[]
  source: SourceBrowser
  phase: InterviewPhase
  questions: InterviewQuestion[]
  answers: InterviewAnswer[]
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
