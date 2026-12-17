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
import { defineTool, type ToolDefinition } from "./tool"
import { z } from "zod"

export interface RefinementToolDependencies {
  service(target: string): RefinementService
  usage?: (runId: string, sessionID: string) => Promise<RefinementUsage | null>
  startAutonomous?: (directory: string, runId: string) => void
}

export function refinementTools(
  dependencies: RefinementToolDependencies,
): Record<string, ToolDefinition> {
  const service = (directory: string) => dependencies.service(directory)

  return {
    spec_refine_start: defineTool({
      description:
        "Start an autonomous opencode-native refinement run for the current working directory. The deterministic driver runs each role in a fresh session.",
      input: {
        max_revisions: z
          .number()
          .int()
          .positive()
          .max(20)
          .optional()
          .describe(
            "Optional accepted-revision cap; omitted means continue until complete or handoff",
          ),
        max_gate_retries: z
          .number()
          .int()
          .min(0)
          .max(5)
          .optional()
          .describe("Extra candidate attempts allowed after gate failures"),
        max_verification_retries: z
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
          args.max_revisions ?? null,
          args.max_gate_retries ?? 1,
          args.max_verification_retries ?? 1,
        )
        if (error !== null || view === null) return failure(error)
        dependencies.startAutonomous?.(context.directory, view.run_id)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_list: defineTool({
      description: "List refinement runs, newest activity first.",
      input: {},
      async execute(_args, context) {
        const [runs, error] = await service(context.directory).listRuns()
        if (error !== null || runs === null) return failure(error)
        return { content: formatRuns(runs) }
      },
    }),

    spec_refine_status: defineTool({
      description: "Show refinement phase, revision, score, timing, and artifact paths.",
      input: {
        run_id: z.string().optional().describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).status(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_review: defineTool({
      description: "Read the report, scorecard, latest judgment summary, and patch summary.",
      input: {
        run_id: z.string().optional().describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).review(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatReview(view) }
      },
    }),

    spec_refine_patch: defineTool({
      description: "Return the final refinement patch text and summary for inspection.",
      input: {
        run_id: z.string().optional().describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).patch(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatPatch(view) }
      },
    }),

    spec_refine_apply: defineTool({
      description:
        "Apply the final refinement patch to the main working tree, unstaged. Never commits.",
      input: {
        run_id: z.string().optional().describe("Refinement run id; defaults to the latest run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).apply(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatApply(view) }
      },
    }),

    spec_refine_cancel: defineTool({
      description: "Stop an active refinement run and write its current patch and report.",
      input: {
        run_id: z
          .string()
          .optional()
          .describe("Refinement run id; defaults to the latest active run"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).cancel(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_check: defineTool({
      description:
        "Run deterministic gates only for the current repository; no blind, judge, refiner, or reviser.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).check()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_doctor: defineTool({
      description: "Check refinement dependencies without modifying anything.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).doctor()
        if (error !== null || view === null) return failure(error)
        return { content: formatDoctor(view) }
      },
    }),

    spec_refine_packet: defineTool({
      description: "List the blind packet sections and return end-user workbench screenshots.",
      input: {
        run_id: z.string().describe("Refinement run id"),
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(500).optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).packet(args.run_id)
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 200
        const sections = view.manifest.sections.slice(offset, offset + limit)
        const next = offset + sections.length
        const text = [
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
        ].join("\n")
        return {
          content: [
            { type: "text", text },
            ...view.attachments.map((attachment) => ({
              type: "file" as const,
              uri: pathToFileURL(attachment.path).href,
              mime: attachment.mime,
              name: attachment.filename,
            })),
          ],
        }
      },
    }),

    spec_refine_packet_section: defineTool({
      description: "Return one or more frozen blind packet sections.",
      input: {
        run_id: z.string(),
        section_ids: z.array(z.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).packetSections(
          args.run_id,
          args.section_ids,
        )
        if (error !== null || view === null) return failure(error)
        return {
          content: [
            `# Packet sections for ${args.run_id}`,
            "",
            ...view.flatMap((section) => [`## ${section.title}`, "", section.text, ""]),
          ].join("\n"),
        }
      },
    }),

    spec_refine_source_list: defineTool({
      description: "List files from the latest analyzed snapshot.",
      input: {
        run_id: z.string(),
        query: z.string().optional(),
      },
      async execute(args, context) {
        const [view, error] = service(context.directory).sourceList(args.run_id, args.query ?? "")
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_source: defineTool({
      description:
        "Read a file from the latest analyzed snapshot. Paths outside the snapshot are rejected.",
      input: {
        run_id: z.string(),
        path: z.string(),
        start_line: z.number().int().positive().optional(),
        end_line: z.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).sourceRead(
          args.run_id,
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_source_search: defineTool({
      description: "Search only files from the latest analyzed snapshot.",
      input: {
        run_id: z.string(),
        query: z.string(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).sourceSearch(args.run_id, args.query)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_record_blind: defineTool({
      description: "Record the blind analyst JSON for the current packet and advance to judgment.",
      input: {
        run_id: z.string(),
        analysis: z.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordBlind(
          args.run_id,
          args.analysis,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_record_judgment: defineTool({
      description: "Validate and record the judge JSON. Evidence paths and lines are checked.",
      input: {
        run_id: z.string(),
        judgment: z.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordJudgment(
          args.run_id,
          args.judgment,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_artifact: defineTool({
      description:
        "Read a recorded blind analysis, judgment, plan, revision, gate report, or candidate patch.",
      input: {
        run_id: z.string(),
        kind: z.enum(["blind", "judgment", "plan", "revision", "gate", "patch"]),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).artifact(
          args.run_id,
          args.kind as ArtifactKind,
        )
        if (error !== null || view === null) return failure(error)
        return { content: view.text }
      },
    }),

    spec_refine_record_plan: defineTool({
      description: "Record the refiner plan and advance to the reviser phase.",
      input: {
        run_id: z.string(),
        plan: z.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordPlan(
          args.run_id,
          args.plan,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_worktree_read: defineTool({
      description: "Read a file from the isolated analyzer worktree.",
      input: {
        run_id: z.string(),
        path: z.string(),
        start_line: z.number().int().positive().optional(),
        end_line: z.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).readWorktree(
          args.run_id,
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_worktree_write: defineTool({
      description: "Write a new file inside the isolated analyzer worktree.",
      input: {
        run_id: z.string(),
        path: z.string(),
        content: z.string(),
      },
      async execute(args, context) {
        const [written, error] = await service(context.directory).writeWorktree(
          args.run_id,
          args.path,
          args.content,
        )
        if (error !== null || written === null) return failure(error)
        return { content: `wrote ${args.path}` }
      },
    }),

    spec_refine_worktree_edit: defineTool({
      description: "Replace unique text in an isolated worktree file.",
      input: {
        run_id: z.string(),
        path: z.string(),
        old_text: z.string(),
        new_text: z.string(),
      },
      async execute(args, context) {
        const [edited, error] = await service(context.directory).editWorktree(
          args.run_id,
          args.path,
          args.old_text,
          args.new_text,
        )
        if (error !== null || edited === null) return failure(error)
        return { content: `edited ${args.path}` }
      },
    }),

    spec_refine_worktree_bash: defineTool({
      description: "Run an allowed command inside the isolated analyzer worktree.",
      input: {
        run_id: z.string(),
        command: z.array(z.string()).min(1),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).bashWorktree(
          args.run_id,
          args.command,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_refine_record_revision: defineTool({
      description: "Commit the candidate revision, save its patch, and advance to the gate phase.",
      input: {
        run_id: z.string(),
        revision: z.unknown(),
      },
      async execute(args, context) {
        const usage = await dependencies.usage?.(args.run_id, context.sessionID)
        const [view, error] = await service(context.directory).recordRevision(
          args.run_id,
          args.revision,
          usage ?? undefined,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_gate: defineTool({
      description:
        "Run format check, lint, typecheck, tests, path guards, and determinism gates on the candidate.",
      input: { run_id: z.string() },
      async execute(args, context) {
        const [view, error] = await service(context.directory).gate(args.run_id)
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_refine_finish: defineTool({
      description: "Write the final patch and report for human review.",
      input: {
        run_id: z.string(),
        keep_worktree: z.boolean().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).finish(
          args.run_id,
          args.keep_worktree ?? false,
        )
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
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
        `${run.run_id}  ${run.phase}  revision ${run.revision}/${run.max_revisions ?? "unlimited"} attempt ${run.attempt} verification ${run.verification_retries}/${run.max_verification_retries}  ${run.subject_name}  ${run.updated_at}`,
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
  content: string
  metadata: { code: string }
} {
  return {
    content: error ?? "The refinement request did not return a result.",
    metadata: { code: "SPEC-REFINE" },
  }
}
