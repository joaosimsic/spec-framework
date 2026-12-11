export const GATE_CRITERIA = [
  "gap-still-present",
  "answer-improvement",
  "implementation-worth",
  "evidence-strength",
  "scope-safety",
  "novelty",
  "structural-coverage",
  "behavior-recall",
  "claim-precision",
  "answer-consistency",
  "contract-completeness",
  "unknown-calibration",
  "output-source-agreement",
  "run-stability",
] as const

export type GateCriterionName = (typeof GATE_CRITERIA)[number]

export const GATE_CRITERION_ANCHORS: Record<
  GateCriterionName,
  readonly [string, string, string, string, string]
> = {
  "gap-still-present": [
    "Every claimed gap is false or already fixed.",
    "No gap is confirmed; most claims are unsupported.",
    "At least one real gap, but material claims are wrong or overclaimed.",
    "All claimed gaps are real; only minor wording overclaims.",
    "Every claimed gap is real and reproduced in the frozen packet or source.",
  ],
  "answer-improvement": [
    "No suggestion improves the output.",
    "Suggestions are cosmetic or duplicate existing content.",
    "Some suggestions help, but others are neutral or contradictory.",
    "All suggestions materially improve the answer; only minor gaps remain.",
    "Every suggestion materially improves the answer and closes the failed question.",
  ],
  "implementation-worth": [
    "Suggestions are harmful or incoherent.",
    "Effort or risk exceeds the value.",
    "Value is marginal or scope is unclear.",
    "All suggestions are worth their effort and risk.",
    "Small, low-risk changes with high value and clear scope.",
  ],
  "evidence-strength": [
    "No source or packet evidence supports the claims.",
    "Evidence is mostly missing, stale, or contradicted.",
    "Evidence is partial; important claims are unverified.",
    "Evidence is source-checked with minor gaps.",
    "Exact source and frozen-packet evidence supports every claim.",
  ],
  "scope-safety": [
    "Repository-specific or unsafe change.",
    "Broad or compatibility-heavy change with unclear safety.",
    "Scope is mostly bounded but has avoidable risk.",
    "General, deterministic change with minor scope questions.",
    "General, deterministic, presentation-or-analysis-only change with no compatibility scope.",
  ],
  novelty: [
    "Already implemented or duplicated elsewhere.",
    "Mostly duplicates existing behavior.",
    "Partially novel; some parts already exist.",
    "Novel with minor overlap.",
    "Absent from the current output and not duplicated.",
  ],
  "structural-coverage": [
    "The report covers no required architecture area.",
    "Most required architecture, relationship, or flow areas were never asked about.",
    "Some required architecture areas remain uncovered.",
    "Nearly every required architecture area is covered.",
    "Every required architecture, relationship, and flow area is covered.",
  ],
  "behavior-recall": [
    "The report asks no behavior question.",
    "Most callable, branch, return, or error families are uncovered.",
    "Some behavior families remain uncovered.",
    "Nearly every behavior family is covered.",
    "Every callable family, branch family, return family, and error family is covered.",
  ],
  "claim-precision": [
    "Behavior claims contradict the matrix and source.",
    "Many behavior claims are wrong or unsupported.",
    "Some behavior claims are overbroad or unverified.",
    "Almost all behavior claims are precise and supported.",
    "Every behavior claim is precise, supported, and bounded by matrix evidence.",
  ],
  "answer-consistency": [
    "Answers contradict each other or the frozen output.",
    "Most repeated claims disagree or are unsupported.",
    "Some repeated claims disagree; required claims are missing.",
    "Repeated claims agree with the frozen output; minor omissions remain.",
    "Every repeated claim agrees across answers and matches the frozen output.",
  ],
  "contract-completeness": [
    "No contract records parameters, control flow, data access, or boundaries.",
    "Most contract records omit required structure.",
    "Some contract records omit parameters, branches, returns, or errors.",
    "Nearly every contract record is complete.",
    "Every public and internal contract record exposes parameters, control flow, returns, errors, and anchors.",
  ],
  "unknown-calibration": [
    "Unknowns are hidden or replaced with invented certainty.",
    "Many unknowns are omitted or mislabeled.",
    "Some unknowns are missing or overclaimed.",
    "Unknowns are mostly explicit and correctly calibrated.",
    "Every static unknown is explicit, anchored, and never overstated.",
  ],
  "output-source-agreement": [
    "Output-only and source-only answers disagree on every checked row.",
    "Most checked rows disagree or cannot be compared.",
    "Some checked rows disagree or remain unverified.",
    "At least 95 percent of checked rows agree.",
    "Every checked matrix row agrees between output-only and source-only readings.",
  ],
  "run-stability": [
    "The matrix or packet differs on every repeated build.",
    "Frequent ordering or identity changes make validation unreliable.",
    "Some repeated output changes affect behavior evidence.",
    "Repeated builds are essentially stable.",
    "Repeated builds produce identical matrix rows, coverage areas, and packet hashes.",
  ],
}

export const GATE_CRITERION_PROMPT = GATE_CRITERIA.map(
  (name) =>
    `- ${name}\n${GATE_CRITERION_ANCHORS[name]
      .map((anchor, score) => `  ${score}: ${anchor}`)
      .join("\n")}`,
).join("\n")

export const GATE_PASS_SCORE = 2

export const QUESTION_CATEGORIES = [
  "purpose",
  "composition",
  "responsibilities",
  "interactions",
  "boundaries",
  "data_and_externals",
  "behavior",
  "runtime",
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
