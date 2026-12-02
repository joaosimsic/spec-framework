export const REFINEMENT_CRITERIA = [
  "component-model",
  "behavior-and-flow-accuracy",
  "data-and-external-boundaries",
  "package-and-interface-accuracy",
  "coverage-completeness",
  "usefulness-for-human-engineer",
  "evidence-traceability",
  "confidence-calibration",
] as const

export type CriterionName = (typeof REFINEMENT_CRITERIA)[number]

export function isCriterionName(value: string): value is CriterionName {
  return REFINEMENT_CRITERIA.includes(value as CriterionName)
}
