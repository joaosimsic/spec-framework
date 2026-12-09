import {
  ANSWER_CORRECTNESS,
  GATE_CRITERIA,
  QUESTION_CATEGORIES,
  SUGGESTION_EFFORTS,
  SUGGESTION_RISKS,
  SUGGESTION_TARGETS,
} from "./criteria"

const nonEmptyString = { type: "string", minLength: 1 } as const

function boundedString(maximum: number): { type: "string"; minLength: 1; maxLength: number } {
  return { type: "string", minLength: 1, maxLength: maximum }
}

const promptString = boundedString(300)
const answerString = boundedString(4000)
const whyString = boundedString(2000)
const titleString = boundedString(200)
const changeString = boundedString(2000)
const expectedOutputString = boundedString(2000)
const noteString = boundedString(1000)
const summaryString = boundedString(2000)
const reasonString = boundedString(500)
const evidenceSectionList = {
  type: "array",
  minItems: 1,
  maxItems: 20,
  items: nonEmptyString,
} as const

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

const evidenceList = {
  type: "array",
  minItems: 1,
  maxItems: 20,
  items: evidenceSchema,
} as const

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
        required: ["id", "category", "prompt", "evidence", "matrix_row_ids"],
        properties: {
          id: nonEmptyString,
          category: { type: "string", enum: [...QUESTION_CATEGORIES] },
          prompt: promptString,
          evidence: evidenceList,
          matrix_row_ids: {
            type: "array",
            minItems: 1,
            items: nonEmptyString,
          },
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
        required: [
          "question_id",
          "answer",
          "clear",
          "answerable_from_output",
          "evidence_sections",
          "claims",
        ],
        properties: {
          question_id: nonEmptyString,
          answer: answerString,
          clear: { type: "boolean" },
          answerable_from_output: { type: "boolean" },
          evidence_sections: evidenceSectionList,
          claims: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["key", "value", "section_id"],
              properties: {
                key: nonEmptyString,
                value: nonEmptyString,
                section_id: nonEmptyString,
              },
            },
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
        required: [
          "question_id",
          "correctness",
          "fair",
          "score",
          "why",
          "evidence",
          "evidence_sections",
        ],
        properties: {
          question_id: nonEmptyString,
          correctness: { type: "string", enum: [...ANSWER_CORRECTNESS] },
          fair: { type: "boolean" },
          score: { type: "integer", minimum: 0, maximum: 4 },
          why: whyString,
          evidence: evidenceList,
          evidence_sections: evidenceSectionList,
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
          title: titleString,
          change: changeString,
          expected_output: expectedOutputString,
          target: { type: "string", enum: [...SUGGESTION_TARGETS] },
          effort: { type: "string", enum: [...SUGGESTION_EFFORTS] },
          risk: { type: "string", enum: [...SUGGESTION_RISKS] },
          evidence: evidenceList,
        },
      },
    },
  },
} as const

export const SOURCE_REVIEW_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "matrix_hash", "sample_policy", "rows"],
  properties: {
    version: { const: 1 },
    matrix_hash: nonEmptyString,
    sample_policy: { const: "bounded-discrepancies-and-area-sample" },
    rows: {
      type: "array",
      minItems: 0,
      maxItems: 5000,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "row_id",
          "verdict",
          "expected_excerpt",
          "observed_excerpt",
          "comparison",
          "answer",
          "evidence",
        ],
        properties: {
          row_id: nonEmptyString,
          verdict: {
            type: "string",
            enum: ["represented", "missing", "wrong", "unknown", "not_applicable"],
          },
          expected_excerpt: { type: "string", maxLength: 500 },
          observed_excerpt: boundedString(1000),
          comparison: {
            type: "string",
            enum: ["match", "mismatch", "absent", "unknown", "not_applicable"],
          },
          answer: boundedString(2000),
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
    "matrix_hash",
    "summary",
    "criteria",
    "reasons",
    "suggestions",
  ],
  properties: {
    version: { const: 1 },
    verdict: { type: "string", enum: ["validated", "rejected"] },
    packet_view_hash: nonEmptyString,
    matrix_hash: nonEmptyString,
    summary: summaryString,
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
          note: noteString,
        },
      },
    },
    reasons: { type: "array", minItems: 1, items: reasonString },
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
          note: noteString,
        },
      },
    },
  },
} as const
