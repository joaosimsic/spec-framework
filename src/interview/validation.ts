import Ajv from "ajv"
import { fail, ok, type Result } from "../core/result"
import { EquivalenceMatrix, type EquivalenceReport } from "../equivalence"
import type { SourceBrowser } from "../refinement"
import { GATE_CRITERIA, GATE_PASS_SCORE } from "./criteria"
import { SourceAgreement } from "./source-agreement"
import {
  ANSWERS_SCHEMA,
  ASSESSMENT_SCHEMA,
  QUESTIONS_SCHEMA,
  SOURCE_REVIEW_SCHEMA,
  VALIDATION_SCHEMA,
} from "./schemas"
import type {
  InterviewAnswer,
  InterviewAnswerPayload,
  InterviewAssessmentPayload,
  InterviewGrade,
  InterviewQuestion,
  InterviewQuestionPayload,
  InterviewReport,
  InterviewSourceReview,
  InterviewSuggestion,
  InterviewPacketSection,
  QuestionEvidence,
  ValidationGate,
} from "./types"

export class InterviewValidation {
  private readonly ajv = new Ajv({ allErrors: true, strict: false })
  private readonly questions = this.ajv.compile(QUESTIONS_SCHEMA)
  private readonly answers = this.ajv.compile(ANSWERS_SCHEMA)
  private readonly assessment = this.ajv.compile(ASSESSMENT_SCHEMA)
  private readonly sourceReview = this.ajv.compile(SOURCE_REVIEW_SCHEMA)
  private readonly validation = this.ajv.compile(VALIDATION_SCHEMA)

