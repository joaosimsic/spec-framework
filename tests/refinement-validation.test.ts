import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { REFINEMENT_CRITERIA } from "../src/refinement/criteria"
import { RefinementValidation } from "../src/refinement/validation"
import type { Judgment } from "../src/refinement/types"

function criteria(score = 4) {
  return REFINEMENT_CRITERIA.map((name) => ({ name, score, note: "" }))
}

function judgment(evidencePath: string, endLine = 2): Judgment {
  return {
    version: 1,
    verdict: "needs_refinement",
    summary: "The boundary is misrepresented.",
    criteria: criteria(2),
    issues: [
      {
        id: "J-001",
        classification: "defect",
        severity: "major",
        criterion: "component-model",
        output_claim: "The component has no data boundary.",
        reality: "The component writes to the filesystem.",
        evidence: [{ path: evidencePath, start_line: 1, end_line: endLine }],
        why_it_matters: "A reviewer misses a real data boundary.",
        confidence: 0.8,
      },
    ],
  }
}

describe("refinement validation", () => {
  test("accepts a judgment with existing source evidence", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-validation-"))
    await Bun.write(join(root, "source.ts"), "const value = 1\nconst other = 2\n")
    const [validated, error] = await new RefinementValidation().validateJudgment(
      judgment("source.ts"),
      root,
    )

    expect(error).toBeNull()
    expect(validated?.issues).toHaveLength(1)
  })

  test("rejects a pass with empty criteria", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-validation-"))
    const [, error] = await new RefinementValidation().validateJudgment(
      {
        version: 1,
        verdict: "pass",
        summary: "Looks fine.",
        criteria: [],
        issues: [],
      },
      root,
    )

    expect(error).not.toBeNull()
  })

  test("accepts a pass with criteria and no issues", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-validation-"))
    const [validated, error] = await new RefinementValidation().validateJudgment(
      {
        version: 1,
        verdict: "pass",
        summary: "Looks fine.",
        criteria: criteria(4),
        issues: [],
      },
      root,
    )

    expect(error).toBeNull()
    expect(validated?.issues).toEqual([])
  })

  test("rejects evidence outside the subject root", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-validation-"))
    const [, error] = await new RefinementValidation().validateJudgment(
      judgment("../outside.ts"),
      root,
    )

    expect(error).not.toBeNull()
  })

  test("rejects evidence beyond the file length", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-validation-"))
    await Bun.write(join(root, "source.ts"), "const value = 1\n")
    const [, error] = await new RefinementValidation().validateJudgment(
      judgment("source.ts", 20),
      root,
    )

    expect(error).not.toBeNull()
  })

  test("rejects duplicate or missing criteria", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-validation-"))
    const duplicate = criteria(3)
    duplicate[1] = duplicate[0]
    const [, duplicateError] = await new RefinementValidation().validateJudgment(
      {
        version: 1,
        verdict: "pass",
        summary: "Looks fine.",
        criteria: duplicate,
        issues: [],
      },
      root,
    )
    expect(duplicateError).toContain("duplicates")
    const [, missingError] = await new RefinementValidation().validateJudgment(
      {
        version: 1,
        verdict: "pass",
        summary: "Looks fine.",
        criteria: criteria(3).slice(1),
        issues: [],
      },
      root,
    )
    expect(missingError).not.toBeNull()
  })

  test("requires every comprehension answer", () => {
    const validation = new RefinementValidation()
    const blind = {
      version: 1,
      system_purpose: "A small service.",
      answers: [
        { question: "purpose", answer: "It reports values.", clear: true },
        { question: "composition", answer: "One service.", clear: true },
        { question: "responsibilities", answer: "It reports.", clear: true },
        { question: "interactions", answer: "None.", clear: true },
        { question: "boundaries", answer: "Filesystem.", clear: true },
      ],
      components: [{ name: "Reporting", responsibility: "Reports.", confidence: "observed" }],
      relations: [],
      boundaries: ["Filesystem"],
      confusions: [],
    }

    expect(validation.validateBlind(blind)[1]).toBeNull()
    expect(validation.validateBlind({ ...blind, answers: blind.answers.slice(1) })[1]).toContain(
      "missing",
    )
    expect(
      validation.validateBlind({
        ...blind,
        answers: [
          blind.answers[0],
          blind.answers[0],
          blind.answers[2],
          blind.answers[3],
          blind.answers[4],
        ],
      })[1],
    ).toContain("duplicate")
  })

  test("rejects malformed plans and revisions", () => {
    const validation = new RefinementValidation()

    expect(validation.validatePlan({ version: 1 })[1]).not.toBeNull()
    expect(validation.validateRevision({ version: 1 })[1]).not.toBeNull()
  })

  test("requires plan reproduction and known judgment issues", () => {
    const validation = new RefinementValidation()
    const current = judgment("source.ts")
    const base = {
      root_cause: {
        module: "src/architecture/builder.ts",
        symbol: "ConceptualArchitectureBuilder.relationships",
        explanation: "Data edges are skipped.",
      },
      change: "Emit data edges from observed access.",
      reproduction: "The data edge is absent before the change.",
      expected_delta: ["relations"],
      tests: ["bun test tests/conceptual-architecture.test.ts"],
      risk: "More inferred relationships.",
    }

    expect(
      validation.validatePlan(
        { version: 1, issues: [{ ...base, judgment_id: "J-999" }], out_of_scope: [] },
        { judgment: current },
      )[1],
    ).toContain("not in the current judgment")
    expect(
      validation.validatePlan(
        { version: 1, issues: [{ ...base, judgment_id: "GATE-1" }], out_of_scope: [] },
        { judgment: current },
      )[1],
    ).toContain("not in the current judgment")
    expect(
      validation.validatePlan(
        { version: 1, issues: [{ ...base, judgment_id: "GATE-1" }], out_of_scope: [] },
        { judgment: current, allowGate: true },
      )[1],
    ).toBeNull()
    expect(
      validation.validatePlan(
        {
          version: 1,
          issues: [
            {
              judgment_id: "J-001",
              root_cause: base.root_cause,
              change: base.change,
              tests: base.tests,
              risk: base.risk,
            },
          ],
          out_of_scope: [],
        },
        { judgment: current },
      )[1],
    ).not.toBeNull()
    expect(
      validation.validatePlan(
        {
          version: 1,
          issues: [
            {
              judgment_id: "J-001",
              root_cause: base.root_cause,
              change: base.change,
              reproduction: base.reproduction,
              expected_delta: [],
              tests: base.tests,
              risk: base.risk,
            },
          ],
          out_of_scope: [],
        },
        { judgment: current },
      )[1],
    ).not.toBeNull()
    expect(
      validation.validatePlan(
        {
          version: 1,
          issues: [
            {
              judgment_id: "J-001",
              root_cause: base.root_cause,
              change: base.change,
              reproduction: base.reproduction,
              expected_delta: ["not-a-section"],
              tests: base.tests,
              risk: base.risk,
            },
          ],
          out_of_scope: [],
        },
        { judgment: current },
      )[1],
    ).not.toBeNull()
  })

  test("accepts a plan and revision", () => {
    const validation = new RefinementValidation()
    const plan = {
      version: 1,
      issues: [
        {
          judgment_id: "J-001",
          root_cause: {
            module: "src/architecture/builder.ts",
            symbol: "ConceptualArchitectureBuilder.relationships",
            explanation: "Data edges are skipped.",
          },
          change: "Emit data edges from observed access.",
          reproduction: "The generated component data edges are absent before the change.",
          expected_delta: ["relations"],
          tests: ["bun test tests/conceptual-architecture.test.ts"],
          risk: "More inferred relationships.",
        },
      ],
      out_of_scope: [],
    }
    const revision = {
      version: 1,
      summary: "Emitted data edges.",
      issues_addressed: ["J-001"],
      tests_run: [{ command: "bun test", exit_code: 0 }],
      remaining_risks: [],
    }

    expect(validation.validatePlan(plan)[1]).toBeNull()
    expect(validation.validateRevision(revision)[1]).toBeNull()
    expect(
      validation.validatePlan(
        {
          ...plan,
          issues: [
            {
              ...plan.issues[0],
              root_cause: {
                ...plan.issues[0]?.root_cause,
                module: "src/refinement/service.ts",
              },
            },
          ],
        },
        { judgment: judgment("source.ts") },
      )[1],
    ).toContain("outside the refinement scope")
  })
})
