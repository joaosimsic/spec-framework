import Ajv from "ajv"
import { fail, ok, type Result } from "../core/result"
import type { SourceBrowser } from "../refinement"
import { ReviewerTaskRubric } from "./quality"
import {
  ASSESSMENT_SCHEMA,
  GATE_SCHEMA,
  RESPONSES_SCHEMA,
  SOURCE_VERIFICATION_SCHEMA,
  TASKS_SCHEMA,
} from "./schemas"
import type {
  InterviewAssessmentPayload,
  InterviewPacketSection,
  InterviewReport,
  InterviewResponse,
  InterviewResponsePayload,
  InterviewSourceVerification,
  InterviewSuggestion,
  InterviewTaskPayload,
  QualityGateSuggestionReview,
  ReviewerTask,
  SourceEvidence,
} from "./types"

interface GatePayload {
  version: 2
  packet_view_hash: string
  summary: string
  reasons: string[]
  suggestion_reviews: QualityGateSuggestionReview[]
}

export class InterviewValidation {
  private readonly ajv = new Ajv({ allErrors: true, strict: false })
  private readonly tasks = this.ajv.compile(TASKS_SCHEMA)
  private readonly responses = this.ajv.compile(RESPONSES_SCHEMA)
  private readonly assessment = this.ajv.compile(ASSESSMENT_SCHEMA)
  private readonly sourceVerification = this.ajv.compile(SOURCE_VERIFICATION_SCHEMA)
  private readonly gate = this.ajv.compile(GATE_SCHEMA)