  async validateQuestions(
    value: unknown,
    source: SourceBrowser,
    matrix: EquivalenceReport,
  ): Promise<Result<InterviewQuestionPayload, string>> {
    const checked = this.check(this.questions, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewQuestionPayload
    const ids = payload.questions.map((question) => question.id)
    if (new Set(ids).size !== ids.length) return fail("dynamic question ids are duplicated")
    const knownRows = new Map(matrix.rows.map((row) => [row.id, row]))
    for (const question of payload.questions) {
      if (question.prompt.length > 300) return fail(`question ${question.id} is too long`)
      const leakage = this.leakage(question.prompt, question.evidence)
      if (leakage !== null) return fail(`question ${question.id} leaks source detail: ${leakage}`)
      const evidence = await this.checkEvidenceList(question.evidence, source)
      if (evidence[1] !== null) return fail(`question ${question.id}: ${evidence[1]}`)
      const citedRows = question.matrix_row_ids.map((rowId) => knownRows.get(rowId))
      for (const row of citedRows) {
        if (row === undefined) {
          return fail(`question ${question.id} cites an unknown equivalence row`)
        }
      }
      if (
        !citedRows.some((row) => row !== undefined && this.categoryMatches(question.category, row))
      ) {
        return fail(
          `question ${question.id} cites no rows matching category '${question.category}'`,
        )
      }
    }
    const coverage = EquivalenceMatrix.coverage(
      matrix,
      payload.questions.flatMap((question) => question.matrix_row_ids),
    )
    if (!coverage.passed) {
      const missing = coverage.uncovered
        .slice(0, 5)
        .map((area) => area.id)
        .join(", ")
      return fail(
        `dynamic questions do not cover every required equivalence area (${coverage.covered_areas}/${coverage.required_areas}): ${missing}`,
      )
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
    sections: InterviewPacketSection[],
    source: SourceBrowser,
  ): Promise<Result<InterviewAssessmentPayload, string>> {
    const checked = this.check(this.assessment, value)
    if (checked[1] !== null) return fail(checked[1])
    const payload = value as InterviewAssessmentPayload
    const questionIds = new Set(questions.map((question) => question.id))
    const sectionIds = new Set(sections.map((section) => section.id))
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
      for (const sectionId of grade.evidence_sections) {
        if (!sectionIds.has(sectionId)) {
          return fail(`grade ${grade.question_id} cites an unknown packet section: ${sectionId}`)
        }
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

  async validateSourceReview(
    value: unknown,
    matrix: EquivalenceReport,
    requiredRowIds: string[],
    source: SourceBrowser,
  ): Promise<Result<InterviewSourceReview, string>> {
    const checked = this.check(this.sourceReview, value)
    if (checked[1] !== null) return fail(checked[1])
    const review = value as InterviewSourceReview
    if (review.matrix_hash !== EquivalenceMatrix.fingerprint(matrix)) {
      return fail("source review matrix hash does not match the frozen matrix")
    }
    const required = new Set(requiredRowIds)
    const byId = new Map(matrix.rows.map((row) => [row.id, row]))
    const seen = new Set<string>()
    for (const row of review.rows) {
      if (seen.has(row.row_id)) return fail(`source review row is duplicated: ${row.row_id}`)
      if (!required.has(row.row_id)) {
        return fail(`source review cites an unknown row: ${row.row_id}`)
      }
      seen.add(row.row_id)
      const evidence = await this.checkEvidenceList(row.evidence, source)
      if (evidence[1] !== null) return fail(`source review ${row.row_id}: ${evidence[1]}`)
      const expected = byId.get(row.row_id)
      if (expected === undefined) {
        return fail(`source review cites an unknown row: ${row.row_id}`)
      }
      const expectedText = this.normalize(expected.expected)
      const expectedExcerpt = this.normalize(row.expected_excerpt)
      if (expectedText === "") {
        if (expectedExcerpt !== "") {
          return fail(`source review ${row.row_id}: expected excerpt does not match the matrix row`)
        }
      } else if (expectedExcerpt.length === 0 || !expectedText.includes(expectedExcerpt)) {
        return fail(`source review ${row.row_id}: expected excerpt does not match the matrix row`)
      }
      const observedExcerpt = this.normalize(row.observed_excerpt)
      if (observedExcerpt.length < 1) {
        return fail(`source review ${row.row_id}: observed excerpt is empty`)
      }
      const sourceText = await this.evidenceText(row.evidence, source)
      if (sourceText[1] !== null || sourceText[0] === null) {
        return fail(`source review ${row.row_id}: ${sourceText[1] ?? "source is unavailable"}`)
      }
      if (!this.normalize(sourceText[0]).includes(observedExcerpt)) {
        return fail(`source review ${row.row_id}: observed excerpt is not in the cited source`)
      }
      const comparison = this.comparisonFor(row.verdict)
      if (row.comparison !== comparison) {
        return fail(
          `source review ${row.row_id}: comparison ${row.comparison} does not match verdict ${row.verdict}`,
        )
      }
      if (
        row.verdict === "unknown" &&
        expected.source_anchor !== null &&
        expected.source_anchor !== undefined &&
        !this.coversAnchor(row.evidence, expected.source_anchor)
      ) {
        return fail(`source review ${row.row_id}: unknown verdict requires full anchor evidence`)
      }
    }
    for (const rowId of required) {
      if (!seen.has(rowId)) return fail(`source review row is missing: ${rowId}`)
    }

    return ok(review)
  }

  validateGate(
    value: unknown,
    report: InterviewReport,
    matrix: EquivalenceReport,
    sourceReview: InterviewSourceReview,
  ): Result<ValidationGate, string> {
    const checked = this.check(this.validation, value)
    if (checked[1] !== null) return fail(checked[1])
    const gate = value as ValidationGate
    if (report.packet_view === undefined) {
      return fail("report has no frozen packet view")
    }
    if (gate.packet_view_hash !== report.packet_view.hash) {
      return fail("validation packet view hash does not match the report")
    }
    const matrixHash = EquivalenceMatrix.fingerprint(matrix)
    if (report.equivalence.hash !== matrixHash) {
      return fail("report matrix hash does not match the frozen matrix")
    }
    if (gate.matrix_hash !== matrixHash) {
      return fail("validation matrix hash does not match the frozen matrix")
    }
    if (sourceReview.matrix_hash !== matrixHash) {
      return fail("source review matrix hash does not match the frozen matrix")
    }
    const coverage = EquivalenceMatrix.coverage(
      matrix,
      report.questions.flatMap((question) => question.matrix_row_ids),
    )
    if (
      coverage.required_areas !== report.equivalence.coverage.required_areas ||
      coverage.covered_areas !== report.equivalence.coverage.covered_areas ||
      coverage.percent !== report.equivalence.coverage.percent ||
      coverage.passed !== report.equivalence.coverage.passed
    ) {
      return fail("report coverage does not match the frozen matrix and questions")
    }
    if (JSON.stringify(matrix.metrics) !== JSON.stringify(report.equivalence.metrics)) {
      return fail("report matrix metrics do not match the frozen matrix")
    }
    if (JSON.stringify(matrix.thresholds) !== JSON.stringify(report.equivalence.thresholds)) {
      return fail("report matrix thresholds do not match the frozen matrix")
    }
    const requiredReview = EquivalenceMatrix.reviewRows(matrix)
    const sourceReviewed = new Set(sourceReview.rows.map((row) => row.row_id))
    for (const row of requiredReview) {
      if (!sourceReviewed.has(row.id)) {
        return fail(`source review is missing required row ${row.id}`)
      }
    }
    const agreement = SourceAgreement.compute(matrix, sourceReview)
    if (
      agreement.agreement !== report.source_review.agreement ||
      agreement.reviewed_rows !== report.source_review.reviewed_rows ||
      agreement.matched_rows !== report.source_review.matched_rows ||
      agreement.mismatched_rows !== report.source_review.mismatched_rows ||
      agreement.unknown_rows !== report.source_review.unknown_rows ||
      JSON.stringify(agreement.mismatches) !== JSON.stringify(report.source_review.mismatches) ||
      requiredReview.length !== report.source_review.required_rows
    ) {
      return fail("report source agreement does not match the source review")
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
      if (!coverage.passed) {
        return fail(
          `validated gate does not cover every required equivalence area (${coverage.covered_areas}/${coverage.required_areas})`,
        )
      }
      const sourceDependent = report.answers
        .filter((answer) => !answer.answerable_from_output)
        .map((answer) => answer.question_id)
      if (sourceDependent.length > 0) {
        return fail(`validated gate has source-dependent answers: ${sourceDependent.join(", ")}`)
      }
      if (!matrix.thresholds.passed) {
        return fail("validated gate does not pass the equivalence matrix thresholds")
      }
      const contradictions = agreement.mismatches.filter(SourceAgreement.hardContradiction)
      if (contradictions.length > 0) {
        return fail(
          `validated gate has source contradictions: ${contradictions
            .map((item) => item.row_id)
            .join(", ")}`,
        )
      }
      if (agreement.agreement < 95) {
        return fail(`validated gate source agreement is below 95 percent (${agreement.agreement})`)
      }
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

  private categoryMatches(
    category: string,
    row: { level: string; category: string; expected: string },
  ): boolean {
    if (row.level === "C") return category === "runtime" || category === "behavior"
    if (row.level === "A") {
      if (row.category === "element") {
        if (category === "purpose") return row.expected.startsWith("system:")
        if (category === "composition" || category === "responsibilities") return true
        if (category === "boundaries")
          return (
            row.expected.startsWith("data_store:") || row.expected.startsWith("external_system:")
          )
        return category === "interactions"
      }
      if (row.category === "relationship") {
        return category === "composition" || category === "interactions"
      }
      if (row.category === "flow") {
        return category === "interactions" || category === "responsibilities"
      }
      return false
    }
    if (category === "behavior" || category === "responsibilities") return true
    if (category === "boundaries" || category === "data_and_externals") {
      return (
        row.category.startsWith("data:") ||
        row.category === "external" ||
        row.category.startsWith("node:read") ||
        row.category.startsWith("node:write") ||
        row.category.startsWith("node:external")
      )
    }
    if (category === "interactions") {
      return row.category === "callable" || row.category === "edge"
    }
    return false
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
    evidence: QuestionEvidence[],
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

  private comparisonFor(
    verdict: InterviewSourceReview["rows"][number]["verdict"],
  ): InterviewSourceReview["rows"][number]["comparison"] {
    if (verdict === "represented") return "match"
    if (verdict === "wrong") return "mismatch"
    if (verdict === "missing") return "absent"
    if (verdict === "not_applicable") return "not_applicable"
    return "unknown"
  }

  private normalize(value: string): string {
    return value.replace(/\s+/g, " ").trim()
  }

  private coversAnchor(
    evidence: QuestionEvidence[],
    anchor: { file: string; start_line: number; end_line: number },
  ): boolean {
    return evidence.some(
      (item) =>
        item.path === anchor.file &&
        item.start_line <= anchor.start_line &&
        item.end_line >= anchor.end_line,
    )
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
