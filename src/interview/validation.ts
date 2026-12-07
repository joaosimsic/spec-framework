import Ajv from "ajv"
import { fail, ok, type Result } from "../core/result"
import type { SourceBrowser } from "../refinement"
import { GATE_CRITERIA, GATE_PASS_SCORE } from "./criteria"
import { ANSWERS_SCHEMA, ASSESSMENT_SCHEMA, QUESTIONS_SCHEMA, VALIDATION_SCHEMA } from "./schemas"
import type {
  InterviewAnswer,
  InterviewAnswerPayload,
  InterviewAssessmentPayload,
  InterviewGrade,
  InterviewQuestion,
  InterviewQuestionPayload,
  InterviewReport,
  InterviewSuggestion,
  QuestionEvidence,
  ValidationGate,
} from "./types"

export class InterviewValidation {
  private readonly ajv = new Ajv({ allErrors: true, strict: false })
  private readonly questions = this.ajv.compile(QUESTIONS_SCHEMA)
  private readonly answers = this.ajv.compile(ANSWERS_SCHEMA)
  private readonly assessment = this.ajv.compile(ASSESSMENT_SCHEMA)
  private readonly validation = this.ajv.compile(VALIDATION_SCHEMA)

  async validateQuestions(
    value: unknown,
    source: SourceBrowser,
  ): Promise<Result<InterviewQuestionPayload, string>> {
    const checked = this.check(this.questions, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewQuestionPayload
    const ids = payload.questions.map((question) => question.id)
    if (new Set(ids).size !== ids.length) return fail("dynamic question ids are duplicated")
    for (const question of payload.questions) {
      if (question.prompt.length > 300) return fail(`question ${question.id} is too long`)
      const leakage = this.leakage(question.prompt, question.evidence)
      if (leakage !== null) return fail(`question ${question.id} leaks source detail: ${leakage}`)
      const evidence = await this.checkEvidenceList(question.evidence, source)
      if (evidence[1] !== null) return fail(`question ${question.id}: ${evidence[1]}`)
    }

    return ok(payload)
  }

  validateAnswers(
    value: unknown,
    questions: InterviewQuestion[],
  ): Result<InterviewAnswerPayload, string> {
    const checked = this.check(this.answers, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewAnswerPayload
    const expected = new Set(questions.map((question) => question.id))
    const seen = new Set(payload.answers.map((answer) => answer.question_id))
    if (seen.size !== payload.answers.length) return fail("answers contain duplicate questions")
    for (const question of questions) {
      if (!seen.has(question.id)) return fail(`answer for ${question.id} is missing`)
    }
    for (const id of seen) {
      if (!expected.has(id)) return fail(`answer cites an unknown question: ${id}`)
    }

    return ok(payload)
  }

  async validateAssessment(
    value: unknown,
    questions: InterviewQuestion[],
    answers: InterviewAnswer[],
    source: SourceBrowser,
  ): Promise<Result<InterviewAssessmentPayload, string>> {
    const checked = this.check(this.assessment, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewAssessmentPayload
    const questionIds = new Set(questions.map((question) => question.id))
    const gradeIds = payload.grades.map((grade) => grade.question_id)
    if (new Set(gradeIds).size !== gradeIds.length)
      return fail("grades contain duplicate questions")
    for (const id of questionIds) {
      if (!gradeIds.includes(id)) return fail(`grade for ${id} is missing`)
    }
    for (const id of gradeIds) {
      if (!questionIds.has(id)) return fail(`grade cites an unknown question: ${id}`)
    }
    const answerByQuestion = new Map(answers.map((answer) => [answer.question_id, answer]))
    for (const grade of payload.grades) {
      const answer = answerByQuestion.get(grade.question_id)
      if (answer !== undefined && !answer.answerable_from_output && grade.fair) {
        return fail(
          `question ${grade.question_id} is not answerable from output but is marked fair`,
        )
      }
      const evidence = await this.checkEvidenceList(grade.evidence, source)
      if (evidence[1] !== null) return fail(`grade ${grade.question_id}: ${evidence[1]}`)
    }
    const suggestionIds = payload.suggestions.map((suggestion) => suggestion.id)
    if (new Set(suggestionIds).size !== suggestionIds.length) {
      return fail("suggestion ids are duplicated")
    }
    for (const suggestion of payload.suggestions) {
      const failure = await this.checkSuggestion(suggestion, payload.grades, questionIds, source)
      if (failure !== null) return fail(failure)
    }
    const failed = payload.grades.filter((grade) => grade.fair && grade.correctness !== "correct")
    for (const grade of failed) {
      if (!payload.suggestions.some((suggestion) => suggestion.question_id === grade.question_id)) {
        return fail(`failed question ${grade.question_id} has no improvement suggestion`)
      }
    }

    return ok(payload)
  }

  validateGate(value: unknown, report: InterviewReport): Result<ValidationGate, string> {
    const checked = this.check(this.validation, value)
    if (checked[1] !== null) return fail(checked[1])
    const gate = value as ValidationGate
    if (report.packet_view === undefined) {
      return fail("report has no frozen packet view")
    }
    if (gate.packet_view_hash !== report.packet_view.hash) {
      return fail("validation packet view hash does not match the report")
    }
    const names = gate.criteria.map((criterion) => criterion.name)
    if (new Set(names).size !== names.length) return fail("validation criteria are duplicated")
    for (const name of GATE_CRITERIA) {
      if (!names.includes(name)) return fail(`validation criteria are missing ${name}`)
    }
    const expected = new Set(report.suggestions.map((suggestion) => suggestion.id))
    const reviewed = new Set(gate.suggestions.map((suggestion) => suggestion.suggestion_id))
    if (reviewed.size !== gate.suggestions.length) {
      return fail("validation suggestion reviews are duplicated")
    }
    for (const id of expected) {
      if (!reviewed.has(id)) return fail(`validation review for ${id} is missing`)
    }
    for (const id of reviewed) {
      if (!expected.has(id)) return fail(`validation review cites an unknown suggestion: ${id}`)
    }
    if (gate.verdict === "validated") {
      if (gate.criteria.some((criterion) => criterion.score < GATE_PASS_SCORE)) {
        return fail("validated gate has a criterion below the pass score")
      }
      if (gate.suggestions.some((suggestion) => !suggestion.improve)) {
        return fail("validated gate has a suggestion that does not improve the output")
      }
      if (gate.suggestions.some((suggestion) => !suggestion.worth_implementing)) {
        return fail("validated gate has a suggestion that is not worth implementing")
      }
    }

    return ok(gate)
  }

  private async checkSuggestion(
    suggestion: InterviewSuggestion,
    grades: InterviewGrade[],
    questionIds: Set<string>,
    source: SourceBrowser,
  ): Promise<string | null> {
    if (!questionIds.has(suggestion.question_id)) {
      return `suggestion ${suggestion.id} cites an unknown question`
    }
    const grade = grades.find((candidate) => candidate.question_id === suggestion.question_id)
    if (grade === undefined) return `suggestion ${suggestion.id} has no grade`
    if (!grade.fair || grade.correctness === "correct") {
      return `suggestion ${suggestion.id} targets a question that is not a fair failure`
    }
    const evidence = await this.checkEvidenceList(suggestion.evidence, source)
    return evidence[1]
  }

  private async checkEvidenceList(
    evidence: QuestionEvidence[],
    source: SourceBrowser,
  ): Promise<Result<true, string>> {
    for (const item of evidence) {
      if (item.start_line > item.end_line) {
        return fail(`evidence line range is inverted in ${item.path}`)
      }
      const [view, readError] = await source.read(item.path, item.start_line, item.end_line)
      if (readError !== null || view === null) {
        return fail(readError ?? `evidence file is not readable: ${item.path}`)
      }
      if (view.end_line < item.end_line) {
        return fail(`evidence range exceeds ${item.path}`)
      }
    }

    return ok(true)
  }

  private leakage(prompt: string, evidence: QuestionEvidence[]): string | null {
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
