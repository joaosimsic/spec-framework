import Ajv from "ajv"
import { fail, ok, type Result } from "../core/result"
import {
  DESIGN_PROPOSAL_VERSION,
  TARGET_DESIGN_VERSION,
  TARGET_ELEMENT_KINDS,
  TARGET_RELATION_KINDS,
  type DesignOperation,
  type DesignProposalFile,
  type TargetDesign,
} from "./types"

const element = {
  type: "object",
  required: ["id", "name", "kind", "parent_id", "responsibility", "notes", "anchors"],
  properties: {
    id: { type: "string", minLength: 1 },
    name: { type: "string", minLength: 1 },
    kind: { enum: [...TARGET_ELEMENT_KINDS] },
    parent_id: { type: ["string", "null"] },
    responsibility: { type: "string", minLength: 1 },
    notes: { type: "string" },
    anchors: { type: "array", items: { type: "string", minLength: 1 } },
  },
  additionalProperties: false,
}

const relation = {
  type: "object",
  required: ["id", "source_id", "target_id", "kind", "note"],
  properties: {
    id: { type: "string", minLength: 1 },
    source_id: { type: "string", minLength: 1 },
    target_id: { type: "string", minLength: 1 },
    kind: { enum: [...TARGET_RELATION_KINDS] },
    note: { type: "string" },
  },
  additionalProperties: false,
}

const DESIGN_SCHEMA = {
  type: "object",
  required: ["version", "name", "elements", "relations"],
  properties: {
    version: { const: TARGET_DESIGN_VERSION },
    name: { type: "string" },
    elements: { type: "array", items: element },
    relations: { type: "array", items: relation },
  },
  additionalProperties: false,
} as const

const operation = {
  anyOf: [
    {
      type: "object",
      required: ["kind", "element"],
      properties: {
        kind: { const: "add_element" },
        element,
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["kind", "element_id", "element"],
      properties: {
        kind: { const: "update_element" },
        element_id: { type: "string", minLength: 1 },
        element,
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["kind", "element_id"],
      properties: {
        kind: { const: "remove_element" },
        element_id: { type: "string", minLength: 1 },
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["kind", "relation"],
      properties: {
        kind: { const: "add_relation" },
        relation,
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["kind", "relation_id", "relation"],
      properties: {
        kind: { const: "update_relation" },
        relation_id: { type: "string", minLength: 1 },
        relation,
      },
      additionalProperties: false,
    },
    {
      type: "object",
      required: ["kind", "relation_id"],
      properties: {
        kind: { const: "remove_relation" },
        relation_id: { type: "string", minLength: 1 },
      },
      additionalProperties: false,
    },
  ],
}

const proposal = {
  type: "object",
  required: ["id", "operation", "rationale", "status", "created_at", "decided_at"],
  properties: {
    id: { type: "string", minLength: 1 },
    title: { type: "string", minLength: 1 },
    operation,
    rationale: { type: "string", minLength: 1 },
    status: { enum: ["pending", "accepted", "rejected"] },
    created_at: { type: "string", minLength: 1 },
    decided_at: { type: ["string", "null"] },
  },
  additionalProperties: false,
}

const PROPOSAL_FILE_SCHEMA = {
  type: "object",
  required: ["version", "proposals"],
  properties: {
    version: { const: DESIGN_PROPOSAL_VERSION },
    proposals: { type: "array", items: proposal },
  },
  additionalProperties: false,
} as const

export class TargetDesignValidator {
  private readonly validate = new Ajv({ allErrors: true, strict: false }).compile(DESIGN_SCHEMA)

  check(design: unknown): Result<TargetDesign, string> {
    if (!this.validate(design)) {
      const error = this.validate.errors?.[0]

      return fail(
        error === undefined ? "target design is invalid" : `${error.instancePath} ${error.message}`,
      )
    }

    const validatedDesign = design as TargetDesign
    const elementIds = new Set(validatedDesign.elements.map((item) => item.id))
    if (elementIds.size !== validatedDesign.elements.length) return fail("duplicate element id")

    const relationIds = new Set(validatedDesign.relations.map((item) => item.id))
    if (relationIds.size !== validatedDesign.relations.length) return fail("duplicate relation id")

    for (const item of validatedDesign.elements) {
      if (item.parent_id !== null && !elementIds.has(item.parent_id))
        return fail(`missing element parent ${item.parent_id}`)
    }
    for (const item of validatedDesign.relations) {
      if (!elementIds.has(item.source_id)) return fail(`missing relation source ${item.source_id}`)
      if (!elementIds.has(item.target_id)) return fail(`missing relation target ${item.target_id}`)
      if (item.source_id === item.target_id) return fail(`relation loops to itself ${item.id}`)
    }

    return ok(validatedDesign)
  }
}

export class DesignOperationValidator {
  private readonly validate = new Ajv({ allErrors: true, strict: false }).compile(operation)

  check(proposedOperation: unknown): Result<DesignOperation, string> {
    if (!this.validate(proposedOperation)) {
      const error = this.validate.errors?.[0]

      return fail(
        error === undefined
          ? "proposal operation is invalid"
          : `${error.instancePath} ${error.message}`,
      )
    }

    return ok(proposedOperation as DesignOperation)
  }
}

export class DesignProposalFileValidator {
  private readonly validate = new Ajv({ allErrors: true, strict: false }).compile(
    PROPOSAL_FILE_SCHEMA,
  )

  check(file: unknown): Result<DesignProposalFile, string> {
    if (!this.validate(file)) {
      const error = this.validate.errors?.[0]

      return fail(
        error === undefined ? "proposal file is invalid" : `${error.instancePath} ${error.message}`,
      )
    }

    const validatedFile = file as DesignProposalFile
    const proposalIds = new Set(validatedFile.proposals.map((item) => item.id))
    if (proposalIds.size !== validatedFile.proposals.length) return fail("duplicate proposal id")

    return ok(validatedFile)
  }
}
