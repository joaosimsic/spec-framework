import { pathToFileURL } from "node:url"
import type {
  ArtifactKind,
  RefinementApplyView,
  RefinementDoctorView,
  RefinementPatchView,
  RefinementReviewView,
  RefinementRunSummary,
  RefinementService,
  RefinementStatusView,
  RefinementUsage,
} from "@spec-framework/cli/plugin"
import { tool, type ToolDefinition } from "./compat"

export interface RefinementToolDependencies {
  service(target: string): RefinementService
  usage?: (runId: string, sessionID: string) => Promise<RefinementUsage | null>
}

export function refinementTools(
  dependencies: RefinementToolDependencies,
): Record<string, ToolDefinition> {
  const service = (directory: string) => dependencies.service(directory)

  return {
    spec_refine_start: tool({
      description:
        "Start an opencode-native refinement run for the current working directory after a baseline preflight.",
      args: {
        max_revisions: tool.schema
          .number()
          .int()
          .positive()
          .max(20)
          .optional()
          .describe("Maximum isolated candidate revisions; each accepted revision is verified"),
        max_gate_retries: tool.schema
          .number()
          .int()
          .min(0)
          .max(5)
          .optional()
          .describe("Extra candidate attempts allowed after gate failures"),
        max_verification_retries: tool.schema
          .number()
          .int()
          .min(0)
          .max(5)
          .optional()
          .describe("Extra candidate attempts allowed after judged candidate rejection"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).start(
          context.directory,
          args.max_revisions ?? 1,
          args.max_gate_retries ?? 1,
          args.max_verification_retries ?? 1,
        )
        if (error !== null || view === null) return failure(error)
        return { title: `Refinement ${view.run_id}`, output: formatStatus(view) }
      },
    }),

    spec_refine_list: tool({
      description: "List refinement runs, newest activity first.",
      args: {},
      async execute(_args, context) {
        const [runs, error] = await service(context.directory).listRuns()
        if (error !== null || runs === null) return failure(error)
        return { title: "Refinement runs", output: formatRuns(runs) }
      },
    }),

    spec_refine_status: tool({
      description: "Show refinement phase, revision, score, timing, and artifact paths.",
      args: {
        run_id: tool.schema
          .string()
          .optional()
          .describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).status(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { output: formatStatus(view) }
      },
    }),

    spec_refine_review: tool({
      description: "Read the report, scorecard, latest judgment summary, and patch summary.",
      args: {
        run_id: tool.schema
          .string()
          .optional()
          .describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).review(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { title: `Review ${view.run_id}`, output: formatReview(view) }
      },
    }),

    spec_refine_patch: tool({
      description: "Return the final refinement patch text and summary for inspection.",
      args: {
        run_id: tool.schema
          .string()
          .optional()
          .describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).patch(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { title: `Patch ${view.run_id}`, output: formatPatch(view) }
      },
    }),

    spec_refine_apply: tool({
      description:
        "Apply the final refinement patch to the main working tree, unstaged. Never commits.",
      args: {
        run_id: tool.schema
          .string()
          .optional()
          .describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).apply(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { title: `Applied ${view.run_id}`, output: formatApply(view) }
      },
    }),

    spec_refine_cancel: tool({
      description: "Stop an active refinement run and write its current patch and report.",
      args: {
        run_id: tool.schema
          .string()
          .optional()
          .describe("Refinement run id; defaults to the latest active run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).cancel(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { title: `Cancelled ${view.run_id}`, output: formatStatus(view) }
      },
    }),

    spec_refine_check: tool({
      description:
        "Run deterministic gates only for the current repository; no blind, judge, refiner, or reviser.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).check()
        if (error !== null || view === null) return failure(error)
        return { title: "Gate check complete", output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_doctor: tool({
      description: "Check refinement dependencies without modifying anything.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).doctor()
        if (error !== null || view === null) return failure(error)
        return { title: "Refinement doctor", output: formatDoctor(view) }
      },
    }),

    spec_refine_packet: tool({
      description: "List the blind packet sections and return end-user workbench screenshots.",
      args: {
        run_id: tool.schema.string().describe("Refinement run id"),
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(500).optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).packet(args.run_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 200
        const sections = view.manifest.sections.slice(offset, offset + limit)
        const next = offset + sections.length
        return {
          title: "Blind output packet",
          output: [
            "# Blind output packet",
            "",
            `Run: ${args.run_id}`,
            `Packet view: ${view.manifest.hash}`,
            `Total bytes: ${view.manifest.total_bytes}`,
            "",
            "Fetch every section marked required with spec_refine_packet_section before answering.",
            "Batch sections so each call stays under 24000 bytes.",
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
          attachments: view.attachments.map((attachment) => ({
            type: "file" as const,
            mime: attachment.mime,
            url: pathToFileURL(attachment.path).href,
            filename: attachment.filename,
          })),
        }
      },
    }),

    spec_refine_packet_section: tool({
      description: "Return one or more frozen blind packet sections.",
      args: {
        run_id: tool.schema.string(),
        section_ids: tool.schema.array(tool.schema.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).packetSections(
          args.run_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          title: "Blind packet sections",
          output: [
            `# Packet sections for ${args.run_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_refine_source_list: tool({
      description: "List files from the latest analyzed snapshot.",
      args: {
        run_id: tool.schema.string(),
        query: tool.schema.string().optional(),
      },
      async execute(args, context) {
        const [view, error] = service(context.directory).sourceList(args.run_id, args.query ?? "")
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_source: tool({
      description:
        "Read a file from the latest analyzed snapshot. Paths outside the snapshot are rejected.",
      args: {
        run_id: tool.schema.string(),
        path: tool.schema.string(),
        start_line: tool.schema.number().int().positive().optional(),
        end_line: tool.schema.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).sourceRead(
          args.run_id,
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_source_search: tool({
      description: "Search only files from the latest analyzed snapshot.",
      args: {
        run_id: tool.schema.string(),
        query: tool.schema.string(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).sourceSearch(args.run_id, args.query)
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_record_blind: tool({
      description: "Record the blind analyst JSON for the current packet and advance to judgment.",
      args: {
        run_id: tool.schema.string(),
        analysis: tool.schema.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordBlind(
          args.run_id,
          args.analysis,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Blind analysis recorded", output: formatStatus(view) }
      },
    }),

    spec_refine_record_judgment: tool({
      description: "Validate and record the judge JSON. Evidence paths and lines are checked.",
      args: {
        run_id: tool.schema.string(),
        judgment: tool.schema.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordJudgment(
          args.run_id,
          args.judgment,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Judgment recorded", output: formatStatus(view) }
      },
    }),

    spec_refine_artifact: tool({
      description:
        "Read a recorded blind analysis, judgment, plan, revision, gate report, or candidate patch.",
      args: {
        run_id: tool.schema.string(),
        kind: tool.schema.enum(["blind", "judgment", "plan", "revision", "gate", "patch"]),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).artifact(
          args.run_id,
          args.kind as ArtifactKind,
        )
        if (error !== null || view === null) return failure(error)
        return { title: `${view.kind} artifact`, output: view.text }
      },
    }),

    spec_refine_record_plan: tool({
      description: "Record the refiner plan and advance to the reviser phase.",
      args: {
        run_id: tool.schema.string(),
        plan: tool.schema.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordPlan(
          args.run_id,
          args.plan,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Refinement plan recorded", output: formatStatus(view) }
      },
    }),

    spec_refine_worktree_read: tool({
      description: "Read a file from the isolated analyzer worktree.",
      args: {
        run_id: tool.schema.string(),
        path: tool.schema.string(),
        start_line: tool.schema.number().int().positive().optional(),
        end_line: tool.schema.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).readWorktree(
          args.run_id,
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_worktree_write: tool({
      description: "Write a new file inside the isolated analyzer worktree.",
      args: {
        run_id: tool.schema.string(),
        path: tool.schema.string(),
        content: tool.schema.string(),
      },
      async execute(args, context) {
        const [written, error] = await service(context.directory).writeWorktree(
          args.run_id,
          args.path,
          args.content,
        )
        if (error !== null || written === null) return failure(error)
        return { output: `wrote ${args.path}` }
      },
    }),

    spec_refine_worktree_edit: tool({
      description: "Replace unique text in an isolated worktree file.",
      args: {
        run_id: tool.schema.string(),
        path: tool.schema.string(),
        old_text: tool.schema.string(),
        new_text: tool.schema.string(),
      },
      async execute(args, context) {
        const [edited, error] = await service(context.directory).editWorktree(
          args.run_id,
          args.path,
          args.old_text,
          args.new_text,
        )
        if (error !== null || edited === null) return failure(error)
        return { output: `edited ${args.path}` }
      },
    }),

    spec_refine_worktree_bash: tool({
      description: "Run an allowed command inside the isolated analyzer worktree.",
      args: {
        run_id: tool.schema.string(),
        command: tool.schema.array(tool.schema.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).bashWorktree(
          args.run_id,
          args.command,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_record_revision: tool({
      description: "Commit the candidate revision, save its patch, and advance to the gate phase.",
      args: {
        run_id: tool.schema.string(),
        revision: tool.schema.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordRevision(
          args.run_id,
          args.revision,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Revision recorded", output: formatStatus(view) }
      },
    }),

    spec_refine_gate: tool({
      description:
        "Run format check, lint, typecheck, tests, path guards, and determinism gates on the candidate.",
      args: { run_id: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await service(context.directory).gate(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { title: "Gate complete", output: formatStatus(view) }
      },
    }),

    spec_refine_finish: tool({
      description: "Write the final patch and report for human review.",
      args: {
        run_id: tool.schema.string(),
        keep_worktree: tool.schema.boolean().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).finish(
          args.run_id,
          args.keep_worktree ?? false,
        )
        if (error !== null || view === null) return failure(error)
        return { title: "Refinement finished", output: formatStatus(view) }
      },
    }),
  }
}

function formatStatus(view: RefinementStatusView): string {
  return JSON.stringify(view, null, 2)
}

function formatRuns(runs: RefinementRunSummary[]): string {
  if (runs.length === 0) return "No refinement runs."
  return runs
    .map(
      (run) =>
        `${run.run_id}  ${run.phase}  revision ${run.revision}/${run.max_revisions} attempt ${run.attempt} verification ${run.verification_retries}/${run.max_verification_retries}  ${run.subject_name}  ${run.updated_at}`,
    )
    .join("\n")
}

function formatReview(view: RefinementReviewView): string {
  const lines = [
    `Run: ${view.run_id}`,
    `Phase: ${view.phase}`,
    `Accepted revision: ${view.accepted_revision}`,
    `Applied: ${view.applied ? "yes" : "no"}`,
    "",
    "## Scorecard",
    "",
    view.scorecard,
    "",
    "## Latest judgment",
    "",
    view.judgment === null
      ? "none"
      : `${view.judgment.verdict}: ${view.judgment.summary} (${view.judgment.issue_count} issues)`,
    "",
    "## Patch",
    "",
    view.patch === null
      ? [
          "No accepted changes.",
          ...(view.rejected_patches.length === 0
            ? []
            : [
                "Rejected candidate patches:",
                ...view.rejected_patches.map(
                  (patch) =>
                    `- revision ${patch.revision} attempt ${patch.attempt}: ${patch.path} (${patch.rejection})`,
                ),
              ]),
        ].join("\n")
      : [
          `${view.patch.files.length} ${view.patch.files.length === 1 ? "file" : "files"}, +${view.patch.additions} -${view.patch.deletions}`,
          ...view.patch.files.map((path) => `- ${path}`),
          view.patch.stat,
        ].join("\n"),
    "",
    "## Artifacts",
    "",
    ...Object.entries(view.artifacts).map(([name, path]) => `${name}: ${path ?? "none"}`),
    "",
    "## Report",
    "",
    view.report ?? "none",
  ]

  return lines.join("\n")
}

function formatPatch(view: RefinementPatchView): string {
  if (view.text.trim() === "") {
    return "No accepted changes. Use /spec-refine-review to list rejected candidate patches."
  }
  const summary = [
    `${view.summary.files.length} ${view.summary.files.length === 1 ? "file" : "files"}, +${view.summary.additions} -${view.summary.deletions}`,
    ...view.summary.files.map((path) => `- ${path}`),
    view.summary.stat,
  ].join("\n")

  return `${summary}\n\n${view.text}`
}

function formatApply(view: RefinementApplyView): string {
  return [
    `Applied ${view.run_id} to the working tree, unstaged.`,
    `Patch: ${view.patch_path}`,
    `Applied at: ${view.applied_at}`,
    "Files:",
    ...view.paths.map((path) => `- ${path}`),
    "No commit or stage was created.",
  ].join("\n")
}

function formatDoctor(view: RefinementDoctorView): string {
  return [
    view.ready ? "Refinement dependencies are ready." : "Refinement dependencies are missing.",
    ...view.checks.map((check) => `${check.ok ? "ok" : "missing"}  ${check.name}: ${check.detail}`),
  ].join("\n")
}

function failure(error: string | null): {
  title: string
  output: string
  metadata: { code: string }
} {
  return {
    title: "Refinement request failed",
    output: error ?? "The refinement request did not return a result.",
    metadata: { code: "SPEC-REFINE" },
  }
}
