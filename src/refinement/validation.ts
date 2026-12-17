import { sep } from "node:path"
import { resolve } from "node:path"
import Ajv from "ajv"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { COMPREHENSION_QUESTIONS } from "../comprehension"
import { REFINEMENT_CRITERIA } from "./criteria"
import { isRefinementPath } from "./scope"
import { BLIND_ANALYSIS_SCHEMA, JUDGMENT_SCHEMA, PLAN_SCHEMA, REVISION_SCHEMA } from "./schemas"
import type { BlindAnalysis, Judgment, RefinementPlan, RevisionResult } from "./types"

export class RefinementValidation {
  private readonly ajv = new Ajv({ allErrors: true, strict: false })
  private readonly blind = this.ajv.compile(BLIND_ANALYSIS_SCHEMA)
  private readonly judgment = this.ajv.compile(JUDGMENT_SCHEMA)
  private readonly plan = this.ajv.compile(PLAN_SCHEMA)
  private readonly revision = this.ajv.compile(REVISION_SCHEMA)

  validateBlind(value: unknown): Result<BlindAnalysis, string> {
    const [, error] = this.check(this.blind, value)
    if (error !== null) return fail(error)
    const blind = value as BlindAnalysis
    if (blind.components.length === 0) {
      return fail("blind analysis is empty: at least one component is required")
    }
    const questions = blind.answers.map((answer) => answer.question)
    if (new Set(questions).size !== questions.length) {
      return fail("blind analysis answers contain duplicate questions")
    }
    for (const question of COMPREHENSION_QUESTIONS) {
      if (!questions.includes(question)) {
        return fail(`blind analysis is missing the ${question} answer`)
      }
    }

    return ok(blind)
  }

  async validateJudgment(value: unknown, subjectRoot: string): Promise<Result<Judgment, string>> {
    const [, error] = this.check(this.judgment, value)
    if (error !== null) return fail(error)
    const judgment = value as Judgment
    const criteria = judgment.criteria.map((criterion) => criterion.name)
    if (new Set(criteria).size !== criteria.length) {
      return fail("judgment criteria contain duplicates")
    }
    for (const criterion of REFINEMENT_CRITERIA) {
      if (!criteria.includes(criterion)) {
        return fail(`judgment criteria are missing ${criterion}`)
      }
    }
    for (const issue of judgment.issues) {
      for (const evidence of issue.evidence) {
        const [checked, evidenceError] = await this.checkEvidence(evidence, subjectRoot)
        if (checked === null) {
          return fail(`issue ${issue.id}: ${evidenceError}`)
        }
      }
    }

    return ok(judgment)
  }

  validatePlan(
    value: unknown,
    context: { judgment?: Judgment | null; allowGate?: boolean; deferred?: string[] } = {},
  ): Result<RefinementPlan, string> {
    const [, error] = this.check(this.plan, value)
    if (error !== null) return fail(error)
    const plan = value as RefinementPlan
    const judgment = context.judgment ?? null
    if (judgment === null) return ok(plan)
    const known = new Set(judgment.issues.map((issue) => issue.id))
    const deferred = new Set(context.deferred ?? [])
    const seen = new Set<string>()
    for (const item of plan.issues) {
      if (seen.has(item.judgment_id)) {
        return fail(`plan contains duplicate judgment issue: ${item.judgment_id}`)
      }
      if (deferred.has(item.judgment_id)) {
        return fail(`plan retries a deferred judgment issue: ${item.judgment_id}`)
      }
      seen.add(item.judgment_id)
      if (known.has(item.judgment_id)) {
        if (!isRefinementPath(item.root_cause.module)) {
          return fail(
            `plan targets a module outside the refinement scope: ${item.root_cause.module}`,
          )
        }
        continue
      }
      if (context.allowGate === true && item.judgment_id.startsWith("GATE-")) {
        if (!isRefinementPath(item.root_cause.module)) {
          return fail(
            `plan targets a module outside the refinement scope: ${item.root_cause.module}`,
          )
        }
        continue
      }
      return fail(`plan cites an issue that is not in the current judgment: ${item.judgment_id}`)
    }
    for (const item of plan.out_of_scope) {
      if (!known.has(item.judgment_id)) {
        return fail(`plan defers an issue that is not in the current judgment: ${item.judgment_id}`)
      }
    }

    return ok(plan)
  }

  validateRevision(value: unknown): Result<RevisionResult, string> {
    const [, error] = this.check(this.revision, value)
    if (error !== null) return fail(error)

    return ok(value as RevisionResult)
  }

  private check(validator: (value: unknown) => boolean, value: unknown): Result<true, string> {
    if (validator(value)) return ok(true)
    const errors = this.ajv.errorsText(this.ajv.errors)
    return fail(errors === "No errors" ? "response does not match the schema" : errors)
  }

  private async checkEvidence(
    evidence: { path: string; start_line: number; end_line: number },
    subjectRoot: string,
  ): Promise<Result<true, string>> {
    const root = resolve(subjectRoot)
    const candidate = resolve(root, evidence.path)
    if (candidate !== root && !candidate.startsWith(`${root}${sep}`)) {
      return fail(`evidence path escapes the subject repository: ${evidence.path}`)
    }
    if (evidence.start_line > evidence.end_line) {
      return fail(`evidence line range is inverted in ${evidence.path}`)
    }
    const [text, readError] = await attemptAsync(() => Bun.file(candidate).text())
    if (readError !== null || text === null) {
      return fail(`evidence file is not readable: ${evidence.path}`)
    }
    const lineCount = Math.max(1, text.split(/\r?\n/).length)
    if (evidence.end_line > lineCount) {
      return fail(`evidence range exceeds ${evidence.path} (${lineCount} lines)`)
    }

    return ok(true)
  }
}
