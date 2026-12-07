import {
  ANSWER_CORRECTNESS,
  GATE_CRITERIA,
  QUESTION_CATEGORIES,
  SUGGESTION_EFFORTS,
  SUGGESTION_RISKS,
  SUGGESTION_TARGETS,
} from "./criteria"

const nonEmptyString = { type: "string", minLength: 1 } as const

const evidenceSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path", "start_line", "end_line"],
  properties: {
    path: nonEmptyString,
    start_line: { type: "integer", minimum: 1 },
    end_line: { type: "integer", minimum: 1 },
  },
} as const

const evidenceList = { type: "array", minItems: 1, items: evidenceSchema } as const

export const QUESTIONS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "questions"],
  properties: {
    version: { const: 1 },
    questions: {
      type: "array",
      minItems: 3,
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "category", "prompt", "evidence"],
        properties: {
          id: nonEmptyString,
          category: { type: "string", enum: [...QUESTION_CATEGORIES] },
          prompt: nonEmptyString,
          evidence: evidenceList,
        },
      },
    },
  },
} as const

export const ANSWERS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "answers"],
  properties: {
    version: { const: 1 },
    answers: {
      type: "array",
      minItems: 5,
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question_id", "answer", "clear", "answerable_from_output", "evidence_sections"],
        properties: {
          question_id: nonEmptyString,
          answer: nonEmptyString,
          clear: { type: "boolean" },
          answerable_from_output: { type: "boolean" },
          evidence_sections: {
            type: "array",
            minItems: 1,
            items: nonEmptyString,
          },
        },
      },
    },
  },
} as const

export const ASSESSMENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "grades", "suggestions"],
  properties: {
    version: { const: 1 },
    grades: {
      type: "array",
      minItems: 5,
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question_id", "correctness", "fair", "score", "why", "evidence"],
        properties: {
          question_id: nonEmptyString,
          correctness: { type: "string", enum: [...ANSWER_CORRECTNESS] },
          fair: { type: "boolean" },
          score: { type: "integer", minimum: 0, maximum: 4 },
          why: nonEmptyString,
          evidence: evidenceList,
        },
      },
    },
    suggestions: {
      type: "array",
      minItems: 0,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "question_id",
          "title",
          "change",
          "expected_output",
          "target",
          "effort",
          "risk",
          "evidence",
        ],
        properties: {
          id: nonEmptyString,
          question_id: nonEmptyString,
          title: nonEmptyString,
          change: nonEmptyString,
          expected_output: nonEmptyString,
          target: { type: "string", enum: [...SUGGESTION_TARGETS] },
          effort: { type: "string", enum: [...SUGGESTION_EFFORTS] },
          risk: { type: "string", enum: [...SUGGESTION_RISKS] },
          evidence: evidenceList,
        },
      },
    },
  },
} as const

export const VALIDATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "version",
    "verdict",
    "packet_view_hash",
    "summary",
    "criteria",
    "reasons",
    "suggestions",
  ],
  properties: {
    version: { const: 1 },
    verdict: { type: "string", enum: ["validated", "rejected"] },
    packet_view_hash: nonEmptyString,
    summary: nonEmptyString,
    criteria: {
      type: "array",
      minItems: GATE_CRITERIA.length,
      maxItems: GATE_CRITERIA.length,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "score", "note"],
        properties: {
          name: { type: "string", enum: [...GATE_CRITERIA] },
          score: { type: "integer", minimum: 0, maximum: 4 },
          note: nonEmptyString,
        },
      },
    },
    reasons: { type: "array", minItems: 1, items: nonEmptyString },
    suggestions: {
      type: "array",
      minItems: 0,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["suggestion_id", "improve", "worth_implementing", "note"],
        properties: {
          suggestion_id: nonEmptyString,
          improve: { type: "boolean" },
          worth_implementing: { type: "boolean" },
          note: nonEmptyString,
        },
      },
    },
  },
} as const
