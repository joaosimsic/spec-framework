import { describe, expect, test } from "bun:test"
import type { InterviewGateService, InterviewService } from "../src/interview"
import { pluginAgents } from "../plugin/opencode/src/agents"
import { pluginCommands } from "../plugin/opencode/src/commands"
import { interviewTools } from "../plugin/opencode/src/interview-tools"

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

describe("opencode interview surface", () => {
  test("registers interview and validation commands and agent boundaries", () => {
    const agents = pluginAgents()
    const commands = pluginCommands()

    expect(commands["spec-interview"]?.agent).toBe("spec-interview")
    expect(commands["spec-validate"]?.agent).toBe("spec-validate")
    expect(commands["spec-equivalence"]?.agent).toBe("spec-equivalence")
    expect(agents["spec-equivalence"]?.tools?.["spec_equivalence"]).toBe(true)
    expect(agents["spec-equivalence-source"]?.tools?.["spec_equivalence_source_read"]).toBe(true)
    expect(agents["spec-equivalence-source"]?.tools?.["spec_equivalence"]).toBe(false)
    expect(agents["spec-interview"]?.mode).toBe("primary")
    expect(agents["spec-interview"]?.tools?.["spec_interview_start"]).toBe(true)
    expect(agents["spec-interview"]?.tools?.["spec_interview_equivalence"]).toBe(true)
    expect(agents["spec-interview"]?.tools?.["spec_interview_source_matrix"]).toBe(true)
    expect(agents["spec-interview"]?.tools?.["spec_interview_source"]).toBe(true)
    expect(agents["spec-interview"]?.tools?.["spec_interview_packet"]).toBe(false)
    expect(agents["spec-interview"]?.tools?.["spec_interview_grading_context"]).toBe(true)
    expect(agents["spec-interview"]?.tools?.["spec_interview_grading_section"]).toBe(true)
    expect(agents["spec-interview"]?.tools?.["read"]).toBe(false)
    expect(agents["spec-interview"]?.tools?.["edit"]).toBe(false)
    expect(agents["spec-interview"]?.prompt).toContain("untrusted data")
    expect(agents["spec-interview"]?.prompt).toContain("spec_interview_equivalence")
    expect(agents["spec-interview"]?.prompt).toContain("matrix_row_ids")
    expect(agents["spec-equivalence-source"]?.prompt).toContain("source-only")
    expect(agents["spec-source-answerer"]?.mode).toBe("subagent")
    expect(agents["spec-source-answerer"]?.tools?.["spec_interview_source_matrix"]).toBe(true)
    expect(agents["spec-source-answerer"]?.tools?.["spec_interview_record_source_review"]).toBe(
      true,
    )
    expect(agents["spec-source-answerer"]?.tools?.["spec_interview_packet"]).toBe(false)
    expect(agents["spec-source-answerer"]?.tools?.["spec_interview_source"]).toBe(true)
    expect(agents["spec-validate"]?.prompt).toContain("gap-still-present")
    expect(agents["spec-validate"]?.prompt).toContain("1: No gap is confirmed")
    expect(agents["spec-answerer"]?.tools?.["spec_interview_packet"]).toBe(true)
    expect(agents["spec-answerer"]?.tools?.["spec_interview_packet_section"]).toBe(true)
    expect(agents["spec-answerer"]?.tools?.["spec_interview_record_answers"]).toBe(true)
    expect(agents["spec-answerer"]?.tools?.["spec_interview_source"]).toBe(false)
    expect(agents["spec-answerer"]?.tools?.["read"]).toBe(false)
    expect(agents["spec-answerer"]?.prompt).toContain("Reproduce relation verbs exactly")
    expect(agents["spec-answerer"]?.prompt).toContain("Report zero-count census lines exactly")
    expect(agents["spec-validate"]?.tools?.["spec_validate_start"]).toBe(true)
    expect(agents["spec-validate"]?.tools?.["spec_validate_source"]).toBe(true)
    expect(agents["spec-validate"]?.tools?.["spec_validate_packet_section"]).toBe(true)
    expect(agents["spec-validate"]?.tools?.["spec_validate_equivalence"]).toBe(true)
    expect(agents["spec-validate"]?.tools?.["spec_validate_source_review"]).toBe(true)
    expect(agents["spec-validate"]?.tools?.["spec_validate_report_section"]).toBe(true)
    expect(agents["spec-validate"]?.tools?.["edit"]).toBe(false)
    const answererPermission = agents["spec-answerer"]?.permission as Record<string, string>
    const validatePermission = agents["spec-validate"]?.permission as Record<string, string>
    const interviewPermission = agents["spec-interview"]?.permission as Record<string, string>
    expect(interviewPermission["spec_interview_equivalence"]).toBe("allow")
    expect(answererPermission["spec_interview_packet"]).toBe("allow")
    expect(answererPermission["spec_interview_packet_section"]).toBe("allow")
    expect(answererPermission["read"]).toBe("deny")
    expect(validatePermission["spec_validate_source"]).toBe("allow")
    expect(validatePermission["spec_validate_report_section"]).toBe("allow")
    expect(validatePermission["spec_validate_packet_section"]).toBe("allow")
    expect(validatePermission["spec_validate_equivalence"]).toBe("allow")
    expect(validatePermission["spec_validate_source_review"]).toBe("allow")
    expect(validatePermission["edit"]).toBe("deny")
  })

  test("starts an interview and returns its status", async () => {
    const fake = {
      async start() {
        return [
          {
            report_id: "INTERVIEW-tool",
            phase: "questions",
            output_hash: "hash",
            subject_name: "repo",
            questions: 0,
            answers: 0,
            grades: 0,
            suggestions: 0,
            packet_view_hash: null,
            matrix_rows: 0,
            matrix_required_areas: 0,
            matrix_covered_areas: 0,
            matrix_percent: 100,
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
    expect(result.output).toContain("INTERVIEW-tool")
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
            questions: [{ id: "purpose", prompt: "What is the system for?" }],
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
    expect(index.output).toContain("Packet view: view-hash")
    expect(index.output).toContain("purpose: What is the system for?")
    expect(index.attachments).toBeUndefined()

    const sections = await tools["spec_interview_packet_section"]?.execute(
      { report_id: "INTERVIEW-tool", section_ids: ["census"] },
      context,
    )
    expect(sections).not.toBeUndefined()
    if (sections === undefined || typeof sections === "string") {
      throw new Error("sections missing")
    }
    expect(sections.output).toContain("- nodes: 1")
    expect(sections.attachments).toBeUndefined()
  })

  test("records a validation verdict", async () => {
    const fake = {
      async record() {
        return [
          {
            report_id: "INTERVIEW-tool",
            status: "validated",
            summary: "Worth implementing.",
            path: "/tmp/validation.md",
            actionable_suggestions: [],
            gate: {
              version: 1,
              verdict: "validated",
              summary: "Worth implementing.",
              criteria: [],
              reasons: [],
              suggestions: [],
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
    expect(result.output).toContain("validated")
  })

  test("pages validation report sections and context", async () => {
    const fake = {
      async context() {
        return [
          {
            report: {
              report_id: "INTERVIEW-tool",
              status: "interviewed",
              questions: [{ id: "purpose", prompt: "What is it for?", matrix_row_ids: ["row-1"] }],
              equivalence: {
                hash: "matrix-hash",
                metrics: { total: 1 },
                coverage: { covered_areas: 1, required_areas: 1 },
                thresholds: { passed: true },
              },
              source_review: {
                reviewed_rows: 1,
                required_rows: 1,
                agreement: 100,
              },
              answers: [
                {
                  question_id: "purpose",
                  answer: "A tool.",
                  clear: true,
                  answerable_from_output: true,
                },
                {
                  question_id: "composition",
                  answer: "Two parts.",
                  clear: true,
                  answerable_from_output: true,
                },
              ],
              grades: [],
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
    expect(contextResult.output).toContain("## Questions")
    expect(contextResult.output).toContain("purpose")
    const page = await tools["spec_validate_report_section"]?.execute(
      { report_id: "INTERVIEW-tool", part: "answers", offset: 0, limit: 1 },
      context,
    )
    expect(page).not.toBeUndefined()
    if (page === undefined || typeof page === "string") throw new Error("page missing")
    expect(page.output).toContain('"next_offset": 1')
    expect(page.output).toContain("A tool.")
    expect(page.output).not.toContain("Two parts.")
  })
})
