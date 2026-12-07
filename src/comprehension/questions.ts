export const COMPREHENSION_QUESTIONS = [
  "purpose",
  "composition",
  "responsibilities",
  "interactions",
  "boundaries",
] as const

export type ComprehensionQuestion = (typeof COMPREHENSION_QUESTIONS)[number]

export const COMPREHENSION_PROMPTS: Record<ComprehensionQuestion, string> = {
  purpose: "What is the system for?",
  composition: "What are the system's major capabilities and components?",
  responsibilities: "What is each capability or component responsible for?",
  interactions: "How do the capabilities interact, and what flows through them?",
  boundaries: "What data stores, external systems, and unknowns bound the system?",
}

export function isComprehensionQuestion(value: string): value is ComprehensionQuestion {
  return COMPREHENSION_QUESTIONS.includes(value as ComprehensionQuestion)
}
