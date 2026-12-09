import { describe, expect, test } from "bun:test"
import type { EquivalenceReport } from "../src/equivalence"
import { InterviewConsistency, SourceAgreement } from "../src/interview"
import type { GeneratedSpec } from "../src/spec"
import type { InterviewAnswer, InterviewSourceReview } from "../src/interview"

function matrix(status: "represented" | "missing" | "wrong" | "unknown"): EquivalenceReport {
  return {
    rows: [{ id: "ROW-1", status, level: "B2", category: "callable", expected: "", actual: "" }],
  } as unknown as EquivalenceReport
}

function review(verdict: InterviewSourceReview["rows"][number]["verdict"]): InterviewSourceReview {
  return {
    version: 1,
    matrix_hash: "hash",
    sample_policy: "bounded-discrepancies-and-area-sample",
    rows: [
      {
        row_id: "ROW-1",
        verdict,
        expected_excerpt: "expected",
        observed_excerpt: "source",
        comparison:
          verdict === "represented"
            ? "match"
            : verdict === "wrong"
              ? "mismatch"
              : verdict === "missing"
                ? "absent"
                : verdict === "not_applicable"
                  ? "not_applicable"
                  : "unknown",
        answer: "source",
        evidence: [],
      },
    ],
  }
}

function spec(): GeneratedSpec {
  return {
    architecture: {
      system: { label: "Fixture", confidence: "observed" },
      subsystems: [],
      components: [{}, {}],
      interfaces: [{}],
      data_stores: [],
      external_systems: [],
      relationships: [{ type: "calls" }, { type: "imports" }],
      coverage: {
        mapped: [],
        partial: [],
        unmapped: [],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
    },
    flows: [{ steps: [{}], sources: [], sinks: [] }],
    contracts: [],
    behaviors: [{}, {}, {}],
    findings: [{ status: "open", severity: "warning" }],
    unknowns: [{}, {}],
    implementation: { files: [{}], symbols: [{}, {}] },
    mappings: [],
  } as unknown as GeneratedSpec
}

function answer(
  questionId: string,
  claims: Array<{ key: string; value: string }>,
): InterviewAnswer {
  return {
    question_id: questionId,
    answer: "Answer.",
    clear: true,
    answerable_from_output: true,
    evidence_sections: ["census"],
    claims: claims.map((claim) => ({ ...claim, section_id: "census" })),
  }
}

describe("source agreement", () => {
  test("counts matches, mismatches, and unknown verdicts", () => {
    const agreement = SourceAgreement.compute(matrix("represented"), review("unknown"))
    expect(agreement.agreement).toBe(0)
    expect(agreement.reviewed_rows).toBe(1)
    expect(agreement.matched_rows).toBe(0)
    expect(agreement.mismatched_rows).toBe(1)
    expect(agreement.unknown_rows).toBe(1)
    expect(agreement.mismatches[0]?.expected).toBe("represented")
  })

  test("distinguishes hard contradictions from unknown verdicts", () => {
    const contradiction = SourceAgreement.compute(matrix("represented"), review("missing"))
    const unknown = SourceAgreement.compute(matrix("represented"), review("unknown"))
    expect(contradiction.mismatches.every(SourceAgreement.hardContradiction)).toBe(true)
    expect(unknown.mismatches.every(SourceAgreement.hardContradiction)).toBe(false)
  })
})

describe("interview consistency", () => {
  test("accepts required claims that match the generated spec", () => {
    const [verified, error] = InterviewConsistency.verify(
      [
        answer("purpose", [
          { key: "system.label", value: "Fixture" },
          { key: "system.confidence", value: "observed" },
          { key: "elements.total", value: "4" },
        ]),
        answer("composition", [
          { key: "subsystems.count", value: "0" },
          { key: "components.count", value: "2" },
          { key: "interfaces.count", value: "1" },
        ]),
      ],
      spec(),
    )
    expect(error).toBeNull()
    expect(verified).toBe(true)
  })

  test("rejects a wrong claim and a missing required claim", () => {
    const [, wrongError] = InterviewConsistency.verify(
      [
        answer("purpose", [
          { key: "system.label", value: "Fixture" },
          { key: "system.confidence", value: "observed" },
          { key: "elements.total", value: "99" },
        ]),
      ],
      spec(),
    )
    expect(wrongError).toContain("expected 4")
    const [, missingError] = InterviewConsistency.verify([answer("purpose", [])], spec())
    expect(missingError).toContain("missing required claim system.label")
  })

  test("rejects conflicting values for the same claim key", () => {
    const [, error] = InterviewConsistency.verify(
      [
        answer("purpose", [
          { key: "system.label", value: "Fixture" },
          { key: "elements.total", value: "4" },
        ]),
        answer("Q1", [{ key: "elements.total", value: "5" }]),
      ],
      spec(),
    )
    expect(error).toContain("conflicts with purpose")
  })
})
