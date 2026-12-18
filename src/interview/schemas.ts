import {
  REVIEWER_TASK_CATEGORIES,
  REVIEWER_TASK_TOPIC_IDS,
  SUGGESTION_EFFORTS,
  SUGGESTION_RISKS,
  SUGGESTION_TARGETS,
} from "./quality"

const nonEmptyString = { type: "string", minLength: 1 } as const

function boundedString(maximum: number): { type: "string"; minLength: 1; maxLength: number } {
  return { type: "string", minLength: 1, maxLength: maximum }
}

const promptString = boundedString(500)
const summaryString = boundedString(4000)
const whyString = boundedString(2000)
const titleString = boundedString(200)
const changeString = boundedString(2000)
const expectedOutputString = boundedString(2000)
const noteString = boundedString(1000)
const scopeString = boundedString(500)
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

export const TASKS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "scope", "tasks"],
  properties: {
    version: { const: 2 },
    scope: scopeString,
    tasks: {
      type: "array",
      minItems: 3,
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "topic", "category", "prompt", "evidence", "key_information"],
        properties: {
          id: nonEmptyString,
          topic: { type: "string", enum: [...REVIEWER_TASK_TOPIC_IDS] },
          category: { type: "string", enum: [...REVIEWER_TASK_CATEGORIES] },
          prompt: promptString,
          evidence: evidenceList,
          key_information: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["fact", "surface_location"],
              properties: {
                fact: boundedString(500),
                surface_location: boundedString(200),
              },
            },
          },
        },
      },
    },
  },
} as const

export const RESPONSES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "responses"],
  properties: {
    version: { const: 2 },
    responses: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "task_id",
          "summary",
          "requires_source",
          "evidence_sections",
          "claims",
          "information_gaps",
          "explicit_unknowns",
        ],
        properties: {
          task_id: nonEmptyString,
          summary: summaryString,
          requires_source: { type: "boolean" },
          evidence_sections: evidenceSectionList,
          claims: {
            type: "array",
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["id", "text", "section_id"],
              properties: {
                id: nonEmptyString,
                text: boundedString(1000),
                section_id: nonEmptyString,
              },
            },
          },
          information_gaps: {
            type: "array",
            maxItems: 20,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["kind", "description", "surface_location"],
              properties: {
                kind: { type: "string", enum: ["missing", "hidden"] },
                description: boundedString(1000),
                surface_location: {
                  type: ["string", "null"],
                  maxLength: 200,
                },
              },
            },
          },
          explicit_unknowns: {
            type: "array",
            maxItems: 20,
            items: boundedString(500),
          },
        },
      },
    },
  },
} as const

export const SOURCE_VERIFICATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "rows"],
  properties: {
    version: { const: 2 },
    rows: {
      type: "array",
      minItems: 0,
      maxItems: 500,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["claim_id", "verdict", "excerpt", "evidence"],
        properties: {
          claim_id: nonEmptyString,
          verdict: {
            type: "string",
            enum: ["supported", "unsupported", "contradicted", "unknown"],
          },
          excerpt: { type: "string", maxLength: 1000 },
          evidence: evidenceList,
        },
      },
    },
  },
} as const

export const ASSESSMENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "assessments", "suggestions"],
  properties: {
    version: { const: 2 },
    assessments: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["task_id", "outcome", "fair", "why", "evidence", "evidence_sections"],
        properties: {
          task_id: nonEmptyString,
          outcome: {
            type: "string",
            enum: ["completed", "not_completed", "not_answerable_from_output"],
          },
          fair: { type: "boolean" },
          why: whyString,
          evidence: evidenceList,
          evidence_sections: evidenceSectionList,
        },
      },
    },
    suggestions: {
      type: "array",
      minItems: 0,
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "task_id",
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
          task_id: nonEmptyString,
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

export const GATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "packet_view_hash", "summary", "reasons", "suggestion_reviews"],
  properties: {
    version: { const: 2 },
    packet_view_hash: nonEmptyString,
    summary: boundedString(2000),
    reasons: { type: "array", minItems: 1, items: reasonString },
    suggestion_reviews: {
      type: "array",
      minItems: 0,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["suggestion_id", "actionable", "note"],
        properties: {
          suggestion_id: nonEmptyString,
          actionable: { type: "boolean" },
          note: noteString,
        },
      },
    },
  },
} as const
