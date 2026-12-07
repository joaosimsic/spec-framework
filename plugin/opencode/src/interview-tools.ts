import type {
  InterviewGateService,
  InterviewService,
  InterviewStatusView,
  ValidationStartView,
} from "@spec-framework/cli/plugin"
import { tool, type ToolDefinition } from "./compat"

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
        const [view, error] = interview(context.directory).status(args.report_id)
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
        const [view, error] = interview(context.directory).sourceList(
          args.report_id,
          args.query ?? "",
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source: tool({
      description: "Read a snapshot source file for question writing or grading.",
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
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).packetIndex(args.report_id)
        if (error !== null || view === null) return failure(error)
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
            "## Sections",
            "",
            ...view.manifest.sections.map(
              (section) =>
                `- ${section.id} — ${section.title} — ${section.bytes} bytes — ${section.required ? "required" : "optional"}`,
            ),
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
          output: `${view.path}\n\n${view.report}`,
        }
      },
    }),

    spec_interview_report: tool({
      description: "Read an interview report by id.",
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).report(args.report_id)
        if (error !== null || view === null) return failure(error)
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
      description: "Return the interview report, frozen packet manifest, and packet view hash.",
      args: { report_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).context(args.report_id)
        if (error !== null || view === null) return failure(error)
        return {
          title: `Validation context ${args.report_id}`,
          output: [
            JSON.stringify(view.report, null, 2),
            "",
            "# Packet manifest",
            "",
            `Packet view: ${view.manifest.hash}`,
            `Total bytes: ${view.manifest.total_bytes}`,
            "",
            ...view.manifest.sections.map(
              (section) =>
                `- ${section.id} — ${section.title} — ${section.bytes} bytes — ${section.required ? "required" : "optional"}`,
            ),
            "",
            "Read the stored answerer packet with spec_validate_packet_section.",
            "",
          ].join("\n"),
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
          output: `${view.status}: ${view.summary}\n${view.path}`,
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
