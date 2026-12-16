import { fail, ok, type Result } from "../core/result"
import {
  GENERATED_FINDING_CATEGORIES,
  GENERATED_FINDING_CHANGES,
  GENERATED_FINDING_FAMILIES,
  GENERATED_FINDING_SEVERITIES,
  type GeneratedFinding,
} from "./findings"
import type { GeneratedConfidence } from "./types"

const CATEGORIES = new Set<string>(GENERATED_FINDING_CATEGORIES)
const FAMILIES = new Set<string>(GENERATED_FINDING_FAMILIES)
const CHANGES = new Set<string>(GENERATED_FINDING_CHANGES)
const SEVERITIES = new Set<string>(GENERATED_FINDING_SEVERITIES)
const CONFIDENCE = new Set<GeneratedConfidence>(["observed", "inferred", "ambiguous", "unknown"])
const RUNTIME_CATEGORIES = new Set([
  "runtime_dead_behavior",
  "runtime_unexpected_path",
  "runtime_resolved_unknown",
])
const SCOPE_KEYS = [
  "entry_point_id",
  "component_id",
  "symbol_id",
  "lineage_path_id",
  "scenario_id",
  "session_id",
] as const

export class GeneratedFindingValidator {
  structure(values: unknown): Result<GeneratedFinding[], string> {
    if (!Array.isArray(values)) return fail("generated spec findings must be an array")
    const ids = new Set<string>()
    for (const value of values) {
      const error = this.findingError(value)
      if (error !== null) return fail(error)
      const finding = value as GeneratedFinding
      if (ids.has(finding.id)) return fail(`duplicate finding identity '${finding.id}'`)
      ids.add(finding.id)
    }

    return ok(values as GeneratedFinding[])
  }

  private findingError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated finding must be an object"
    if (!this.nonEmptyString(value["id"])) return "generated finding has no id"
    if (!this.nonEmptyString(value["rule_id"])) return "generated finding has no rule_id"
    if (!CATEGORIES.has(String(value["category"]))) return "generated finding has invalid category"
    if (!FAMILIES.has(String(value["family"]))) return "generated finding has invalid family"
    if (!this.nonEmptyString(value["title"])) return "generated finding has no title"
    if (!SEVERITIES.has(String(value["severity"]))) return "generated finding has invalid severity"
    if (!CONFIDENCE.has(value["confidence"] as GeneratedConfidence)) {
      return "generated finding has invalid confidence"
    }
    if (typeof value["confidence"] === "number") {
      return "generated finding confidence must not be numeric"
    }
    const scopeError = this.scopeError(value["scope"])
    if (scopeError !== null) return scopeError
    if (
      !this.stringArray(value["affected_ids"]) ||
      value["affected_ids"].length === 0 ||
      value["affected_ids"].some((id) => id.trim() === "")
    ) {
      return "generated finding has invalid affected_ids"
    }
    if (!Array.isArray(value["evidence"]) || value["evidence"].length === 0) {
      return "generated finding has no evidence"
    }
    for (const item of value["evidence"]) {
      const error = this.evidenceError(item)
      if (error !== null) return error
    }
    if (!this.string(value["explanation"])) return "generated finding has no explanation"
    if (!this.string(value["recommendation"])) return "generated finding has no recommendation"
    if (!this.stringArray(value["unknowns"])) return "generated finding has invalid unknowns"
    if (value["comparative"] !== null) {
      const error = this.comparativeError(value["comparative"])
      if (error !== null) return error
    }
    const family = value["family"] as GeneratedFinding["family"]
    const id = value["id"] as string
    const ruleId = value["rule_id"] as string
    if (family === "deterministic" && !id.startsWith(`FIND-${ruleId}-`)) {
      return "deterministic finding id must use FIND- identity"
    }
    if (family === "ai_hypothesis" && !id.startsWith("HYP-")) {
      return "AI hypothesis finding id must use HYP- identity"
    }
    if (family === "ai_hypothesis") {
      if (
        !this.nonEmptyString(value["provider"]) ||
        !this.nonEmptyString(value["model"]) ||
        !this.nonEmptyString(value["prompt_version"])
      ) {
        return "AI hypothesis finding must carry provider, model, and prompt_version"
      }
      if (!this.stringArray(value["input_hashes"]) || value["input_hashes"].length === 0) {
        return "AI hypothesis finding must carry input_hashes"
      }
    } else if (
      value["provider"] !== undefined ||
      value["model"] !== undefined ||
      value["prompt_version"] !== undefined ||
      value["input_hashes"] !== undefined
    ) {
      return "deterministic finding must not carry AI hypothesis metadata"
    }
    const scope = value["scope"] as GeneratedFinding["scope"]
    if (RUNTIME_CATEGORIES.has(String(value["category"]))) {
      if (scope.scenario_id === null || scope.session_id === null) {
        return "runtime finding must identify scenario and session scope"
      }
    }
    if ((scope.scenario_id === null) !== (scope.session_id === null)) {
      return "finding scenario and session scope must be paired"
    }

    return null
  }

  private scopeError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated finding has no scope"
    for (const key of SCOPE_KEYS) {
      if (!(key in value)) return `generated finding scope is missing ${key}`
      if (!this.nullableString(value[key])) return `generated finding scope has invalid ${key}`
    }

    return null
  }

  private evidenceError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated finding evidence must be an object"
    if (!this.nullableString(value["ref"])) return "generated finding evidence has invalid ref"
    if (value["anchor"] !== null) {
      const anchor = value["anchor"]
      if (!this.isRecord(anchor)) return "generated finding evidence has invalid anchor"
      if (!this.nonEmptyString(anchor["file"]) || anchor["file"].startsWith("/")) {
        return "generated finding evidence anchor file must be relative"
      }
      if (
        typeof anchor["line"] !== "number" ||
        !Number.isInteger(anchor["line"]) ||
        anchor["line"] < 1
      ) {
        return "generated finding evidence anchor line is invalid"
      }
    }
    if (!this.string(value["note"])) return "generated finding evidence has invalid note"
    if (value["ref"] === null && value["anchor"] === null) {
      return "generated finding evidence requires a ref or anchor"
    }

    return null
  }

  private comparativeError(value: unknown): string | null {
    if (!this.isRecord(value)) return "generated finding comparative must be an object"
    if (!this.nonEmptyString(value["base_snapshot_id"])) {
      return "generated finding comparative has no base_snapshot_id"
    }
    if (!this.nonEmptyString(value["base_finding_id"])) {
      return "generated finding comparative has no base_finding_id"
    }
    if (!CHANGES.has(String(value["change"]))) {
      return "generated finding comparative has invalid change"
    }
    if (!Array.isArray(value["evidence_delta"])) {
      return "generated finding comparative has invalid evidence_delta"
    }
    for (const delta of value["evidence_delta"]) {
      if (!this.isRecord(delta) || !["added", "removed"].includes(String(delta["change"]))) {
        return "generated finding evidence delta must be added or removed"
      }
      const error = this.evidenceError(delta["evidence"])
      if (error !== null) return error
    }

    return null
  }

  private string(value: unknown): value is string {
    return typeof value === "string"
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
