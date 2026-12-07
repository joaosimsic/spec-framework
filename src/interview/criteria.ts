export const GATE_CRITERIA = [
  "gap-still-present",
  "answer-improvement",
  "implementation-worth",
  "evidence-strength",
  "scope-safety",
  "novelty",
] as const

export type GateCriterionName = (typeof GATE_CRITERIA)[number]

export const GATE_PASS_SCORE = 2

export const QUESTION_CATEGORIES = [
  "purpose",
  "composition",
  "responsibilities",
  "interactions",
  "boundaries",
  "data_and_externals",
  "behavior",
] as const

export type QuestionCategory = (typeof QUESTION_CATEGORIES)[number]

export const SUGGESTION_TARGETS = [
  "analysis",
  "architecture",
  "flows",
  "presentation",
  "workbench",
  "specification",
  "unknown",
] as const

export type SuggestionTarget = (typeof SUGGESTION_TARGETS)[number]

export const SUGGESTION_EFFORTS = ["small", "medium", "large"] as const

export type SuggestionEffort = (typeof SUGGESTION_EFFORTS)[number]

export const SUGGESTION_RISKS = ["low", "medium", "high"] as const

export type SuggestionRisk = (typeof SUGGESTION_RISKS)[number]

export const ANSWER_CORRECTNESS = [
  "correct",
  "partial",
  "incorrect",
  "unanswerable",
  "unfair",
] as const

export type AnswerCorrectness = (typeof ANSWER_CORRECTNESS)[number]
