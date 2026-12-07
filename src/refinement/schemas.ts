import { REFINEMENT_CRITERIA } from "./criteria"
import { COMPREHENSION_QUESTIONS } from "../comprehension"
import { PACKET_DELTA_SECTIONS } from "./packet-delta"

const nonEmptyString = { type: "string", minLength: 1 } as const

const evidenceSchema = {
  type: "object",
  additionalProperties: false,
  required: ["path", "start_line", "end_line"],
  properties: {
    path: nonEmptyString,
    start_line: { type: "integer", minimum: 1 },
    end_line: { type: "integer", minimum: 1 },
    symbol: { type: "string" },
  },
} as const

const criterionSchema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "score", "note"],
  properties: {
    name: { type: "string", enum: [...REFINEMENT_CRITERIA] },
    score: { type: "integer", minimum: 0, maximum: 4 },
    note: { type: "string" },
  },
} as const

const issueSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "classification",
    "severity",
    "criterion",
    "output_claim",
    "reality",
    "evidence",
    "why_it_matters",
    "confidence",
  ],
  properties: {
    id: nonEmptyString,
    classification: {
      type: "string",
      enum: ["defect", "limitation", "design_tradeoff", "handoff"],
    },
    severity: { type: "string", enum: ["blocker", "major", "minor"] },
    criterion: { type: "string", enum: [...REFINEMENT_CRITERIA] },
    output_claim: nonEmptyString,
    reality: nonEmptyString,
    evidence: { type: "array", minItems: 1, items: evidenceSchema },
    why_it_matters: nonEmptyString,
    confidence: { type: "number", minimum: 0, maximum: 1 },
  },
} as const

export const BLIND_ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "version",
    "system_purpose",
    "answers",
    "components",
    "relations",
    "boundaries",
    "confusions",
  ],
  properties: {
    version: { const: 1 },
    system_purpose: nonEmptyString,
    answers: {
      type: "array",
      minItems: 0,
      maxItems: COMPREHENSION_QUESTIONS.length,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "answer", "clear"],
        properties: {
          question: { type: "string", enum: [...COMPREHENSION_QUESTIONS] },
          answer: nonEmptyString,
          clear: { type: "boolean" },
        },
      },
    },
    components: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "responsibility", "confidence"],
        properties: {
          name: nonEmptyString,
          responsibility: nonEmptyString,
          confidence: { type: "string", enum: ["observed", "inferred", "unclear"] },
        },
      },
    },
    relations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to", "kind"],
        properties: {
          from: nonEmptyString,
          to: nonEmptyString,
          kind: nonEmptyString,
        },
      },
    },
    boundaries: { type: "array", items: nonEmptyString },
    confusions: { type: "array", items: nonEmptyString },
  },
} as const

export const JUDGMENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "verdict", "summary", "criteria", "issues"],
  properties: {
    version: { const: 1 },
    verdict: { type: "string", enum: ["pass", "needs_refinement"] },
    summary: nonEmptyString,
    criteria: {
      type: "array",
      minItems: REFINEMENT_CRITERIA.length,
      maxItems: REFINEMENT_CRITERIA.length,
      items: criterionSchema,
    },
    issues: { type: "array", maxItems: 50, items: issueSchema },
  },
} as const

export const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "issues", "out_of_scope"],
  properties: {
    version: { const: 1 },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "judgment_id",
          "root_cause",
          "change",
          "reproduction",
          "expected_delta",
          "tests",
          "risk",
        ],
        properties: {
          judgment_id: nonEmptyString,
          root_cause: {
            type: "object",
            additionalProperties: false,
            required: ["module", "symbol", "explanation"],
            properties: {
              module: nonEmptyString,
              symbol: nonEmptyString,
              explanation: nonEmptyString,
            },
          },
          change: nonEmptyString,
          reproduction: nonEmptyString,
          expected_delta: {
            type: "array",
            minItems: 1,
            uniqueItems: true,
            items: { type: "string", enum: [...PACKET_DELTA_SECTIONS] },
          },
          tests: { type: "array", items: nonEmptyString },
          risk: nonEmptyString,
        },
      },
    },
    out_of_scope: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["judgment_id", "reason"],
        properties: {
          judgment_id: nonEmptyString,
          reason: nonEmptyString,
        },
      },
    },
  },
} as const

export const REVISION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["version", "summary", "issues_addressed", "tests_run", "remaining_risks"],
  properties: {
    version: { const: 1 },
    summary: nonEmptyString,
    issues_addressed: { type: "array", items: nonEmptyString },
    tests_run: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["command", "exit_code"],
        properties: {
          command: nonEmptyString,
          exit_code: { type: "integer" },
        },
      },
    },
    remaining_risks: { type: "array", items: nonEmptyString },
  },
} as const
