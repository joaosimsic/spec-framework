import type {
  InterviewGateService,
  InterviewService,
  InterviewStatusView,
  ValidationStartView,
} from "@spec-framework/cli/plugin"
import { defineTool, type ToolDefinition } from "./tool"
import { z } from "zod"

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
    spec_interview_start: defineTool({
      description: "Start an output-quality evaluation run for the current repository.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await interview(context.directory).start()
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_interview_status: defineTool({
      description: "Show the evaluation phase and counts for a report.",
      input: { report_id: z.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).status(args.report_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_interview_source_list: defineTool({
      description: "List files from the current analyzed snapshot.",
      input: {
        report_id: z.string(),
        query: z.string().optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceList(
          args.report_id,
          args.query ?? "",
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source: defineTool({
      description: "Read a snapshot source file. Page when truncated.",
      input: {
        report_id: z.string(),
        path: z.string(),
        start_line: z.number().int().positive().optional(),
        end_line: z.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceRead(
          args.report_id,
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source_search: defineTool({
      description: "Search only files from the current analyzed snapshot.",
      input: {
        report_id: z.string(),
        query: z.string(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceSearch(
          args.report_id,
          args.query,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_source_claims: defineTool({
      description: "List reviewer claims for source-only verification.",
      input: { report_id: z.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).sourceVerificationTargets(
          args.report_id,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_interview_record_source_verification: defineTool({
      description:
        "Record one source-only verification row per reviewer claim; rows are scoped verification evidence, not a verdict on the codebase.",
      input: {
        report_id: z.string(),
        verification: z.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordSourceVerification(
          args.report_id,
          args.verification,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_interview_record_tasks: defineTool({
      description: "Record reviewer tasks and the declared scope for an evaluation.",
      input: {
        report_id: z.string(),
        tasks: z.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordTasks(
          args.report_id,
          args.tasks,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_interview_packet: defineTool({
      description:
        "Return the frozen-packet index and reviewer tasks for the output-only reviewer.",
      input: {
        report_id: z.string(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).packetIndex(args.report_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 200
        const sections = view.manifest.sections.slice(offset, offset + limit)
        const next = offset + sections.length
        return {
          content: [
            "# Output-quality packet",
            "",
            `Report: ${args.report_id}`,
            `Packet view: ${view.manifest.hash}`,
            `Total bytes: ${view.manifest.total_bytes}`,
            "",
            "Fetch every section marked required with spec_interview_packet_section before responding.",
            "Batch sections so each call stays under 24000 bytes.",
            "",
            "## Reviewer tasks",
            "",
            ...view.tasks.map((task) => `- ${task.id}: ${task.prompt}`),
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

    spec_interview_packet_section: defineTool({
      description: "Return frozen evaluation packet sections for the output-only reviewer.",
      input: {
        report_id: z.string(),
        section_ids: z.array(z.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).packetSection(
          args.report_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          content: [
            `# Packet sections for ${args.report_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_interview_record_responses: defineTool({
      description: "Record one output-only reviewer response for every reviewer task.",
      input: {
        report_id: z.string(),
        responses: z.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordResponses(
          args.report_id,
          args.responses,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_interview_assessment_context: defineTool({
      description:
        "Return the frozen packet manifest and each response's cited sections for assessment.",
      input: { report_id: z.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).assessmentContext(args.report_id)
        if (error !== null || view === null) return failure(error)
        const cited = new Set(view.responses.flatMap((response) => response.evidence_sections))
        return {
          content: [
            "# Assessment context",
            "",
            `Report: ${view.report_id}`,
            `Packet view: ${view.packet_view_hash}`,
            "",
            "## Responses and cited sections",
            "",
            ...view.responses.map(
              (response) => `- ${response.task_id}: ${response.evidence_sections.join(", ")}`,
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
            "Fetch cited sections with spec_interview_assessment_section before assessing.",
            "",
          ].join("\n"),
        }
      },
    }),

    spec_interview_assessment_section: defineTool({
      description: "Return frozen packet sections cited by a response for assessment.",
      input: {
        report_id: z.string(),
        section_ids: z.array(z.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).assessmentSection(
          args.report_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          content: [
            `# Cited packet sections for ${args.report_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_interview_artifact: defineTool({
      description: "Read recorded tasks or responses for assessment.",
      input: {
        report_id: z.string(),
        kind: z.enum(["tasks", "responses"]),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).artifact(
          args.report_id,
          args.kind as "tasks" | "responses",
        )
        if (error !== null || view === null) return failure(error)
        return { content: view.text }
      },
    }),

    spec_interview_record_assessment: defineTool({
      description:
        "Record reviewer-task assessments and remaining-refinement suggestions, then write the quality-evidence report.",
      input: {
        report_id: z.string(),
        assessment: z.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).recordAssessment(
          args.report_id,
          args.assessment,
        )
        if (error !== null || view === null) return failure(error)
        return {
          content: `Report written: ${view.path}\nStatus: ${view.status}\nUse spec_interview_report to read it.`,
        }
      },
    }),

    spec_interview_report: defineTool({
      description: "Read an output-quality evidence report by id.",
      input: { report_id: z.string() },
      async execute(args, context) {
        const [view, error] = await interview(context.directory).report(args.report_id)
        if (error !== null || view === null) return failure(error)
        if (Buffer.byteLength(view.report, "utf-8") > MAX_REPORT_BYTES) {
          return {
            content: `Report is larger than the delivery cap.\nPath: ${view.path}\nStatus: ${view.status}`,
          }
        }
        return { content: view.report }
      },
    }),

    spec_validate_start: defineTool({
      description:
        "Refresh generated output and list evaluation reports pending the scoped quality gate.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await gate(context.directory).start()
        if (error !== null || view === null) return failure(error)
        return { content: formatValidationStart(view) }
      },
    }),

    spec_validate_source_list: defineTool({
      description: "List files from the gate snapshot.",
      input: { query: z.string().optional() },
      async execute(args, context) {
        const [view, error] = gate(context.directory).sourceList(args.query ?? "")
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate_source: defineTool({
      description: "Read a source file while gating a report.",
      input: {
        path: z.string(),
        start_line: z.number().int().positive().optional(),
        end_line: z.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).sourceRead(
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate_source_search: defineTool({
      description: "Search the gate snapshot.",
      input: { query: z.string() },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).sourceSearch(args.query)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate_context: defineTool({
      description:
        "Return the evaluation report counts, quality metrics, frozen packet manifest page, and packet view hash.",
      input: {
        report_id: z.string(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).context(args.report_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 200
        const sections = view.manifest.sections.slice(offset, offset + limit)
        const next = offset + sections.length
        const metrics = view.report.metrics
        return {
          content: [
            "# Quality gate context",
            "",
            `Report: ${view.report.report_id}`,
            `Status: ${view.report.status}`,
            `Packet view: ${view.manifest.hash}`,
            `Source verification: ${view.report.source_verification.rows} claims checked, ${view.report.source_verification.unsupported_claims} unsupported`,
            `Fair tasks completed: ${metrics.completed_fair_tasks}/${metrics.fair_tasks}`,
            `Source-dependent fair answers: ${metrics.source_dependent_fair_answers}`,
            `Unsupported claims: ${metrics.unsupported_claims}`,
            `Missing information gaps: ${metrics.missing_information_gaps}`,
            `Hidden information gaps: ${metrics.hidden_information_gaps}`,
            `Total bytes: ${view.manifest.total_bytes}`,
            `Tasks: ${view.report.tasks.length}`,
            `Responses: ${view.report.responses.length}`,
            `Assessments: ${view.report.assessments.length}`,
            `Suggestions: ${view.report.suggestions.length}`,
            "",
            "## Reviewer tasks",
            "",
            ...view.report.tasks.map((task) => `- ${task.id}: ${task.prompt}`),
            "",
            "Use spec_validate_report_section for responses, assessments, and suggestions.",
            "Read the stored reviewer packet with spec_validate_packet_section.",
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

    spec_validate_source_verification: defineTool({
      description:
        "Page the recorded source-only verification rows for a report; rows are scoped verification evidence.",
      input: {
        report_id: z.string(),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).sourceVerification(args.report_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 50
        const rows = view.rows.slice(offset, offset + limit)
        return {
          content: JSON.stringify(
            {
              version: view.version,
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

    spec_validate_report_section: defineTool({
      description: "Return one paged section of the output-quality report being gated.",
      input: {
        report_id: z.string(),
        part: z.enum(["tasks", "responses", "assessments", "suggestions"]),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(10).optional(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).context(args.report_id)
        if (error !== null || view === null) return failure(error)
        const items =
          args.part === "tasks"
            ? view.report.tasks
            : args.part === "responses"
              ? view.report.responses
              : args.part === "assessments"
                ? view.report.assessments
                : view.report.suggestions
        const offset = args.offset ?? 0
        const limit = args.limit ?? 5
        const page = items.slice(offset, offset + limit)
        return {
          content: JSON.stringify(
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

    spec_validate_packet_section: defineTool({
      description: "Return one or more frozen packet sections the reviewer saw.",
      input: {
        report_id: z.string(),
        section_ids: z.array(z.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).packetSection(
          args.report_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          content: [
            `# Packet sections for ${args.report_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_validate_record: defineTool({
      description:
        "Record only the computed scoped satisfied/not-satisfied quality-gate outcome for a report; the outcome is quality evidence only, not approval or a verdict on the codebase.",
      input: {
        report_id: z.string(),
        validation: z.unknown(),
      },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).record(args.report_id, args.validation)
        if (error !== null || view === null) return failure(error)
        return {
          content: [
            `${view.status}: ${view.summary}`,
            view.path,
            view.actionable_suggestions.length === 0
              ? "Actionable suggestions: none"
              : `Actionable suggestions: ${view.actionable_suggestions.join(", ")}`,
          ].join("\n"),
        }
      },
    }),

    spec_validate_report: defineTool({
      description: "Read the scoped quality-gate evidence for an evaluation report.",
      input: { report_id: z.string() },
      async execute(args, context) {
        const [view, error] = await gate(context.directory).report(args.report_id)
        if (error !== null || view === null) return failure(error)
        return { content: view }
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
  content: string
  metadata: { code: string }
} {
  return {
    content: error ?? "The interview request did not return a result.",
    metadata: { code: "SPEC-INTERVIEW" },
  }
}
