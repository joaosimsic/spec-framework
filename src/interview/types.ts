import type {
  BlindPacket,
  PacketBuilder,
  SourceBrowser,
  SourceListView,
  SourceReadView,
  SourceSearchView,
  SubjectAnalysis,
  WorkbenchAssetManager,
} from "../refinement"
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
}

export interface InterviewAnswer {
  question_id: string
  answer: string
  clear: boolean
  answerable_from_output: boolean
  evidence_sections?: string[]
}

export interface InterviewPacketSection {
  id: string
  title: string
  bytes: number
  hash: string
  required: boolean
}

export interface InterviewPacketManifest {
  version: 1
  hash: string
  total_bytes: number
  sections: InterviewPacketSection[]
}

export interface InterviewPacketViewRef {
  hash: string
  manifest_path: string
  total_bytes: number
  sections_read: string[]
}

export interface InterviewPacketSectionView {
  id: string
  title: string
  text: string
  bytes: number
}

export interface InterviewGrade {
  question_id: string
  correctness: AnswerCorrectness
  fair: boolean
  score: number
  why: string
  evidence: QuestionEvidence[]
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

export interface InterviewReport {
  version: 1
  report_id: string
  created_at: string
  subject_name: string
  output_hash: string
  packet: BlindPacket
  packet_view?: InterviewPacketViewRef
  status: InterviewStatus
  questions: InterviewQuestion[]
  answers: InterviewAnswer[]
  grades: InterviewGrade[]
  suggestions: InterviewSuggestion[]
  metrics: InterviewMetrics
}

export interface InterviewRegistryEntry {
  report_id: string
  status: InterviewStatus
  created_at: string
  updated_at: string
  subject_name: string
  output_hash: string
  packet_view_hash?: string | null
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
}

export interface ActiveInterview {
  reportId: string
  directory: string
  subjectName: string
  outputHash: string
  packet: BlindPacket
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
