import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import type { RefinementService } from "../src/refinement"
import {
  applyPluginAgents,
  pluginAgents,
  type AgentPermissionRule,
} from "../plugin/opencode/src/agents"
import { applyPluginCommands, pluginCommands } from "../plugin/opencode/src/commands"
import plugin from "../plugin/opencode/src/index"
import { refinementTools } from "../plugin/opencode/src/refinement-tools"
import { pluginSkills } from "../plugin/opencode/src/skills"
import { allows, contentOf, effectOf, fileContents } from "./plugin-test-helpers"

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
  test("exports an OpenCode v2 plugin definition", () => {
    expect(plugin.id).toBe("spec-framework")
    expect(typeof plugin.setup).toBe("function")
  })

  test("loads the bundled skills", async () => {
    const [skills, error] = await pluginSkills()
    expect(error).toBeNull()
    expect(skills?.map((skill) => String(skill.id)).sort()).toEqual([
      "spec-audit",
      "spec-design",
      "spec-refactor-impact",
    ])
  })

  test("registers v2 command handlers with agent switching and arguments", async () => {
    const definitions: Array<{
      name: string
      execute(input: {
        sessionID: string
        prompt: { text: string }
        delivery: "steer" | "queue"
      }): Promise<void>
    }> = []
    const switches: unknown[] = []
    const prompts: Record<string, unknown>[] = []
    const context = {
      command: {
        transform: async (
          callback: (editor: {
            add(definition: {
              name: string
              execute(input: {
                sessionID: string
                prompt: { text: string }
                delivery: "steer" | "queue"
              }): Promise<void>
            }): void
          }) => void,
        ) => {
          callback({ add: (definition) => definitions.push(definition) })
        },
      },
      session: {
        switchAgent: async (input: unknown) => {
          switches.push(input)
        },
        prompt: async (input: unknown) => {
          prompts.push(input as Record<string, unknown>)
        },
      },
    } as unknown as Parameters<typeof applyPluginCommands>[0]
    await applyPluginCommands(context)

    const spec = definitions.find((definition) => definition.name === "spec")
    await spec?.execute({
      sessionID: "session",
      prompt: { text: "2 1 0" },
      delivery: "steer",
    })
    expect(switches).toEqual([{ sessionID: "session", agent: "spec-refine" }])
    expect(prompts[0]?.text).toContain("Arguments: 2 1 0")

    const status = definitions.find((definition) => definition.name === "spec-status")
    await status?.execute({
      sessionID: "session",
      prompt: { text: "" },
      delivery: "queue",
    })
    expect(switches).toHaveLength(1)
    expect(prompts[1]?.delivery).toBe("queue")
  })

  test("registers the spec command and agent boundaries", () => {
    const agents = pluginAgents()
    const commands = pluginCommands()

    expect(commands["spec"]?.agent).toBe("spec-refine")
    expect(commands["spec"]?.template).toContain("$ARGUMENTS")
    expect(commands["spec-refine"]).toBeUndefined()
    expect(commands["spec-check"]?.agent).toBe("spec-refine-maintainer")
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
    expect(allows(agents["spec-refine"], "spec_refine_start")).toBe(true)
    expect(allows(agents["spec-refine"], "spec_refine_apply")).toBe(false)
    expect(allows(agents["spec-refine"], "spec_refine_cancel")).toBe(false)
    expect(agents["spec-refine-maintainer"]?.mode).toBe("primary")
    expect(allows(agents["spec-refine-maintainer"], "spec_refine_apply")).toBe(true)
    expect(allows(agents["spec-refine-maintainer"], "spec_refine_cancel")).toBe(true)
    expect(allows(agents["spec-refine-maintainer"], "spec_refine_review")).toBe(true)
    expect(allows(agents["spec-refine-maintainer"], "spec_refine_check")).toBe(true)
    expect(allows(agents["spec-refine-maintainer"], "spec_refine_start")).toBe(false)
    expect(allows(agents["spec-refine-maintainer"], "read")).toBe(false)
    expect(effectOf(agents["spec-refine-maintainer"], "spec_refine_apply")).toBe("allow")
    expect(effectOf(agents["spec-refine-maintainer"], "shell")).toBe("deny")
    expect(allows(agents["spec-blind-reader"], "spec_refine_packet")).toBe(true)
    expect(allows(agents["spec-blind-reader"], "spec_refine_packet_section")).toBe(true)
    expect(allows(agents["spec-blind-reader"], "read")).toBe(false)
    expect(allows(agents["spec-blind-reader"], "shell")).toBe(false)
    expect(allows(agents["spec-judge"], "spec_refine_source")).toBe(true)
    expect(allows(agents["spec-judge"], "edit")).toBe(false)
    expect(allows(agents["spec-refiner"], "read")).toBe(true)
    expect(allows(agents["spec-refiner"], "spec_refine_source")).toBe(false)
    expect(allows(agents["spec-reviser"], "spec_refine_worktree_edit")).toBe(true)
    expect(allows(agents["spec-reviser"], "edit")).toBe(false)
    expect(effectOf(agents["spec-blind-reader"], "read")).toBe("deny")
    expect(effectOf(agents["spec-blind-reader"], "spec_refine_packet")).toBe("allow")
    expect(effectOf(agents["spec-judge"], "read")).toBe("deny")
    expect(effectOf(agents["spec-judge"], "spec_refine_packet_section")).toBe("allow")
    expect(effectOf(agents["spec-judge"], "spec_refine_source")).toBe("allow")
    expect(effectOf(agents["spec-reviser"], "edit")).toBe("deny")
    expect(effectOf(agents["spec-reviser"], "spec_refine_worktree_edit")).toBe("allow")
    expect(allows(agents["spec-equivalence"], "subagent")).toBe(true)
  })

  test("starts autonomous refinement for the current working directory", async () => {
    const starts: Array<{
      subject: string
      maxRevisions: number | null
      maxGateRetries: number
      maxVerificationRetries: number
    }> = []
    const fake = {
      async start(
        subject: string,
        maxRevisions: number | null,
        maxGateRetries: number,
        maxVerificationRetries: number,
      ) {
        starts.push({ subject, maxRevisions, maxGateRetries, maxVerificationRetries })
        return [
          {
            run_id: "RUN-start",
            phase: "blind",
            revision: 0,
            max_revisions: maxRevisions,
            attempt: 0,
            max_gate_retries: maxGateRetries,
            verification_retries: 0,
            max_verification_retries: maxVerificationRetries,
            accepted_revision: 0,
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
    await tools["spec_refine_start"]?.execute(
      { max_revisions: 2, max_gate_retries: 0, max_verification_retries: 3 },
      context,
    )

    expect(result).not.toBeUndefined()
    expect(starts).toEqual([
      { subject: "/tmp", maxRevisions: null, maxGateRetries: 1, maxVerificationRetries: 1 },
      { subject: "/tmp", maxRevisions: 2, maxGateRetries: 0, maxVerificationRetries: 3 },
    ])
  })

  test("shows no accepted changes for an empty final patch", async () => {
    const fake = {
      async patch() {
        return [
          {
            run_id: "RUN-empty",
            text: "",
            summary: {
              path: "/tmp/final.patch",
              files: [],
              additions: 0,
              deletions: 0,
              stat: "no changes",
            },
          },
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const result = await tools["spec_refine_patch"]?.execute({}, context)
    expect(result).not.toBeUndefined()
    if (result === undefined || typeof result === "string") throw new Error("patch missing")
    expect(contentOf(result)).toContain("No accepted changes.")
  })

  test("runs a gate-only check", async () => {
    const fake = {
      async check() {
        return [
          {
            check_id: "CHECK-1",
            directory: "/tmp/check",
            report_path: "/tmp/check/report.md",
            passed: true,
            deterministic: true,
            determinism: { firstHash: "same", secondHash: "same" },
            failures: [],
            commands: [],
            changed_paths: [],
          },
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const result = await tools["spec_refine_check"]?.execute({}, context)
    expect(result).not.toBeUndefined()
    if (result === undefined || typeof result === "string") throw new Error("check missing")
    expect(contentOf(result)).toContain('"passed": true')
  })

  test("keeps agent prompts and tools when a model is configured", () => {
    const defaults = pluginAgents()
    const judge = {
      id: "spec-judge",
      model: "opencode/gpt-5",
      description: "",
      mode: "primary",
      system: "",
      permissions: [] as AgentPermissionRule[],
    }
    const editor = {
      update(id: string, update: (agent: typeof judge) => void) {
        if (id === "spec-judge") update(judge)
      },
    } as unknown as Parameters<typeof applyPluginAgents>[0]
    applyPluginAgents(editor)

    expect(judge.model).toBe("opencode/gpt-5")
    expect(judge.system).toBe(defaults["spec-judge"]?.system)
    expect(judge.permissions.find((rule) => rule.action === "spec_refine_source")?.effect).toBe(
      "allow",
    )
  })

  test("status defaults to the latest run and review renders the patch summary", async () => {
    const fake = {
      async status(runId?: string) {
        return [
          {
            run_id: runId ?? "RUN-latest",
            phase: "finished",
            revision: 1,
            max_revisions: 1,
            attempt: 1,
            max_gate_retries: 1,
            verification_retries: 0,
            max_verification_retries: 1,
            accepted_revision: 1,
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
            accepted_revision: 1,
            rejected_patches: [],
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
    expect(contentOf(status)).toContain("RUN-latest")
    const review = await tools["spec_refine_review"]?.execute({}, context)
    expect(review).not.toBeUndefined()
    if (review === undefined || typeof review === "string") throw new Error("review missing")
    expect(contentOf(review)).toContain("1 file changed")
    expect(contentOf(review)).toContain("src/analysis/value.ts")
  })

  test("shows no accepted changes and rejected candidate patches", async () => {
    const fake = {
      async review() {
        return [
          {
            run_id: "RUN-rejected",
            phase: "finished",
            report: "# Report",
            scorecard: "| Criterion | Score |",
            judgment: { verdict: "needs_refinement", summary: "Still wrong", issue_count: 1 },
            patch: null,
            accepted_revision: 0,
            rejected_patches: [
              {
                revision: 1,
                attempt: 2,
                path: "/tmp/candidate.patch",
                rejection: "candidate regressed the accepted representation",
              },
            ],
            artifacts: {
              blind: null,
              judgment: null,
              plan: null,
              revision: null,
              gate: null,
              report: "/tmp/report.md",
              patch: null,
            },
            applied: false,
          },
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const review = await tools["spec_refine_review"]?.execute({}, context)
    expect(review).not.toBeUndefined()
    if (review === undefined || typeof review === "string") throw new Error("review missing")
    expect(contentOf(review)).toContain("Accepted revision: 0")
    expect(contentOf(review)).toContain("No accepted changes.")
    expect(contentOf(review)).toContain("/tmp/candidate.patch")
  })

  test("returns packet table of contents and screenshots", async () => {
    const fake = {
      async packet() {
        return [
          {
            manifest: {
              version: 1,
              hash: "packet-hash",
              total_bytes: 24,
              sections: [
                {
                  id: "metadata",
                  title: "Packet Metadata",
                  bytes: 24,
                  hash: "section-hash",
                  required: true,
                },
              ],
            },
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
    expect(contentOf(result)).toContain("Packet view: packet-hash")
    expect(contentOf(result)).toContain("metadata — Packet Metadata — 24 bytes — required")
    expect(fileContents(result)[0]?.uri).toBe("file:///tmp/map.png")
    expect(fileContents(result)[0]?.mime).toBe("image/png")
    expect(fileContents(result)[0]?.name).toBe("map.png")
  })

  test("returns frozen packet sections", async () => {
    const fake = {
      async packetSections() {
        return [
          [
            {
              id: "metadata",
              title: "Packet Metadata",
              text: "- subject: fixture",
              bytes: 17,
            },
          ],
          null,
        ]
      },
    } as unknown as RefinementService
    const tools = refinementTools({ service: () => fake })
    const result = await tools["spec_refine_packet_section"]?.execute(
      { run_id: "RUN-test", section_ids: ["metadata"] },
      context,
    )

    expect(result).not.toBeUndefined()
    if (result === undefined || typeof result === "string")
      throw new Error("section result missing")
    expect(contentOf(result)).toContain("## Packet Metadata")
    expect(contentOf(result)).toContain("- subject: fixture")
  })
})