  async validateTasks(
    value: unknown,
    source: SourceBrowser,
  ): Promise<Result<InterviewTaskPayload, string>> {
    const checked = this.check(this.tasks, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewTaskPayload
    const ids = payload.tasks.map((task) => task.id)
    if (new Set(ids).size !== ids.length) return fail("reviewer task ids are duplicated")
    const topicIds = payload.tasks.map((task) => task.topic)
    if (new Set(topicIds).size !== topicIds.length) {
      return fail("reviewer task topics are duplicated")
    }
    const declaresCapture = ReviewerTaskRubric.declaresCaptureScenario(payload.scope)
    for (const task of payload.tasks) {
      const rubricTopic = ReviewerTaskRubric.topicFor(task.topic)
      if (rubricTopic === undefined) return fail(`task ${task.id} cites an unknown rubric topic`)
      if (task.category !== rubricTopic.category) {
        return fail(
          `task ${task.id} category ${task.category} does not match rubric topic ${task.topic}`,
        )
      }
      if (rubricTopic.category === "runtime-capture") {
        if (!declaresCapture) {
          return fail(
            `task ${task.id} is a runtime-capture task but the declared scope does not include a capture scenario`,
          )
        }
        if (!task.prompt.toLowerCase().includes("scenario")) {
          return fail(`task ${task.id} runtime prompt must name the declared scenario in scope`)
        }
      }
      const leakage = this.leakage(task.prompt, task.evidence)
      if (leakage !== null) return fail(`task ${task.id} leaks source detail: ${leakage}`)
      const evidence = await this.checkEvidenceList(task.evidence, source)
      if (evidence[1] !== null) return fail(`task ${task.id}: ${evidence[1]}`)
    }
    const missingTopics = ReviewerTaskRubric.missingTopics(topicIds, payload.scope)
    if (missingTopics.length > 0) {
      const missingIds = missingTopics.map((topic) => topic.id).join(", ")
      return fail(`tasks are missing rubric coverage: ${missingIds}`)
    }
    return ok(payload)
  }

  validateResponses(
    value: unknown,
    tasks: ReviewerTask[],
  ): Result<InterviewResponsePayload, string> {
    const checked = this.check(this.responses, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewResponsePayload
    const taskIds = new Set(tasks.map((task) => task.id))
    const responseIds = payload.responses.map((response) => response.task_id)
    if (new Set(responseIds).size !== responseIds.length) {
      return fail("responses contain duplicate tasks")
    }
    for (const task of tasks) {
      if (!responseIds.includes(task.id)) return fail(`response for ${task.id} is missing`)
    }
    for (const id of responseIds) {
      if (!taskIds.has(id)) return fail(`response cites an unknown task: ${id}`)
    }
    const claimIds = payload.responses.flatMap((response) =>
      response.claims.map((claim) => claim.id),
    )
    if (new Set(claimIds).size !== claimIds.length) return fail("claim ids are duplicated")
    return ok(payload)
  }

  async validateSourceVerification(
    value: unknown,
    responses: InterviewResponse[],
    source: SourceBrowser,
  ): Promise<Result<InterviewSourceVerification, string>> {
    const checked = this.check(this.sourceVerification, value)
    if (checked[1] !== null) return fail(checked[1])
    const verification = value as InterviewSourceVerification
    const claimIds = new Set(
      responses.flatMap((response) => response.claims.map((claim) => claim.id)),
    )
    const seen = new Set<string>()
    for (const row of verification.rows) {
      if (seen.has(row.claim_id))
        return fail(`source verification row is duplicated: ${row.claim_id}`)
      if (!claimIds.has(row.claim_id)) {
        return fail(`source verification cites an unknown claim: ${row.claim_id}`)
      }
      seen.add(row.claim_id)
      const evidence = await this.checkEvidenceList(row.evidence, source)
      if (evidence[1] !== null) return fail(`source verification ${row.claim_id}: ${evidence[1]}`)
      const excerpt = this.normalize(row.excerpt)
      if ((row.verdict === "supported" || row.verdict === "contradicted") && excerpt.length === 0) {
        return fail(`source verification ${row.claim_id}: excerpt is empty`)
      }
      if (excerpt.length > 0) {
        const sourceText = await this.evidenceText(row.evidence, source)
        if (sourceText[1] !== null || sourceText[0] === null) {
          return fail(
            `source verification ${row.claim_id}: ${sourceText[1] ?? "source is unavailable"}`,
          )
        }
        if (!this.normalize(sourceText[0]).includes(excerpt)) {
          return fail(`source verification ${row.claim_id}: excerpt is not in the cited source`)
        }
      }
    }
    for (const claimId of claimIds) {
      if (!seen.has(claimId)) return fail(`source verification row is missing: ${claimId}`)
    }
    return ok(verification)
  }

  async validateAssessment(
    value: unknown,
    tasks: ReviewerTask[],
    sections: InterviewPacketSection[],
    source: SourceBrowser,
  ): Promise<Result<InterviewAssessmentPayload, string>> {
    const checked = this.check(this.assessment, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewAssessmentPayload
    const taskIds = new Set(tasks.map((task) => task.id))
    const sectionIds = new Set(sections.map((section) => section.id))
    const assessmentIds = payload.assessments.map((assessment) => assessment.task_id)
    if (new Set(assessmentIds).size !== assessmentIds.length) {
      return fail("assessments contain duplicate tasks")
    }
    for (const id of taskIds) {
      if (!assessmentIds.includes(id)) return fail(`assessment for ${id} is missing`)
    }
    for (const id of assessmentIds) {
      if (!taskIds.has(id)) return fail(`assessment cites an unknown task: ${id}`)
    }
    for (const assessment of payload.assessments) {
      for (const sectionId of assessment.evidence_sections) {
        if (!sectionIds.has(sectionId)) {
          return fail(
            `assessment ${assessment.task_id} cites an unknown packet section: ${sectionId}`,
          )
        }
      }
      const evidence = await this.checkEvidenceList(assessment.evidence, source)
      if (evidence[1] !== null) return fail(`assessment ${assessment.task_id}: ${evidence[1]}`)
    }
    const suggestionIds = payload.suggestions.map((suggestion) => suggestion.id)
    if (new Set(suggestionIds).size !== suggestionIds.length) {
      return fail("suggestion ids are duplicated")
    }
    for (const suggestion of payload.suggestions) {
      const failure = await this.checkSuggestion(suggestion, payload, taskIds, source)
      if (failure !== null) return fail(failure)
    }
    const incomplete = payload.assessments.filter(
      (assessment) => assessment.fair && assessment.outcome !== "completed",
    )
    for (const assessment of incomplete) {
      if (!payload.suggestions.some((suggestion) => suggestion.task_id === assessment.task_id)) {
        return fail(`incomplete fair task ${assessment.task_id} has no improvement suggestion`)
      }
    }
    return ok(payload)
  }

  validateGate(
    value: unknown,
    report: InterviewReport,
    sourceVerification: InterviewSourceVerification,
  ): Result<GatePayload, string> {
    const checked = this.check(this.gate, value)
    if (checked[1] !== null) return fail(checked[1])
    const gate = value as GatePayload
    if (report.packet_view === undefined) {
      return fail("report has no frozen packet view")
    }
    if (gate.packet_view_hash !== report.packet_view.hash) {
      return fail("gate packet view hash does not match the report")
    }
    if (sourceVerification.version !== 2) {
      return fail("source verification is not version 2")
    }
    const expected = new Set(report.suggestions.map((suggestion) => suggestion.id))
    const reviewed = new Set(gate.suggestion_reviews.map((review) => review.suggestion_id))
    if (reviewed.size !== gate.suggestion_reviews.length) {
      return fail("gate suggestion reviews are duplicated")
    }
    for (const id of expected) {
      if (!reviewed.has(id)) return fail(`gate review for ${id} is missing`)
    }
    for (const id of reviewed) {
      if (!expected.has(id)) return fail(`gate review cites an unknown suggestion: ${id}`)
    }
    return ok(gate)
  }

  private async checkSuggestion(
    suggestion: InterviewSuggestion,
    payload: InterviewAssessmentPayload,
    taskIds: Set<string>,
    source: SourceBrowser,
  ): Promise<string | null> {
    if (!taskIds.has(suggestion.task_id)) {
      return `suggestion ${suggestion.id} cites an unknown task`
    }
    const assessment = payload.assessments.find(
      (candidate) => candidate.task_id === suggestion.task_id,
    )
    if (assessment === undefined) return `suggestion ${suggestion.id} has no assessment`
    if (!assessment.fair || assessment.outcome === "completed") {
      return `suggestion ${suggestion.id} targets a task that is not a fair failure`
    }
    const evidence = await this.checkEvidenceList(suggestion.evidence, source)
    return evidence[1]
  }

  private async checkEvidenceList(
    evidence: SourceEvidence[],
    source: SourceBrowser,
  ): Promise<Result<true, string>> {
    for (const item of evidence) {
      if (item.start_line > item.end_line) {
        return fail(`evidence line range is inverted in ${item.path}`)
      }
      let cursor = item.start_line
      while (cursor <= item.end_line) {
        const [view, readError] = await source.read(item.path, cursor, item.end_line)
        if (readError !== null || view === null) {
          return fail(readError ?? `evidence file is not readable: ${item.path}`)
        }
        if (view.end_line >= item.end_line) break
        if (view.next_start_line === null || view.next_start_line <= cursor) {
          return fail(`evidence range exceeds ${item.path}`)
        }
        cursor = view.next_start_line
      }
    }
    return ok(true)
  }

  private async evidenceText(
    evidence: SourceEvidence[],
    source: SourceBrowser,
  ): Promise<Result<string, string>> {
    const lines: string[] = []
    for (const item of evidence) {
      let cursor = item.start_line
      while (cursor <= item.end_line) {
        const [view, readError] = await source.read(item.path, cursor, item.end_line)
        if (readError !== null || view === null) {
          return fail(readError ?? `evidence file is not readable: ${item.path}`)
        }
        lines.push(...view.text.split("\n").map((line) => line.replace(/^\d+: /, "")))
        if (view.end_line >= item.end_line) break
        if (view.next_start_line === null || view.next_start_line <= cursor) {
          return fail(`evidence range exceeds ${item.path}`)
        }
        cursor = view.next_start_line
      }
    }
    return ok(lines.join("\n"))
  }

  private normalize(value: string): string {
    return value.replace(/\s+/g, " ").trim()
  }

  private leakage(prompt: string, evidence: SourceEvidence[]): string | null {
    const sourceReferences = [
      "src/",
      "tests/",
      ".ts",
      ".tsx",
      ".js",
      ".jsx",
      ".py",
      ...evidence.map((item) => item.path),
    ]
    const found = sourceReferences.find((reference) => prompt.includes(reference))
    return found === undefined ? null : found
  }

  private check(validator: (value: unknown) => boolean, value: unknown): Result<true, string> {
    if (validator(value)) return ok(true)
    const errors = this.ajv.errorsText(this.ajv.errors)
    return fail(errors === "No errors" ? "response does not match the schema" : errors)
  }
}
