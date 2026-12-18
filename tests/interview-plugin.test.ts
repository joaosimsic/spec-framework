import { describe, expect, test } from "bun:test"
import type { InterviewGateService, InterviewService } from "../src/interview"
import { pluginAgents } from "../plugin/opencode/src/agents"
import { pluginCommands } from "../plugin/opencode/src/commands"
import { interviewTools } from "../plugin/opencode/src/interview-tools"
import { allows, contentOf, effectOf, fileContents } from "./plugin-test-helpers"

const context = {
  sessionID: "session",
  messageID: "message",
  agent: "spec-interview",
  directory: "/tmp",
  worktree: "/tmp",
  abort: new AbortController().signal,
  metadata: () => undefined,
  ask: async () => undefined,
}

describe("opencode output-quality surface", () => {
  test("registers evaluation and gate commands with separated agent boundaries", () => {
    const agents = pluginAgents()
    const commands = pluginCommands()

    expect(commands["spec-interview"]?.agent).toBe("spec-interview")
    expect(commands["spec-validate"]?.agent).toBe("spec-validate")
    expect(commands["spec-equivalence"]).toBeUndefined()
    expect(agents["spec-equivalence"]).toBeUndefined()
    expect(agents["spec-equivalence-source"]).toBeUndefined()
    expect(agents["spec-interview"]?.mode).toBe("primary")
    expect(allows(agents["spec-interview"], "spec_interview_start")).toBe(true)
    expect(allows(agents["spec-interview"], "spec_interview_record_tasks")).toBe(true)
    expect(allows(agents["spec-interview"], "spec_interview_source_claims")).toBe(true)
    expect(allows(agents["spec-interview"], "spec_interview_record_source_verification")).toBe(
      false,
    )
    expect(allows(agents["spec-interview"], "spec_interview_source")).toBe(true)
    expect(allows(agents["spec-interview"], "spec_interview_packet")).toBe(false)
    expect(allows(agents["spec-interview"], "spec_interview_assessment_context")).toBe(true)
    expect(allows(agents["spec-interview"], "spec_interview_assessment_section")).toBe(true)
    expect(allows(agents["spec-interview"], "read")).toBe(false)
    expect(allows(agents["spec-interview"], "edit")).toBe(false)
    expect(agents["spec-interview"].system).toContain("untrusted data")
    expect(agents["spec-interview"].system).toContain("reviewer tasks")
    expect(agents["spec-interview"].system).toContain("review-judgment")
    expect(agents["spec-interview"].system).not.toContain("matrix")
    expect(agents["spec-answerer"].system).toContain("output-only reviewer")
    expect(allows(agents["spec-validate"], "spec_behavior")).toBe(true)
    expect(commands["spec-review"]?.template).toContain("spec_behavior")
    expect(agents["spec-source-answerer"].system).toContain("source-only verifier")
    expect(agents["spec-source-answerer"]?.mode).toBe("subagent")
    expect(allows(agents["spec-source-answerer"], "spec_interview_source_claims")).toBe(true)
    expect(
      allows(agents["spec-source-answerer"], "spec_interview_record_source_verification"),
    ).toBe(true)
    expect(allows(agents["spec-source-answerer"], "spec_interview_packet")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "spec_interview_source")).toBe(true)
    expect(agents["spec-validate"].system).toContain("zero source-dependent fair answers")
    expect(agents["spec-validate"].system).toContain("never approval")
    expect(allows(agents["spec-answerer"], "spec_interview_packet")).toBe(true)
    expect(allows(agents["spec-answerer"], "spec_interview_packet_section")).toBe(true)
    expect(allows(agents["spec-answerer"], "spec_interview_record_responses")).toBe(true)
    expect(allows(agents["spec-answerer"], "spec_interview_source")).toBe(false)
    expect(allows(agents["spec-answerer"], "read")).toBe(false)
    expect(agents["spec-answerer"].system).toContain("information_gaps")
    expect(agents["spec-answerer"].system).toContain("explicit_unknowns")
    expect(agents["spec-interview"].system).toContain("src/interview/quality.ts")
    expect(agents["spec-interview"].system).toContain("understanding-architecture")
    expect(agents["spec-interview"].system).toContain("understanding-branches-flows")
    expect(agents["spec-interview"].system).toContain("understanding-types-config")
    expect(agents["spec-interview"].system).toContain("understanding-data")
    expect(agents["spec-interview"].system).toContain("review-duplicated-behavior")
    expect(agents["spec-interview"].system).toContain("duplicate_behavior")
    expect(agents["spec-interview"].system).toContain("scattered_behavior")
    expect(agents["spec-interview"].system).toContain("boundary_violation")
    expect(agents["spec-interview"].system).toContain("boundary_bypass")
    expect(agents["spec-interview"].system).toContain("logic_inefficiency")
    expect(agents["spec-interview"].system).toContain("consistency_drift")
    expect(agents["spec-interview"].system).toContain("lineage-source-processing-sink")
    expect(agents["spec-interview"].system).toContain("unresolved or truncated")
    expect(agents["spec-interview"].system).toContain("runtime-capture-interpretation")
    expect(agents["spec-interview"].system).toContain("information-display-key-information")
    expect(agents["spec-interview"].system).toContain("honesty-calibration-unknowns")
    expect(agents["spec-interview"].system).toContain("refinement-usefulness-improvements")
    expect(agents["spec-interview"].system).toContain("Missing rubric coverage")
    expect(agents["spec-interview"].system).toContain("not_answerable_from_output")
    expect(agents["spec-interview"].system).toContain("never hidden")
    expect(agents["spec-answerer"].system).toContain("understanding-architecture")
    expect(agents["spec-answerer"].system).toContain("understanding-errors")
    expect(agents["spec-answerer"].system).toContain("review-duplicated-behavior")
    expect(agents["spec-answerer"].system).toContain("logic_inefficiency")
    expect(agents["spec-answerer"].system).toContain("lineage-source-processing-sink")
    expect(agents["spec-answerer"].system).toContain("runtime-capture-interpretation")
    expect(agents["spec-answerer"].system).toContain("declared scenario")
    expect(agents["spec-answerer"].system).toContain("information-display-key-information")
    expect(agents["spec-answerer"].system).toContain("honesty-calibration-unknowns")
    expect(agents["spec-answerer"].system).toContain("refinement-usefulness-improvements")
    expect(agents["spec-validate"].system).toContain("not_answerable_from_output")
    expect(allows(agents["spec-validate"], "spec_validate_start")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_validate_source")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_validate_packet_section")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_validate_source_verification")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_validate_report_section")).toBe(true)
    expect(allows(agents["spec-validate"], "edit")).toBe(false)
    expect(effectOf(agents["spec-interview"], "spec_interview_record_tasks")).toBe("allow")
    expect(effectOf(agents["spec-answerer"], "spec_interview_packet")).toBe("allow")
    expect(effectOf(agents["spec-answerer"], "spec_interview_packet_section")).toBe("allow")
    expect(effectOf(agents["spec-answerer"], "read")).toBe("deny")
    expect(effectOf(agents["spec-validate"], "spec_validate_source")).toBe("allow")
    expect(effectOf(agents["spec-validate"], "spec_validate_report_section")).toBe("allow")
    expect(effectOf(agents["spec-validate"], "spec_validate_packet_section")).toBe("allow")
    expect(effectOf(agents["spec-validate"], "spec_validate_source_verification")).toBe("allow")
    expect(effectOf(agents["spec-validate"], "edit")).toBe("deny")
  })

  test("enforces reviewer, verifier, and orchestrator permission boundaries", () => {
    const agents = pluginAgents()

    expect(allows(agents["spec-answerer"], "spec_interview_packet")).toBe(true)
    expect(allows(agents["spec-answerer"], "spec_interview_packet_section")).toBe(true)
    expect(allows(agents["spec-answerer"], "spec_interview_record_responses")).toBe(true)
    expect(allows(agents["spec-answerer"], "spec_interview_source")).toBe(false)
    expect(allows(agents["spec-answerer"], "spec_interview_source_list")).toBe(false)
    expect(allows(agents["spec-answerer"], "spec_interview_source_search")).toBe(false)
    expect(allows(agents["spec-answerer"], "spec_interview_record_source_verification")).toBe(false)
    expect(allows(agents["spec-answerer"], "read")).toBe(false)
    expect(allows(agents["spec-answerer"], "edit")).toBe(false)
    expect(allows(agents["spec-answerer"], "subagent")).toBe(false)
    expect(effectOf(agents["spec-answerer"], "edit")).toBe("deny")
    expect(effectOf(agents["spec-answerer"], "subagent")).toBe("deny")

    expect(allows(agents["spec-source-answerer"], "spec_interview_source_claims")).toBe(true)
    expect(allows(agents["spec-source-answerer"], "spec_interview_source_list")).toBe(true)
    expect(allows(agents["spec-source-answerer"], "spec_interview_source")).toBe(true)
    expect(allows(agents["spec-source-answerer"], "spec_interview_source_search")).toBe(true)
    expect(
      allows(agents["spec-source-answerer"], "spec_interview_record_source_verification"),
    ).toBe(true)
    expect(allows(agents["spec-source-answerer"], "spec_interview_packet")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "spec_interview_packet_section")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "spec_interview_record_responses")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "spec_interview_record_tasks")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "read")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "edit")).toBe(false)
    expect(allows(agents["spec-source-answerer"], "subagent")).toBe(false)

    expect(allows(agents["spec-interview"], "spec_interview_packet")).toBe(false)
    expect(allows(agents["spec-interview"], "spec_interview_packet_section")).toBe(false)
    expect(allows(agents["spec-interview"], "spec_interview_record_responses")).toBe(false)
    expect(allows(agents["spec-interview"], "spec_interview_record_source_verification")).toBe(
      false,
    )
    expect(allows(agents["spec-interview"], "subagent")).toBe(true)
    expect(allows(agents["spec-interview"], "edit")).toBe(false)

    expect(allows(agents["spec-validate"], "spec_validate_record")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_interview_record_responses")).toBe(false)
    expect(allows(agents["spec-validate"], "edit")).toBe(false)
  })

  test("reviewer, verifier, orchestrator, and validator prompts carry no-approval framing", () => {
    const agents = pluginAgents()
    const commands = pluginCommands()
    const rubricTopics = [
      "understanding-architecture",
      "understanding-behavior",
      "understanding-state",
      "understanding-branches-flows",
      "understanding-errors",
      "understanding-types-config",
      "understanding-data",
      "review-duplicated-behavior",
      "review-scattered-behavior",
      "review-bad-boundaries",
      "review-inefficient-logic",
      "review-inconsistent-handling",
      "lineage-source-processing-sink",
      "runtime-capture-interpretation",
      "information-display-key-information",
      "honesty-calibration-unknowns",
      "refinement-usefulness-improvements",
    ]

    const answererSystem = agents["spec-answerer"]?.system ?? ""
    expect(answererSystem).toContain("output-only reviewer")
    expect(answererSystem).toContain("Source, read, edit, and task tools are denied")
    expect(answererSystem).toContain("every section marked required")
    expect(answererSystem).toContain("evidence_sections")
    expect(answererSystem).toContain("information_gaps")
    expect(answererSystem).toContain("explicit_unknowns")
    expect(answererSystem).toContain(
      "a review judgment is evidence for verification, never a verdict",
    )
    for (const topic of rubricTopics) {
      expect(answererSystem).toContain(topic)
    }

    const verifierSystem = agents["spec-source-answerer"]?.system ?? ""
    expect(verifierSystem).toContain("source-only verifier")
    expect(verifierSystem).toContain("never see generated output")
    expect(verifierSystem).toContain(
      "Packet, generated-output, read, edit, and task tools are denied",
    )
    expect(verifierSystem).toContain("For every reviewer claim, record exactly one row")
    expect(verifierSystem).toContain("supported, unsupported, contradicted, or unknown")
    expect(verifierSystem).toContain("excerpt copied from the cited source")
    expect(verifierSystem).toContain("path and line range")
    expect(verifierSystem).toContain("only when snapshot source itself cannot determine")

    const interviewSystem = agents["spec-interview"]?.system ?? ""
    expect(interviewSystem).toContain("delegate packet responses to spec-answerer")
    expect(interviewSystem).toContain("delegate source verification to spec-source-answerer")
    expect(interviewSystem).toContain("never call spec_interview_packet")
    expect(interviewSystem).toContain("covers every reviewer claim")
    expect(interviewSystem).toContain("never approval, certification, or a verdict")

    const validateSystem = agents["spec-validate"]?.system ?? ""
    expect(validateSystem).toContain("Independently recheck the quality metrics")
    expect(validateSystem).toContain("packet read receipts")
    expect(validateSystem).toContain("byte-identical reproduction")
    expect(validateSystem).toContain(
      "only the computed scoped satisfied/not-satisfied gate outcome",
    )
    expect(validateSystem).toContain("never approval, certification, or a verdict")

    const interviewTemplate = commands["spec-interview"]?.template ?? ""
    expect(interviewTemplate).toContain("output-only spec-answerer")
    expect(interviewTemplate).toContain("source-only spec-source-answerer")
    expect(interviewTemplate).toContain("never read the packet yourself")
    expect(interviewTemplate).toContain("covers every reviewer claim before assessment")
    expect(interviewTemplate).toContain(
      "quality evidence only; not approval or a verdict on the codebase",
    )

    const validateTemplate = commands["spec-validate"]?.template ?? ""
    expect(validateTemplate).toContain("independently recheck")
    expect(validateTemplate).toContain("packet read receipts")
    expect(validateTemplate).toContain("byte-identical report reproduction")
    expect(validateTemplate).toContain(
      "only the computed scoped satisfied/not-satisfied gate outcome",
    )
    expect(validateTemplate).toContain(
      "quality evidence only; not approval or a verdict on the codebase",
    )

    for (const harnessSystem of [interviewSystem, answererSystem, verifierSystem, validateSystem]) {
      expect(harnessSystem).not.toContain("matrix")
      expect(harnessSystem).not.toContain("equivalence")
      expect(harnessSystem).not.toContain("record_questions")
      expect(harnessSystem).not.toContain("approved")
    }
  })

  test("tool descriptions frame verification and gate outcomes as scoped quality evidence", () => {
    const tools = interviewTools({
      interview: () => ({}) as InterviewService,
      gate: () => ({}) as InterviewGateService,
    })
    const descriptions = Object.values(tools).map((tool) => tool.description)

    for (const description of descriptions) {
      expect(description).not.toContain("validated")
      expect(description).not.toContain("approved")
      expect(description).not.toContain("matrix")
      expect(description).not.toContain("equivalence")
    }
    expect(tools["spec_interview_record_source_verification"]?.description).toContain(
      "one source-only verification row per reviewer claim",
    )
    expect(tools["spec_interview_record_source_verification"]?.description).toContain(
      "scoped verification evidence",
    )
    expect(tools["spec_interview_record_assessment"]?.description).toContain("remaining-refinement")
    expect(tools["spec_validate_record"]?.description).toContain(
      "only the computed scoped satisfied/not-satisfied",
    )
    expect(tools["spec_validate_record"]?.description).toContain(
      "quality evidence only, not approval or a verdict on the codebase",
    )
    expect(tools["spec_validate_source_verification"]?.description).toContain(
      "scoped verification evidence",
    )
  })

  test("does not register legacy equivalence or question tools", () => {
    const tools = interviewTools({
      interview: () => ({}) as InterviewService,
      gate: () => ({}) as InterviewGateService,
    })
    expect(tools["spec_equivalence"]).toBeUndefined()
    expect(tools["spec_interview_equivalence"]).toBeUndefined()
    expect(tools["spec_interview_source_matrix"]).toBeUndefined()
    expect(tools["spec_interview_record_questions"]).toBeUndefined()
    expect(tools["spec_interview_record_answers"]).toBeUndefined()
    expect(tools["spec_validate_equivalence"]).toBeUndefined()
    expect(tools["spec_interview_record_tasks"]).not.toBeUndefined()
    expect(tools["spec_interview_record_responses"]).not.toBeUndefined()
    expect(tools["spec_interview_record_source_verification"]).not.toBeUndefined()
  })

  test("starts an evaluation and returns its status", async () => {
    const fake = {
      async start() {
        return [
          {
            report_id: "INTERVIEW-tool",
            phase: "tasks",
            output_hash: "hash",
            subject_name: "repo",
            scope: "",
            tasks: 0,
            responses: 0,
            assessments: 0,
            suggestions: 0,
            packet_view_hash: null,
            source_verification_rows: 0,
            source_verification_required: 0,
            unsupported_claims: 0,
            sections: 0,
            sections_read: 0,
            report_path: null,
          },
          null,
        ]
      },
    } as unknown as InterviewService
    const gate = {} as InterviewGateService
    const tools = interviewTools({ interview: () => fake, gate: () => gate })
    const result = await tools["spec_interview_start"]?.execute({}, context)
    expect(result).not.toBeUndefined()
    if (result === undefined || typeof result === "string") throw new Error("start missing")
    expect(contentOf(result)).toContain("INTERVIEW-tool")
  })

  test("serves a packet table of contents and frozen sections without attachments", async () => {
    const fake = {
      async packetIndex() {
        return [
          {
            manifest: {
              version: 1,
              hash: "view-hash",
              total_bytes: 42,
              sections: [
                { id: "census", title: "Element Census", bytes: 10, hash: "h1", required: true },
                { id: "notes", title: "Notes", bytes: 5, hash: "h2", required: false },
              ],
            },
            tasks: [{ id: "T1", prompt: "Explain the arithmetic behavior." }],
          },
          null,
        ]
      },
      async packetSection(_reportId: string, ids: string[]) {
        return [ids.map((id) => ({ id, title: "Census", text: "- nodes: 1", bytes: 10 })), null]
      },
    } as unknown as InterviewService
    const tools = interviewTools({
      interview: () => fake,
      gate: () => ({}) as InterviewGateService,
    })
    const index = await tools["spec_interview_packet"]?.execute(
      { report_id: "INTERVIEW-tool" },
      context,
    )
    expect(index).not.toBeUndefined()
    if (index === undefined || typeof index === "string") throw new Error("packet missing")
    expect(contentOf(index)).toContain("Packet view: view-hash")
    expect(contentOf(index)).toContain("T1: Explain the arithmetic behavior.")
    expect(fileContents(index)).toEqual([])

    const sections = await tools["spec_interview_packet_section"]?.execute(
      { report_id: "INTERVIEW-tool", section_ids: ["census"] },
      context,
    )
    expect(sections).not.toBeUndefined()
    if (sections === undefined || typeof sections === "string") {
      throw new Error("sections missing")
    }
    expect(contentOf(sections)).toContain("- nodes: 1")
    expect(fileContents(sections)).toEqual([])
  })

  test("records a quality gate outcome", async () => {
    const fake = {
      async record() {
        return [
          {
            report_id: "INTERVIEW-tool",
            status: "satisfied",
            summary: "Gate rules hold.",
            path: "/tmp/validation.md",
            actionable_suggestions: [],
            gate: {
              version: 2,
              outcome: "satisfied",
              summary: "Gate rules hold.",
              failures: [],
              reasons: [],
              suggestion_reviews: [],
            },
          },
          null,
        ]
      },
    } as unknown as InterviewGateService
    const interview = {} as InterviewService
    const tools = interviewTools({ interview: () => interview, gate: () => fake })
    const result = await tools["spec_validate_record"]?.execute(
      { report_id: "INTERVIEW-tool", validation: {} },
      context,
    )
    expect(result).not.toBeUndefined()
    if (result === undefined || typeof result === "string") throw new Error("record missing")
    expect(contentOf(result)).toContain("satisfied")
  })

  test("pages gate report sections and context", async () => {
    const fake = {
      async context() {
        return [
          {
            report: {
              report_id: "INTERVIEW-tool",
              status: "evaluated",
              scope: "arithmetic module",
              tasks: [{ id: "T1", prompt: "Explain the behavior." }],
              metrics: {
                fair_tasks: 1,
                completed_fair_tasks: 1,
                source_dependent_fair_answers: 0,
                unsupported_claims: 0,
                missing_information_gaps: 0,
                hidden_information_gaps: 0,
              },
              source_verification: { rows: 1, unsupported_claims: 0 },
              responses: [
                { task_id: "T1", summary: "A sum." },
                { task_id: "T2", summary: "Another part." },
              ],
              assessments: [],
              suggestions: [],
            },
            manifest: {
              version: 1,
              hash: "view-hash",
              total_bytes: 1,
              sections: [{ id: "census", title: "Census", bytes: 1, hash: "h", required: true }],
            },
          },
          null,
        ]
      },
    } as unknown as InterviewGateService
    const tools = interviewTools({
      interview: () => ({}) as InterviewService,
      gate: () => fake,
    })
    const contextResult = await tools["spec_validate_context"]?.execute(
      { report_id: "INTERVIEW-tool" },
      context,
    )
    expect(contextResult).not.toBeUndefined()
    if (contextResult === undefined || typeof contextResult === "string") {
      throw new Error("context missing")
    }
    expect(contentOf(contextResult)).toContain("## Reviewer tasks")
    expect(contentOf(contextResult)).toContain("T1")
    expect(contentOf(contextResult)).toContain("Fair tasks completed: 1/1")
    const page = await tools["spec_validate_report_section"]?.execute(
      { report_id: "INTERVIEW-tool", part: "responses", offset: 0, limit: 1 },
      context,
    )
    expect(page).not.toBeUndefined()
    if (page === undefined || typeof page === "string") throw new Error("page missing")
    expect(contentOf(page)).toContain('"next_offset": 1')
    expect(contentOf(page)).toContain("A sum.")
    expect(contentOf(page)).not.toContain("Another part.")
  })
})
