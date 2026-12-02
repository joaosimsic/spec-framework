import { describe, expect, test } from "bun:test"
import { RefinementPolicy } from "../src/refinement/policy"
import type { Scorecard } from "../src/refinement/types"

function scorecard(overrides: Partial<Scorecard> = {}): Scorecard {
  return {
    revision: 0,
    verdict: "needs_refinement",
    actionable: 2,
    blockers: 0,
    majors: 3,
    minors: 2,
    criteria: {
      "component-model": 2,
      "behavior-and-flow-accuracy": 2,
      "data-and-external-boundaries": 4,
      "package-and-interface-accuracy": 3,
      "coverage-completeness": 2,
      "usefulness-for-human-engineer": 3,
      "evidence-traceability": 1,
      "confidence-calibration": 2,
    },
    ...overrides,
  }
}

describe("refinement promotion policy", () => {
  test("rejects a candidate with more actionable defects even when a criterion improves", () => {
    const accepted = scorecard()
    const candidate = scorecard({
      actionable: 3,
      majors: 4,
      minors: 1,
      criteria: { ...accepted.criteria, "evidence-traceability": 3 },
    })

    expect(RefinementPolicy.regressed(accepted, candidate)).toBe(true)
    expect(RefinementPolicy.improved(accepted, candidate)).toBe(false)
  })

  test("accepts fewer actionable defects even when new limitations raise severity", () => {
    const accepted = scorecard()
    const candidate = scorecard({
      actionable: 1,
      majors: 5,
      minors: 4,
    })

    expect(RefinementPolicy.regressed(accepted, candidate)).toBe(false)
    expect(RefinementPolicy.improved(accepted, candidate)).toBe(true)
  })

  test("does not treat an unanchored criterion gain as an improvement", () => {
    const accepted = scorecard()
    const candidate = scorecard({
      criteria: { ...accepted.criteria, "evidence-traceability": 4 },
    })

    expect(RefinementPolicy.regressed(accepted, candidate)).toBe(false)
    expect(RefinementPolicy.improved(accepted, candidate)).toBe(false)
  })

  test("rejects a new blocker and promotes a lower defect severity", () => {
    expect(RefinementPolicy.regressed(scorecard(), scorecard({ blockers: 1 }))).toBe(true)
    expect(RefinementPolicy.improved(scorecard({ blockers: 1, actionable: 2 }), scorecard())).toBe(
      true,
    )
  })
})
