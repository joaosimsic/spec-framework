import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { InterviewReportWriter } from "../src/interview/report-writer"
import type { InterviewReport, QualityGate } from "../src/interview/types"

function fixtureReport(): InterviewReport {
  return {
    version: 2,
    report_id: "INTERVIEW-writer",
    created_at: "2026-12-18T00:00:00.000Z",
    subject_name: "arithmetic repository",
    scope: "arithmetic module",
    output_hash: "output-hash",
    packet: {
      spec_hash: "spec-hash",
      subject_name: "arithmetic repository",
      subject_commit: "subject-commit",
      tool_commit: "tool-commit",
    },
    packet_view: {
      hash: "packet-view-hash",
      manifest_path: "packet/presented/manifest.json",
      total_bytes: 42,
      sections_read: ["architecture"],
    },
    source_verification: {
      path: "source-verification.json",
      hash: "source-verification-hash",
      rows: 1,
      unsupported_claims: 0,
    },
    status: "satisfied",
    tasks: [
      {
        id: "T-architecture",
        topic: "understanding-architecture",
        category: "understanding",
        prompt: "Describe the architecture shown for the declared scope.",
        evidence: [{ path: "src/arithmetic.ts", start_line: 1, end_line: 4 }],
        key_information: [
          { fact: "arithmetic component", surface_location: "packet:architecture" },
        ],
      },
    ],
    responses: [
      {
        task_id: "T-architecture",
        summary: "The arithmetic component owns addition.",
        requires_source: false,
        evidence_sections: ["architecture"],
        claims: [
          {
            id: "claim-addition",
            text: "Addition is owned by the arithmetic component.",
            section_id: "architecture",
          },
        ],
        information_gaps: [
          {
            kind: "hidden",
            description: "retry ownership is buried in raw JSON",
            surface_location: "packet:relations",
          },
        ],
        explicit_unknowns: ["retry ownership is not determined for the declared scope"],
      },
    ],
    assessments: [
      {
        task_id: "T-architecture",
        outcome: "completed",
        fair: true,
        why: "The cited packet sections determine the component.",
        evidence: [{ path: "src/arithmetic.ts", start_line: 1, end_line: 4 }],
        evidence_sections: ["architecture"],
      },
    ],
    suggestions: [
      {
        id: "suggestion-retry-surface",
        task_id: "T-architecture",
        title: "Surface retry ownership in the relations view",
        change: "Display the retry owner on the packet relations surface.",
        expected_output: "A reviewer can locate retry ownership without raw JSON.",
        target: "presentation",
        effort: "small",
        risk: "low",
        evidence: [{ path: "src/arithmetic.ts", start_line: 1, end_line: 4 }],
      },
    ],
    metrics: {
      fair_tasks: 1,
      completed_fair_tasks: 1,
      reviewer_task_completion: 100,
      by_category: {
        understanding: {
          tasks: 1,
          fair_tasks: 1,
          completed_fair_tasks: 1,
          completion_percent: 100,
        },
        "review-judgment": {
          tasks: 0,
          fair_tasks: 0,
          completed_fair_tasks: 0,
          completion_percent: 0,
        },
        lineage: {
          tasks: 0,
          fair_tasks: 0,
          completed_fair_tasks: 0,
          completion_percent: 0,
        },
        "runtime-capture": {
          tasks: 0,
          fair_tasks: 0,
          completed_fair_tasks: 0,
          completion_percent: 0,
        },
        "information-display": {
          tasks: 0,
          fair_tasks: 0,
          completed_fair_tasks: 0,
          completion_percent: 0,
        },
        "honesty-calibration": {
          tasks: 0,
          fair_tasks: 0,
          completed_fair_tasks: 0,
          completion_percent: 0,
        },
        "refinement-usefulness": {
          tasks: 0,
          fair_tasks: 0,
          completed_fair_tasks: 0,
          completion_percent: 0,
        },
      },
      lineage_clarity: 100,
      runtime_capture_clarity: 0,
      source_dependent_fair_answers: 0,
      unsupported_claims: 0,
      unverified_claims: 0,
      missing_information_gaps: 0,
      hidden_information_gaps: 1,
      information_gaps_total: 1,
      explicit_unknowns: 1,
      source_unknown_verdicts: 0,
      unknown_calibration: 0,
      refinement_actionability: 100,
      report_reproducible: true,
    },
  }
}

