import { fail, ok, type Result } from "../core/result"
import type {
  ChecklistImplementationArtifact,
  ChecklistReviewArtifact,
  ChecklistTriageArtifact,
} from "./types"

function record(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string")
}

export function parseTriage(value: unknown): Result<ChecklistTriageArtifact, string> {
  const item = record(value)
  if (item === null) return fail("triage artifact must be an object")
  if (item["version"] !== 1) return fail("triage artifact version must be 1")
  const classification = item["classification"]
  if (
    classification !== "implementable" &&
    classification !== "human_decision" &&
    classification !== "already_done"
  ) {
    return fail("triage classification is invalid")
  }
  if (typeof item["deliverable"] !== "string") return fail("triage deliverable is missing")
  if (!strings(item["acceptance_criteria"])) return fail("triage acceptance_criteria is invalid")
  if (!strings(item["decisions"])) return fail("triage decisions is invalid")
  if (typeof item["notes"] !== "string") return fail("triage notes is missing")
  return ok(item as unknown as ChecklistTriageArtifact)
}

export function parseImplementation(
  value: unknown,
): Result<ChecklistImplementationArtifact, string> {
  const item = record(value)
  if (item === null) return fail("implementation artifact must be an object")
  if (item["version"] !== 1) return fail("implementation artifact version must be 1")
  if (typeof item["summary"] !== "string" || item["summary"].trim() === "") {
    return fail("implementation summary is missing")
  }
  if (!strings(item["tests"])) return fail("implementation tests is invalid")
  if (!strings(item["docs"])) return fail("implementation docs is invalid")
  return ok(item as unknown as ChecklistImplementationArtifact)
}

export function parseReview(value: unknown): Result<ChecklistReviewArtifact, string> {
  const item = record(value)
  if (item === null) return fail("review artifact must be an object")
  if (item["version"] !== 1) return fail("review artifact version must be 1")
  if (item["verdict"] !== "accept" && item["verdict"] !== "reject") {
    return fail("review verdict must be accept or reject")
  }
  if (!strings(item["defects"])) return fail("review defects is invalid")
  if (typeof item["summary"] !== "string" || item["summary"].trim() === "") {
    return fail("review summary is missing")
  }
  if (item["verdict"] === "reject" && item["defects"].length === 0) {
    return fail("a rejected review must list defects")
  }
  return ok(item as unknown as ChecklistReviewArtifact)
}
