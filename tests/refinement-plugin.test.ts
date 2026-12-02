import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import type { RefinementService } from "../src/refinement"
import { mergePluginAgents, pluginAgents } from "../plugin/opencode/src/agents"
import { pluginCommands } from "../plugin/opencode/src/commands"
import { refinementTools } from "../plugin/opencode/src/refinement-tools"

const context = {
  sessionID: "session",
  messageID: "message",
  agent: "spec-refine",
  directory: "/tmp",
  worktree: "/tmp",
  abort: new AbortController().signal,
  metadata: () => undefined,
  ask: async () => undefined,
}

describe("opencode refinement surface", () => {
  test("registers the spec command and agent boundaries", () => {
    const agents = pluginAgents()
    const commands = pluginCommands()

    expect(commands["spec"]?.agent).toBe("spec-refine")
    expect(commands["spec"]?.template).not.toContain("$ARGUMENTS")
    expect(commands["spec-refine"]).toBeUndefined()
    for (const command of [
      "spec-refine-status",
      "spec-refine-review",
      "spec-refine-patch",
      "spec-refine-apply",
      "spec-refine-cancel",
      "spec-refine-doctor",
    ]) {
      expect(commands[command]?.agent).toBe("spec-refine-maintainer")
    }
    expect(agents["spec-refine"]?.mode).toBe("primary")
    expect(agents["spec-refine"]?.tools?.["spec_refine_start"]).toBe(true)
    expect(agents["spec-refine"]?.tools?.["spec_refine_apply"]).toBe(false)
    expect(agents["spec-refine"]?.tools?.["spec_refine_cancel"]).toBe(false)
    expect(agents["spec-refine-maintainer"]?.mode).toBe("primary")
    expect(agents["spec-refine-maintainer"]?.tools?.["spec_refine_apply"]).toBe(true)
    expect(agents["spec-refine-maintainer"]?.tools?.["spec_refine_cancel"]).toBe(true)
    expect(agents["spec-refine-maintainer"]?.tools?.["spec_refine_review"]).toBe(true)
    expect(agents["spec-refine-maintainer"]?.tools?.["spec_refine_start"]).toBe(false)
    expect(agents["spec-refine-maintainer"]?.tools?.["read"]).toBe(false)
    const maintainerPermission = agents["spec-refine-maintainer"]?.permission as Record<
      string,
      string
    >
    expect(maintainerPermission["spec_refine_apply"]).toBe("allow")
    expect(maintainerPermission["bash"]).toBe("deny")
    expect(agents["spec-blind-reader"]?.tools?.["spec_refine_packet"]).toBe(true)
    expect(agents["spec-blind-reader"]?.tools?.["read"]).toBe(false)
    expect(agents["spec-blind-reader"]?.tools?.["bash"]).toBe(false)
    expect(agents["spec-judge"]?.tools?.["spec_refine_source"]).toBe(true)
    expect(agents["spec-judge"]?.tools?.["edit"]).toBe(false)
    expect(agents["spec-refiner"]?.tools?.["read"]).toBe(true)
    expect(agents["spec-refiner"]?.tools?.["spec_refine_source"]).toBe(false)
    expect(agents["spec-reviser"]?.tools?.["spec_refine_worktree_edit"]).toBe(true)
    expect(agents["spec-reviser"]?.tools?.["edit"]).toBe(false)
    const blindPermission = agents["spec-blind-reader"]?.permission as Record<string, string>
    const judgePermission = agents["spec-judge"]?.permission as Record<string, string>
    const reviserPermission = agents["spec-reviser"]?.permission as Record<string, string>
    expect(blindPermission["read"]).toBe("deny")
    expect(blindPermission["spec_refine_packet"]).toBe("allow")
    expect(judgePermission["read"]).toBe("deny")
    expect(judgePermission["spec_refine_source"]).toBe("allow")
    expect(reviserPermission["edit"]).toBe("deny")
    expect(reviserPermission["spec_refine_worktree_edit"]).toBe("allow")
  })

  test("starts refinement for the current working directory", async () => {
    const starts: Array<{ subject: string; iterations: number }> = []
    const fake = {
      async start(subject: string, iterations: number) {
        starts.push({ subject, iterations })
        return [
          {
            run_id: "RUN-start",
            phase: "blind",
            iteration: 1,
            iterations,
            subject_name: "tmp",
            subject_commit: "subject-commit",
            tool_base_commit: "tool-commit",
            actionable: 0,
            blockers: 0,
            majors: 0,
            minors: 0,
            criteria: {},
            gate_failures: 0,
            worktree: "/tmp/worktree",
            report_path: null,
            diff_path: null,
          },
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const result = await tools["spec_refine_start"]?.execute({}, context)

    expect(result).not.toBeUndefined()
    expect(starts).toEqual([{ subject: "/tmp", iterations: 3 }])
  })

  test("keeps agent prompts and tools when a model is configured", () => {
    const defaults = pluginAgents()
    const merged = mergePluginAgents({ "spec-judge": { model: "opencode/gpt-5" } })

    expect(merged["spec-judge"]?.model).toBe("opencode/gpt-5")
    expect(merged["spec-judge"]?.prompt).toBe(defaults["spec-judge"]?.prompt)
    expect(merged["spec-judge"]?.tools?.["spec_refine_source"]).toBe(true)
  })

  test("status defaults to the latest run and review renders the patch summary", async () => {
    const fake = {
      async status(runId?: string) {
        return [
          {
            run_id: runId ?? "RUN-latest",
            phase: "finished",
            iteration: 1,
            iterations: 1,
            subject_name: "subject",
            subject_commit: "subject-commit",
            tool_base_commit: "tool-commit",
            actionable: 0,
            blockers: 0,
            majors: 0,
            minors: 0,
            criteria: {},
            gate_failures: 0,
            worktree: "/tmp/worktree",
            report_path: null,
            diff_path: null,
          },
          null,
        ]
      },
      async review() {
        return [
          {
            run_id: "RUN-latest",
            phase: "finished",
            report: "# Report",
            scorecard: "| Criterion | Score |",
            judgment: { verdict: "pass", summary: "Good", issue_count: 0 },
            patch: {
              path: "/tmp/final.patch",
              files: ["src/analysis/value.ts"],
              additions: 1,
              deletions: 1,
              stat: "1 file changed",
            },
            artifacts: {
              blind: null,
              judgment: null,
              plan: null,
              revision: null,
              report: "/tmp/report.md",
              patch: "/tmp/final.patch",
            },
            applied: false,
          },
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const status = await tools["spec_refine_status"]?.execute({}, context)
    expect(status).not.toBeUndefined()
    if (status === undefined || typeof status === "string") throw new Error("status missing")
    expect(status.output).toContain("RUN-latest")
    const review = await tools["spec_refine_review"]?.execute({}, context)
    expect(review).not.toBeUndefined()
    if (review === undefined || typeof review === "string") throw new Error("review missing")
    expect(review.output).toContain("1 file changed")
    expect(review.output).toContain("src/analysis/value.ts")
  })

  test("returns packet screenshots as attachments", async () => {
    const fake = {
      async packet() {
        return [
          {
            output: "architecture",
            attachments: [
              { path: join("/tmp", "map.png"), mime: "image/png", filename: "map.png" },
            ],
          },
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const result = await tools["spec_refine_packet"]?.execute({ run_id: "RUN-test" }, context)

    expect(result).not.toBeUndefined()
    if (result === undefined || typeof result === "string") throw new Error("packet result missing")
    expect(result.output).toBe("architecture")
    expect(result.attachments?.[0]?.url).toBe("file:///tmp/map.png")
    expect(result.attachments?.[0]?.mime).toBe("image/png")
  })
})
