import { fail, ok, type Result } from "../core/result"
import {
  GENERATED_LINEAGE_NODE_KINDS,
  GENERATED_LINEAGE_PATH_STATUSES,
  GENERATED_LINEAGE_STATE_OPERATIONS,
  GENERATED_LINEAGE_UNKNOWN_KINDS,
  type GeneratedLineage,
} from "./lineage"
import type { GeneratedConfidence } from "./types"

const CONFIDENCE = new Set<GeneratedConfidence>(["observed", "inferred", "ambiguous", "unknown"])
const NODE_KINDS = new Set<string>(GENERATED_LINEAGE_NODE_KINDS)
const PATH_STATUSES = new Set<string>(GENERATED_LINEAGE_PATH_STATUSES)
const UNKNOWN_KINDS = new Set<string>(GENERATED_LINEAGE_UNKNOWN_KINDS)
const STATE_OPERATIONS = new Set<string>(GENERATED_LINEAGE_STATE_OPERATIONS)

export class GeneratedLineageValidator {
  structure(value: unknown): Result<GeneratedLineage, string> {
    if (!this.isRecord(value)) return fail("generated spec has no lineage")
    if (!Array.isArray(value["nodes"])) return fail("generated lineage has no nodes")
    if (!Array.isArray(value["paths"])) return fail("generated lineage has no paths")
    for (const node of value["nodes"]) {
      const error = this.nodeError(node)
      if (error !== null) return fail(error)
    }
    for (const path of value["paths"]) {
      const error = this.pathError(path)
      if (error !== null) return fail(error)
    }

    return ok(value as unknown as GeneratedLineage)
  }

  private nodeError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated lineage node must be an object"
    if (!this.nonEmptyString(value["id"])) return "generated lineage node has no id"
    if (!NODE_KINDS.has(String(value["kind"]))) return "generated lineage node has invalid kind"
    if (!this.nullableString(value["ref"])) return "generated lineage node has invalid ref"
    if (!this.nonEmptyString(value["label"])) return "generated lineage node has no label"
    if (!this.stringArray(value["evidence"]) || value["evidence"].length === 0) {
      return "generated lineage node has no evidence"
    }
    if (!CONFIDENCE.has(value["confidence"] as GeneratedConfidence)) {
      return "generated lineage node has invalid confidence"
    }
    if (!this.stringArray(value["unknowns"])) {
      return "generated lineage node has invalid unknowns"
    }

    return null
  }

  private pathError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated lineage path must be an object"
    if (!this.nonEmptyString(value["id"])) return "generated lineage path has no id"
    if (!this.nonEmptyString(value["entry_point_id"])) {
      return "generated lineage path has no entry point"
    }
    if (!this.nonEmptyString(value["source_crossing_id"])) {
      return "generated lineage path has no source crossing"
    }
    if (!this.nullableString(value["sink_crossing_id"])) {
      return "generated lineage path has invalid sink crossing"
    }
    if (!PATH_STATUSES.has(String(value["status"])))
      return "generated lineage path has invalid status"
    if (!Array.isArray(value["steps"]) || value["steps"].length === 0) {
      return "generated lineage path has no steps"
    }
    for (const step of value["steps"]) {
      const error = this.stepError(step)
      if (error !== null) return error
    }
    if (!Array.isArray(value["unknowns"])) return "generated lineage path has invalid unknowns"
    for (const unknown of value["unknowns"]) {
      const error = this.unknownError(unknown)
      if (error !== null) return error
    }
    if (!this.stringArray(value["evidence"])) {
      return "generated lineage path has invalid evidence"
    }
    if (!CONFIDENCE.has(value["confidence"] as GeneratedConfidence)) {
      return "generated lineage path has invalid confidence"
    }
    if (
      value["status"] === "complete" &&
      (value["sink_crossing_id"] === null || value["unknowns"].length > 0)
    ) {
      return "complete generated lineage path must reach a sink with no unknowns"
    }
    if (value["sink_crossing_id"] === null && value["unknowns"].length === 0) {
      return "generated lineage path without a sink must carry an explicit unknown"
    }
    if (
      value["status"] === "truncated" &&
      !value["unknowns"].some(
        (unknown) => this.isRecord(unknown) && unknown["kind"] === "cutoff-limit",
      )
    ) {
      return "truncated generated lineage path must carry a cutoff-limit unknown"
    }

    return null
  }

  private stepError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated lineage step must be an object"
    if (!this.nonEmptyString(value["node_id"])) return "generated lineage step has no node"
    if (!this.branchValid(value["branch"])) return "generated lineage step has invalid branch"
    if (value["state"] !== null) {
      const state = value["state"]
      if (!this.isRecord(state)) return "generated lineage step has invalid state"
      if (!STATE_OPERATIONS.has(String(state["operation"]))) {
        return "generated lineage step has invalid state operation"
      }
      if (!this.nonEmptyString(state["target"])) {
        return "generated lineage step has no state target"
      }
      if (!this.nullableString(state["ref"])) {
        return "generated lineage step has invalid state ref"
      }
    }

    return null
  }

  private branchValid(value: unknown): boolean {
    if (!this.isRecord(value)) return false
    return (
      this.nullableString(value["condition"]) &&
      this.nullableString(value["case"]) &&
      this.nullableString(value["edge"])
    )
  }

  private unknownError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated lineage unknown must be an object"
    if (!UNKNOWN_KINDS.has(String(value["kind"]))) {
      return "generated lineage unknown has invalid kind"
    }
    if (!this.nullableString(value["node_id"])) {
      return "generated lineage unknown has invalid node"
    }
    if (!this.nonEmptyString(value["detail"])) {
      return "generated lineage unknown has no detail"
    }

    return null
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