function fixtureGate(): QualityGate {
  return {
    version: 2,
    outcome: "satisfied",
    packet_view_hash: "packet-view-hash",
    source_verification_hash: "source-verification-hash",
    summary: "The scoped gate rules hold for the declared scope.",
    reasons: ["zero unsupported claims"],
    failures: [],
    suggestion_reviews: [
      {
        suggestion_id: "suggestion-retry-surface",
        actionable: true,
        note: "Concrete and evidenced.",
      },
    ],
  }
}

const disclaimer = "Quality evidence only; not approval or a verdict on the codebase."

describe("interview report writer", () => {
  test("renders deterministic quality evidence with hashes, gaps, unknowns, and refinements", () => {
    const report = fixtureReport()
    const markdown = InterviewReportWriter.markdown(report)

    expect(InterviewReportWriter.markdown(report)).toBe(markdown)
    expect(markdown).toContain(disclaimer)
    expect(markdown).toContain("Output hash: output-hash")
    expect(markdown).toContain("Packet view: packet-view-hash")
    expect(markdown).toContain("Source verification hash: source-verification-hash")
    expect(markdown).toContain("Reviewer task completion: 1/1")
    expect(markdown).toContain("Lineage clarity: 100.00%")
    expect(markdown).toContain("Hidden information gaps: 1")
    expect(markdown).toContain("retry ownership is buried in raw JSON — surface: packet:relations")
    expect(markdown).toContain("retry ownership is not determined for the declared scope")
    expect(markdown).toContain("## Remaining refinements")
    expect(markdown).toContain("Surface retry ownership in the relations view")
    expect(markdown).not.toContain("approved")
    expect(markdown).not.toContain("validated")
  })

  test("renders deterministic gate evidence with the same scoped framing", () => {
    const report = fixtureReport()
    const gate = fixtureGate()
    const markdown = InterviewReportWriter.validationMarkdown(report, gate, "satisfied")

    expect(InterviewReportWriter.validationMarkdown(report, gate, "satisfied")).toBe(markdown)
    expect(markdown).toContain(disclaimer)
    expect(markdown).toContain("Outcome: satisfied")
    expect(markdown).toContain("Output hash: output-hash")
    expect(markdown).toContain("Packet view: packet-view-hash")
    expect(markdown).toContain("Source verification hash: source-verification-hash")
    expect(markdown).toContain("Reviewer task completion: 1/1")
    expect(markdown).toContain("retry ownership is buried in raw JSON — surface: packet:relations")
    expect(markdown).toContain("retry ownership is not determined for the declared scope")
    expect(markdown).toContain("## Remaining refinements")
    expect(markdown).toContain("Surface retry ownership in the relations view")
    expect(markdown).not.toContain("approved")
    expect(markdown).not.toContain("validated")
  })

  test("writes byte-identical report and validation files across roots", async () => {
    const firstDirectory = await mkdtemp(join(tmpdir(), "interview-writer-first-"))
    const secondDirectory = await mkdtemp(join(tmpdir(), "interview-writer-second-"))
    const report = fixtureReport()
    const gate = fixtureGate()

    const [firstWritten, firstWriteError] = await InterviewReportWriter.write(
      firstDirectory,
      report,
    )
    expect(firstWriteError).toBeNull()
    const [secondWritten, secondWriteError] = await InterviewReportWriter.write(
      secondDirectory,
      report,
    )
    expect(secondWriteError).toBeNull()
    const [firstValidation, firstValidationError] = await InterviewReportWriter.writeValidation(
      firstDirectory,
      report,
      gate,
      "satisfied",
    )
    expect(firstValidationError).toBeNull()
    const [secondValidation, secondValidationError] = await InterviewReportWriter.writeValidation(
      secondDirectory,
      report,
      gate,
      "satisfied",
    )
    expect(secondValidationError).toBeNull()

    expect(firstWritten?.markdown).toBe(secondWritten?.markdown)
    expect(firstValidation?.markdown).toBe(secondValidation?.markdown)
    for (const fileName of ["report.json", "report.md", "validation.json", "validation.md"]) {
      const firstBytes = await Bun.file(join(firstDirectory, fileName)).bytes()
      const secondBytes = await Bun.file(join(secondDirectory, fileName)).bytes()
      expect(firstBytes.length).toBeGreaterThan(0)
      expect(secondBytes).toEqual(firstBytes)
    }
    const storedReport = await Bun.file(join(firstDirectory, "report.json")).json()
    expect(storedReport.source_verification.hash).toBe("source-verification-hash")
    expect(storedReport.responses[0].explicit_unknowns).toEqual([
      "retry ownership is not determined for the declared scope",
    ])
  })
})
