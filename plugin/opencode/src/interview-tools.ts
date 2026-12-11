import { EquivalenceMatrix } from "@spec-framework/cli/plugin"
import type {
  EquivalenceReport,
  InterviewGateService,
  InterviewService,
  InterviewStatusView,
  ValidationStartView,
} from "@spec-framework/cli/plugin"
import { tool, type ToolDefinition } from "./compat"

const MAX_REPORT_BYTES = 48 * 1024

export interface InterviewToolDependencies {
  interview(target: string): InterviewService
  gate(target: string): InterviewGateService
}

export function interviewTools(
  dependencies: InterviewToolDependencies,
): Record<string, ToolDefinition> {
  const interview = (directory: string) => dependencies.interview(directory)
  const gate = (directory: string) => dependencies.gate(directory)

  return {
    spec_interview_start: tool({
      description: "Start an interview run for the current repository.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await interview(context.directory).start()
        if (error !== null || view === null) return failure(error)
        return { title: `Interview ${view.report_id}`, output: formatStatus(view) }
      },
    }),

    spec_interview_status: tool({
      description: "Show the interview phase and counts for a report.",
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).status(args.report_id)
        if (error !== null || view === null) return failure(error)
        return { output: formatStatus(view) }
      },
    }),

    spec_interview_source_list: tool({
      description: "List files from the current analyzed snapshot.",
      args: {
        report_id: tool.schema.string(),
        query: tool.schema.string().optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceList(
          args.report_id,
          args.query ?? "",
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source: tool({
      description: "Read a snapshot source file. Page when truncated.",
      args: {
        report_id: tool.schema.string(),
        path: tool.schema.string(),
        start_line: tool.schema.number().int().positive().optional(),
        end_line: tool.schema.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceRead(
          args.report_id,
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source_search: tool({
      description: "Search only files from the current analyzed snapshot.",
      args: {
        report_id: tool.schema.string(),
        query: tool.schema.string(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceSearch(
          args.report_id,
          args.query,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source_matrix: tool({
      description: "Page source-only equivalence rows for an interview review.",
      args: {
        report_id: tool.schema.string(),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(100).optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceReviewRows(args.report_id)
        if (error !== null || view === null) return failure(error)
        const [matrix, matrixError] = await interview(context.directory).equivalence(args.report_id)
        if (matrixError !== null || matrix === null) return failure(matrixError)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 50
        const rows = view.slice(offset, offset + limit)
        return {
          title: `Source review rows ${args.report_id}`,
          output: JSON.stringify(
            {
              matrix_hash: EquivalenceMatrix.fingerprint(matrix),
              sample_policy: "bounded-discrepancies-and-area-sample",
              offset,
              total: view.length,
              next_offset: offset + rows.length < view.length ? offset + rows.length : null,
              rows,
            },
            null,
            2,
          ),
        }
      },
    }),

    spec_interview_record_source_review: tool({
      description: "Record source-only verdicts for the frozen equivalence sample.",
      args: {
        report_id: tool.schema.string(),
        review: tool.schema.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordSourceReview(
          args.report_id,
          args.review,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Source review recorded", output: formatStatus(view) }
      },
    }),

    spec_interview_equivalence: tool({
      description: "Page the frozen A/B2/C equivalence matrix for an interview.",
      args: {
        report_id: tool.schema.string(),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(100).optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).equivalence(args.report_id)
        if (error !== null || view === null) return failure(error)
        return {
          title: `Interview equivalence ${args.report_id}`,
          output: formatEquivalence(view, args.offset ?? 0, args.limit ?? 50),
        }
      },
    }),

    spec_interview_record_questions: tool({
      description: "Record 3-5 dynamic questions for an interview.",
      args: {
        report_id: tool.schema.string(),
        questions: tool.schema.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordQuestions(
          args.report_id,
          args.questions,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Questions recorded", output: formatStatus(view) }
      },
    }),

    spec_interview_packet: tool({
      description: "Return the interview packet table of contents and questions.",
      args: {
        report_id: tool.schema.string(),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(200).optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).packetIndex(args.report_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 200
        const sections = view.manifest.sections.slice(offset, offset + limit)
        const next = offset + sections.length
        return {
          title: "Interview packet",
          output: [
            "# Interview packet",
            "",
            `Report: ${args.report_id}`,
            `Packet view: ${view.manifest.hash}`,
            `Total bytes: ${view.manifest.total_bytes}`,
            "",
            "Fetch every section marked required with spec_interview_packet_section before answering.",
            "Batch sections so each call stays under 24000 bytes.",
            "",
            "## Questions",
            "",
            ...view.questions.map((question) => `- ${question.id}: ${question.prompt}`),
            "",
            `## Sections ${offset + 1}-${next} of ${view.manifest.sections.length}`,
            "",
            ...sections.map(
              (section) =>
                `- ${section.id} — ${section.title} — ${section.bytes} bytes — ${section.required ? "required" : "optional"}`,
            ),
            "",
            next < view.manifest.sections.length
              ? `Use offset=${next} to read the remaining sections.`
              : "All sections are listed.",
            "",
          ].join("\n"),
        }
      },
    }),

    spec_interview_packet_section: tool({
      description: "Return one or more frozen interview packet sections.",
      args: {
        report_id: tool.schema.string(),
        section_ids: tool.schema.array(tool.schema.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).packetSection(
          args.report_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          title: "Interview packet sections",
          output: [
            `# Packet sections for ${args.report_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_interview_record_answers: tool({
      description: "Record one answer for every interview question.",
      args: {
        report_id: tool.schema.string(),
        answers: tool.schema.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordAnswers(
          args.report_id,
          args.answers,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Answers recorded", output: formatStatus(view) }
      },
    }),

    spec_interview_grading_context: tool({
      description:
        "Return the frozen packet manifest and each answer's cited sections for grading.",
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).gradingContext(args.report_id)
        if (error !== null || view === null) return failure(error)
        const cited = new Set(view.answers.flatMap((answer) => answer.evidence_sections ?? []))
        return {
          title: `Grading context ${args.report_id}`,
          output: [
            "# Grading context",
            "",
            `Report: ${view.report_id}`,
            `Packet view: ${view.packet_view_hash}`,
            "",
            "## Answers and cited sections",
            "",
            ...view.answers.map(
              (answer) => `- ${answer.question_id}: ${(answer.evidence_sections ?? []).join(", ")}`,
            ),
            "",
            "## Cited sections",
            "",
            ...view.manifest.sections
              .filter((section) => cited.has(section.id))
              .map(
                (section) =>
                  `- ${section.id} — ${section.title} — ${section.bytes} bytes — ${section.required ? "required" : "optional"}`,
              ),
            "",
            "Fetch cited sections with spec_interview_grading_section before grading.",
            "",
          ].join("\n"),
        }
      },
    }),

    spec_interview_grading_section: tool({
      description: "Return frozen packet sections cited by an answer for grading.",
      args: {
        report_id: tool.schema.string(),
        section_ids: tool.schema.array(tool.schema.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).gradingSection(
          args.report_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          title: "Grading packet sections",
          output: [
            `# Cited packet sections for ${args.report_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_interview_artifact: tool({
      description: "Read recorded questions or answers for grading.",
      args: {
        report_id: tool.schema.string(),
        kind: tool.schema.enum(["questions", "answers"]),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).artifact(
          args.report_id,
          args.kind as "questions" | "answers",
        )
        if (error !== null || view === null) return failure(error)
        return { title: `${view.kind} artifact`, output: view.text }
      },
    }),

    spec_interview_record_assessment: tool({
      description: "Record grades and improvement suggestions, then write the report.",
      args: {
        report_id: tool.schema.string(),
        assessment: tool.schema.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordAssessment(
          args.report_id,
          args.assessment,
        )
        if (error !== null || view === null) return failure(error)
        return {
          title: `Interview report ${view.report_id}`,
          output: `Report written: ${view.path}\nStatus: ${view.status}\nUse spec_interview_report to read it.`,
        }
      },
    }),

    spec_interview_report: tool({
      description: "Read an interview report by id.",
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).report(args.report_id)
        if (error !== null || view === null) return failure(error)
        if (Buffer.byteLength(view.report, "utf-8") > MAX_REPORT_BYTES) {
          return {
            title: `Interview report ${view.report_id}`,
            output: `Report is larger than the delivery cap.\nPath: ${view.path}\nStatus: ${view.status}`,
          }
        }
        return { title: `Interview report ${view.report_id}`, output: view.report }
      },
    }),

    spec_validate_start: tool({
      description: "Refresh generated output and list interview reports pending validation.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await gate(context.directory).start()
        if (error !== null || view === null) return failure(error)
        return { title: "Interview validation", output: formatValidationStart(view) }
      },
    }),

    spec_validate_source_list: tool({
      description: "List files from the validation snapshot.",
      args: { query: tool.schema.string().optional() },
      async execute(args, context) {
        const [view, error] = gate(context.directory).sourceList(args.query ?? "")
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate_source: tool({
      description: "Read a source file while validating a report.",
      args: {
        path: tool.schema.string(),
        start_line: tool.schema.number().int().positive().optional(),
        end_line: tool.schema.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).sourceRead(
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate_source_search: tool({
      description: "Search the validation snapshot.",
      args: { query: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).sourceSearch(args.query)
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate_context: tool({
      description:
        "Return the interview report counts, frozen packet manifest page, and packet view hash.",
      args: {
        report_id: tool.schema.string(),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(200).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).context(args.report_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 200
        const sections = view.manifest.sections.slice(offset, offset + limit)
        const next = offset + sections.length
        return {
          title: `Validation context ${args.report_id}`,
          output: [
            "# Validation context",
            "",
            `Report: ${view.report.report_id}`,
            `Status: ${view.report.status}`,
            `Packet view: ${view.manifest.hash}`,
            `Equivalence matrix: ${view.report.equivalence.hash}`,
            `Matrix rows: ${view.report.equivalence.metrics.total}`,
            `Matrix coverage: ${view.report.equivalence.coverage.covered_areas}/${view.report.equivalence.coverage.required_areas} areas`,
            `Matrix thresholds: ${view.report.equivalence.thresholds.passed ? "passed" : "failed"}`,
            `Source review: ${view.report.source_review.reviewed_rows}/${view.report.source_review.required_rows} rows, ${view.report.source_review.agreement}% agreement (${view.report.source_review.matched_rows} matched, ${view.report.source_review.mismatched_rows} mismatched, ${view.report.source_review.unknown_rows} unknown verdicts)`,
            `Total bytes: ${view.manifest.total_bytes}`,
            `Questions: ${view.report.questions.length}`,
            `Answers: ${view.report.answers.length}`,
            `Grades: ${view.report.grades.length}`,
            `Suggestions: ${view.report.suggestions.length}`,
            "",
            "## Questions",
            "",
            ...view.report.questions.map(
              (question) =>
                `- ${question.id}: ${question.prompt} [matrix rows: ${question.matrix_row_ids.length}]`,
            ),
            "",
            "Use spec_validate_report_section for answers, grades, and suggestions.",
            "Read the stored answerer packet with spec_validate_packet_section.",
            "",
            `# Packet manifest sections ${offset + 1}-${next} of ${view.manifest.sections.length}`,
            "",
            ...sections.map(
              (section) =>
                `- ${section.id} — ${section.title} — ${section.bytes} bytes — ${section.required ? "required" : "optional"}`,
            ),
            "",
            next < view.manifest.sections.length
              ? `Use offset=${next} to read the remaining sections.`
              : "All sections are listed.",
            "",
          ].join("\n"),
        }
      },
    }),

    spec_validate_source_review: tool({
      description: "Page the recorded source-only review for a report.",
      args: {
        report_id: tool.schema.string(),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(100).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).sourceReview(args.report_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 50
        const rows = view.rows.slice(offset, offset + limit)
        return {
          title: `Validation source review ${args.report_id}`,
          output: JSON.stringify(
            {
              matrix_hash: view.matrix_hash,
              sample_policy: view.sample_policy,
              offset,
              total: view.rows.length,
              next_offset: offset + rows.length < view.rows.length ? offset + rows.length : null,
              rows,
            },
            null,
            2,
          ),
        }
      },
    }),

    spec_validate_equivalence: tool({
      description: "Page the frozen A/B2/C equivalence matrix for a report being validated.",
      args: {
        report_id: tool.schema.string(),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(100).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).matrix(args.report_id)
        if (error !== null || view === null) return failure(error)
        return {
          title: `Validation equivalence ${args.report_id}`,
          output: formatEquivalence(view, args.offset ?? 0, args.limit ?? 50),
        }
      },
    }),

    spec_validate_report_section: tool({
      description: "Return one paged section of the report being validated.",
      args: {
        report_id: tool.schema.string(),
        part: tool.schema.enum(["questions", "answers", "grades", "suggestions"]),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(10).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).context(args.report_id)
        if (error !== null || view === null) return failure(error)
        const items =
          args.part === "questions"
            ? view.report.questions
            : args.part === "answers"
              ? view.report.answers
              : args.part === "grades"
                ? view.report.grades
                : view.report.suggestions
        const offset = args.offset ?? 0
        const limit = args.limit ?? 5
        const page = items.slice(offset, offset + limit)
        return {
          title: `Validation ${args.part} ${offset + 1}-${offset + page.length} of ${items.length}`,
          output: JSON.stringify(
            {
              report_id: args.report_id,
              part: args.part,
              offset,
              total: items.length,
              next_offset: offset + page.length < items.length ? offset + page.length : null,
              items: page,
            },
            null,
            2,
          ),
        }
      },
    }),

    spec_validate_packet_section: tool({
      description: "Return one or more frozen packet sections the answerer saw.",
      args: {
        report_id: tool.schema.string(),
        section_ids: tool.schema.array(tool.schema.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).packetSection(
          args.report_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          title: "Frozen packet sections",
          output: [
            `# Packet sections for ${args.report_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_validate_record: tool({
      description: "Record the independent validation gate verdict for a report.",
      args: {
        report_id: tool.schema.string(),
        validation: tool.schema.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).record(args.report_id, args.validation)
        if (error !== null || view === null) return failure(error)
        return {
          title: `Validation ${view.status}`,
          output: [
            `${view.status}: ${view.summary}`,
            view.path,
            view.actionable_suggestions.length === 0
              ? "Actionable suggestions: none"
              : `Actionable suggestions: ${view.actionable_suggestions.join(", ")}`,
          ].join("\n"),
        }
      },
    }),

    spec_validate_report: tool({
      description: "Read the validation report for an interview report.",
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).report(args.report_id)
        if (error !== null || view === null) return failure(error)
        return { title: "Validation report", output: view }
      },
    }),
  }
}

function formatStatus(view: InterviewStatusView): string {
  return JSON.stringify(view, null, 2)
}

function formatValidationStart(view: ValidationStartView): string {
  return JSON.stringify(view, null, 2)
}

function formatEquivalence(report: EquivalenceReport, offset: number, limit: number): string {
  const rows = report.rows.slice(offset, offset + limit)
  return JSON.stringify(
    {
      version: report.version,
      snapshot_id: report.snapshot_id,
      commit: report.commit,
      spec_version: report.spec_version,
      metrics: report.metrics,
      thresholds: report.thresholds,
      areas: report.areas,
      offset,
      total_rows: report.rows.length,
      rows,
    },
    null,
    2,
  )
}

function failure(error: string | null): {
  title: string
  output: string
  metadata: { code: string }
} {
  return {
    title: "Interview request failed",
    output: error ?? "The interview request did not return a result.",
    metadata: { code: "SPEC-INTERVIEW" },
  }
}
