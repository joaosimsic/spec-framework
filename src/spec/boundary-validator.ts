import { fail, ok, type Result } from "../core/result"
import {
  GENERATED_BOUNDARY_BASES,
  GENERATED_BOUNDARY_CHANNELS,
  GENERATED_BOUNDARY_DIRECTIONS,
  GENERATED_BOUNDARY_ENDPOINT_KINDS,
  GENERATED_BOUNDARY_OPERATIONS,
  GENERATED_BOUNDARY_RESOLUTIONS,
  GENERATED_BOUNDARY_ROLES,
  GENERATED_BOUNDARY_TARGET_REASONS,
  GENERATED_BOUNDARY_TARGET_STATUSES,
  type GeneratedBoundaries,
} from "./boundaries"
import type { GeneratedConfidence } from "./types"

const CONFIDENCE = new Set<GeneratedConfidence>(["observed", "inferred", "ambiguous", "unknown"])
const KINDS = new Set<string>(GENERATED_BOUNDARY_ENDPOINT_KINDS)
const CHANNELS = new Set<string>(GENERATED_BOUNDARY_CHANNELS)
const STATUSES = new Set<string>(GENERATED_BOUNDARY_TARGET_STATUSES)
const REASONS = new Set<string>(GENERATED_BOUNDARY_TARGET_REASONS)
const ROLES = new Set<string>(GENERATED_BOUNDARY_ROLES)
const DIRECTIONS = new Set<string>(GENERATED_BOUNDARY_DIRECTIONS)
const OPERATIONS = new Set<string>(GENERATED_BOUNDARY_OPERATIONS)
const RESOLUTIONS = new Set<string>(GENERATED_BOUNDARY_RESOLUTIONS)
const BASES = new Set<string>(GENERATED_BOUNDARY_BASES)

export class GeneratedBoundaryValidator {
  structure(value: unknown): Result<GeneratedBoundaries, string> {
    if (!this.isRecord(value)) return fail("generated spec has no boundaries")
    if (!Array.isArray(value["endpoints"])) return fail("generated boundaries have no endpoints")
    if (!Array.isArray(value["crossings"])) return fail("generated boundaries have no crossings")
    for (const endpoint of value["endpoints"]) {
      const error = this.endpointError(endpoint)
      if (error !== null) return fail(error)
    }
    for (const crossing of value["crossings"]) {
      const error = this.crossingError(crossing)
      if (error !== null) return fail(error)
    }

    return ok(value as unknown as GeneratedBoundaries)
  }

  private endpointError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated boundary endpoint must be an object"
    if (!this.nonEmptyString(value["id"])) return "generated boundary endpoint has no id"
    if (!KINDS.has(String(value["kind"]))) return "generated boundary endpoint has invalid kind"
    if (!CHANNELS.has(String(value["channel"]))) {
      return "generated boundary endpoint has invalid channel"
    }
    const targetError = this.targetError(value["target"])
    if (targetError !== null) return targetError
    if (!this.stringArray(value["roles"]) || value["roles"].length === 0) {
      return "generated boundary endpoint has no roles"
    }
    if (value["roles"].some((role) => !ROLES.has(role))) {
      return "generated boundary endpoint has invalid role"
    }
    if (!this.nonEmptyString(value["label"])) return "generated boundary endpoint has no label"
    if (!this.stringArray(value["evidence"]) || value["evidence"].length === 0) {
      return "generated boundary endpoint has no evidence"
    }
    if (!CONFIDENCE.has(value["confidence"] as GeneratedConfidence)) {
      return "generated boundary endpoint has invalid confidence"
    }
    if (!this.stringArray(value["unknowns"])) {
      return "generated boundary endpoint has invalid unknowns"
    }

    return null
  }

  private crossingError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated boundary crossing must be an object"
    if (!this.nonEmptyString(value["id"])) return "generated boundary crossing has no id"
    if (!this.nonEmptyString(value["endpoint_id"])) {
      return "generated boundary crossing has no endpoint"
    }
    if (!ROLES.has(String(value["role"]))) return "generated boundary crossing has invalid role"
    if (!DIRECTIONS.has(String(value["direction"]))) {
      return "generated boundary crossing has invalid direction"
    }
    if (
      (value["role"] === "source" && value["direction"] !== "in") ||
      (value["role"] === "sink" && value["direction"] !== "out")
    ) {
      return "generated boundary crossing direction does not match role"
    }
    if (!this.ownerValid(value["owner"])) {
      return `generated boundary crossing has invalid owner: ${String(value["id"])}`
    }
    if (!OPERATIONS.has(String(value["operation"]))) {
      return "generated boundary crossing has invalid operation"
    }
    if (!RESOLUTIONS.has(String(value["resolution"]))) {
      return "generated boundary crossing has invalid resolution"
    }
    if (!BASES.has(String(value["basis"]))) return "generated boundary crossing has invalid basis"
    if (!this.stringArray(value["evidence"]) || value["evidence"].length === 0) {
      return "generated boundary crossing has no evidence"
    }
    if (!CONFIDENCE.has(value["confidence"] as GeneratedConfidence)) {
      return "generated boundary crossing has invalid confidence"
    }
    if (!this.stringArray(value["unknowns"])) {
      return "generated boundary crossing has invalid unknowns"
    }

    return null
  }

  private targetError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated boundary endpoint has no target"
    if (!STATUSES.has(String(value["status"])))
      return "generated boundary target has invalid status"
    if (value["identity"] !== null && typeof value["identity"] !== "string") {
      return "generated boundary target has invalid identity"
    }
    if (value["reason"] !== null && !REASONS.has(String(value["reason"]))) {
      return "generated boundary target has invalid reason"
    }
    if (value["status"] === "resolved") {
      if (!this.nonEmptyString(value["identity"]) || value["reason"] !== null) {
        return "resolved boundary target must have identity and no reason"
      }
      return null
    }
    if (value["status"] === "unresolved") {
      if (value["identity"] !== null || value["reason"] === null) {
        return "unresolved boundary target must have reason and no identity"
      }
    }

    return null
  }

  private ownerValid(value: unknown): boolean {
    if (!this.isRecord(value)) return false
    if (!this.nullableString(value["component_id"])) return false
    if (!this.nullableString(value["symbol_id"])) return false
    if (!this.nullableString(value["interface_id"])) return false
    return value["component_id"] !== null || value["symbol_id"] !== null
  }

  private nullableString(value: unknown): boolean {
    return value === null || this.nonEmptyString(value)
  }

  private nonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== ""
  }

  private stringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string")
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
