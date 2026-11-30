import Ajv from "ajv"
import { fail, ok, type Result } from "../core/result"
import {
  TARGET_DESIGN_VERSION,
  TARGET_ELEMENT_KINDS,
  TARGET_RELATION_KINDS,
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

export class TargetDesignValidator {
  private readonly validate = new Ajv({ allErrors: true, strict: false }).compile(DESIGN_SCHEMA)

  check(design: TargetDesign): Result<TargetDesign, string> {
    if (!this.validate(design)) {
      const error = this.validate.errors?.[0]

      return fail(
        error === undefined ? "target design is invalid" : `${error.instancePath} ${error.message}`,
      )
    }

    const elementIds = new Set(design.elements.map((item) => item.id))
    if (elementIds.size !== design.elements.length) return fail("duplicate element id")

    const relationIds = new Set(design.relations.map((item) => item.id))
    if (relationIds.size !== design.relations.length) return fail("duplicate relation id")

    for (const item of design.elements) {
      if (item.parent_id !== null && !elementIds.has(item.parent_id))
        return fail(`missing element parent ${item.parent_id}`)
    }
    for (const item of design.relations) {
      if (!elementIds.has(item.source_id)) return fail(`missing relation source ${item.source_id}`)
      if (!elementIds.has(item.target_id)) return fail(`missing relation target ${item.target_id}`)
      if (item.source_id === item.target_id) return fail(`relation loops to itself ${item.id}`)
    }

    return ok(design)
  }
}
