import type { Context } from "@opencode/plugin/promise/plugin"

export interface PluginCommandDefinition {
  description: string
  agent?: string
  template: string
}

export function pluginCommands(): Record<string, PluginCommandDefinition> {
  return {
    "spec-analyze": {
      description: "Analyze the repository into a generated snapshot",
      template: [
        "Analyze this repository for: $ARGUMENTS",
        "Call spec_analyze. Then call spec_status and summarize generated architecture, flows, findings, and unknowns.",
      ].join("\n\n"),
    },
    "spec-status": {
      description: "Show generated snapshot status, not refinement-run status",
      template: [
        "Show generated snapshot status.",
        "Call spec_status. This is not refinement-loop status; use /spec-refine-status for a run.",
      ].join("\n\n"),
    },
    "spec-review": {
      description: "Review generated architecture and findings",
      template: [
        "Review generated repository evidence from output alone. Source-free comprehension is the default; do not read source unless explicitly verifying an evidence anchor.",
        "Call spec_status, spec_context, spec_behavior, spec_query, spec_findings, and spec_validate. Cite generated evidence and confidence.",
      ].join("\n\n"),
    },
    "spec-design": {
      description: "Turn the discussion into target-design proposals",
      template: [
        "Draft target-design proposals for: $ARGUMENTS",
        "Call spec_design_view first. Then use spec_design_propose once per agreed change with a title and rationale quoted from the discussion. Never write design/architecture.json directly and never accept/reject; the sole write is appending a pending proposal via spec_design_propose; only human workbench decisions apply proposals.",
      ].join("\n\n"),
    },
    "spec-workbench": {
      description: "Open the architecture Map",
      template: ["Open the architecture Map.", "Call spec_workbench."].join("\n\n"),
    },
    spec: {
      description: "Run autonomous closed-loop analyzer refinement for the current repository",
      agent: "spec-refine",
      template: [
        "Start autonomous refinement of generated output for the current working directory.",
        "Arguments: $ARGUMENTS",
        "If the first argument is a positive integer, call spec_refine_start with that max_revisions cap; if a second non-negative integer is present, use it as max_gate_retries; if a third non-negative integer is present, use it as max_verification_retries. Otherwise call spec_refine_start without arguments and continue without a revision cap.",
        "The deterministic driver runs each role in a fresh session. After spec_refine_start returns, report the run id and stop; do not orchestrate roles yourself.",
      ].join("\n\n"),
    },
    "spec-interview": {
      description: "Run an output-quality evaluation and write a report",
      agent: "spec-interview",
      template: [
        "Evaluate generated output quality for the current repository: $ARGUMENTS",
        "Call spec_interview_start. Record reviewer tasks over the declared scope covering understanding, review judgment, lineage, runtime capture, information display, honesty, and refinement usefulness. Delegate packet responses to the output-only spec-answerer and claim verification to the source-only spec-source-answerer; never read the packet yourself. Verify the source verification covers every reviewer claim before assessment, assess every task against source and frozen packet, and record improvement suggestions for any output gap. The report is quality evidence only; not approval or a verdict on the codebase.",
        "Never edit files. Report the written report path and the full report.",
      ].join("\n\n"),
    },
    "spec-validate": {
      description:
        "Independently record the computed scoped quality-gate outcome for pending reports",
      agent: "spec-validate",
      template: [
        "Gate output-quality reports for the current repository: $ARGUMENTS",
        "Call spec_validate_start. For each pending report, independently recheck its quality metrics, packet read receipts, and byte-identical report reproduction; read its context, source verification, frozen packet sections, and source evidence; use spec_behavior for current behavior/type definitions. Gate zero source-dependent fair answers, zero unsupported claims, complete fair tasks for the declared scope, explicit gaps and unknowns, and deterministic reproduction. Record only the computed scoped satisfied/not-satisfied gate outcome with the packet view hash, as quality evidence only; not approval or a verdict on the codebase.",
        "Never edit files or implement suggestions. Report statuses, reasons, and artifact paths.",
      ].join("\n\n"),
    },
    checklist: {
      description: "Show how to launch the attached checklist runner",
      agent: "spec-checklist",
      template: [
        "Checklist runs are attached to a terminal or workbench page, not detached background processes.",
        "Tell the user to run `bun run checklist` in a terminal or open the workbench Checklist page and press Start.",
        "You may call spec_checklist_status to show the latest run.",
      ].join("\n\n"),
    },
    "checklist-status": {
      description: "Show the latest or selected checklist run",
      agent: "spec-checklist-maintainer",
      template: [
        "Show checklist run status: $ARGUMENTS",
        "Call spec_checklist_status. Omit the run id to use the latest run.",
      ].join("\n\n"),
    },
    "checklist-review": {
      description: "Show accepted commits and blocked checklist items",
      agent: "spec-checklist-maintainer",
      template: [
        "Review checklist run: $ARGUMENTS",
        "Call spec_checklist_review. Omit the run id to use the latest run.",
      ].join("\n\n"),
    },
    "checklist-cancel": {
      description: "Cancel an active checklist run",
      agent: "spec-checklist-maintainer",
      template: [
        "Cancel checklist run: $ARGUMENTS",
        "Call spec_checklist_status to confirm the active run, then call spec_checklist_cancel.",
      ].join("\n\n"),
    },
    "checklist-unblock": {
      description: "Unblock checklist items for the supervisor",
      agent: "spec-checklist-maintainer",
      template: [
        "Unblock checklist items for run: $ARGUMENTS",
        "Call spec_checklist_unblock with the run id and optional item id or hash. Omit both to unblock every blocked item.",
      ].join("\n\n"),
    },
    "spec-refine-list": {
      description: "List refinement runs, newest activity first",
      agent: "spec-refine-maintainer",
      template: [
        "List refinement runs.",
        "Call spec_refine_list. Show each run id, phase, revision, subject, and last update time.",
      ].join("\n\n"),
    },
    "spec-refine-status": {
      description: "Show refinement phase, revision, score, timing, and artifact paths",
      agent: "spec-refine-maintainer",
      template: [
        "Show refinement status for run: $ARGUMENTS",
        "Call spec_refine_status. Omit the run id to use the latest run.",
      ].join("\n\n"),
    },
    "spec-refine-review": {
      description: "Review a refinement report, scorecard, judgment, and patch",
      agent: "spec-refine-maintainer",
      template: [
        "Review refinement run: $ARGUMENTS",
        "Call spec_refine_review. Omit the run id to use the latest run. Show the report, scorecard, judgment summary, patch stat, and artifact paths. Do not edit anything.",
      ].join("\n\n"),
    },
    "spec-refine-patch": {
      description: "Show the final refinement patch for inspection",
      agent: "spec-refine-maintainer",
      template: [
        "Show refinement patch for run: $ARGUMENTS",
        "Call spec_refine_patch. Omit the run id to use the latest run. Show the patch stat and patch text. Do not apply or edit anything.",
      ].join("\n\n"),
    },
    "spec-refine-apply": {
      description: "Apply the final refinement patch to the working tree, unstaged",
      agent: "spec-refine-maintainer",
      template: [
        "Apply refinement run: $ARGUMENTS",
        "Show the patch stat with spec_refine_patch. Then call spec_refine_apply for the same run. It leaves changes unstaged and never commits. Report the applied files.",
      ].join("\n\n"),
    },
    "spec-refine-cancel": {
      description: "Stop an active refinement run and write its current patch and report",
      agent: "spec-refine-maintainer",
      template: [
        "Cancel refinement run: $ARGUMENTS",
        "Call spec_refine_status to confirm the active run, then call spec_refine_cancel. Omit the run id to cancel the latest active run. Report the written patch and report paths.",
      ].join("\n\n"),
    },
    "spec-check": {
      description: "Run deterministic gates only, without a model loop",
      agent: "spec-refine-maintainer",
      template: [
        "Run a gate-only check for the current repository.",
        "Call spec_refine_check. Report pass or fail, failures, determinism hashes, and the report path. Do not start or advance a run.",
      ].join("\n\n"),
    },
    "spec-refine-doctor": {
      description: "Check refinement dependencies without changing anything",
      agent: "spec-refine-maintainer",
      template: [
        "Check refinement dependencies.",
        "Call spec_refine_doctor. Report each missing dependency and the exact command needed to install or enable it. Do not install anything.",
      ].join("\n\n"),
    },
  }
}

export async function applyPluginCommands(context: Context): Promise<void> {
  await context.command.transform((editor) => {
    for (const [name, definition] of Object.entries(pluginCommands())) {
      editor.add({
        name,
        description: definition.description,
        execute: async (invocation) => {
          if (definition.agent !== undefined) {
            await context.session.switchAgent({
              sessionID: invocation.sessionID,
              agent: definition.agent,
            })
          }
          await context.session.prompt({
            ...invocation.prompt,
            text: definition.template.replaceAll("$ARGUMENTS", invocation.prompt.text),
            sessionID: invocation.sessionID,
            delivery: invocation.delivery,
          })
        },
      })
    }
  })
}
