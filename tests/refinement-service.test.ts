import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { REFINEMENT_CRITERIA } from "../src/refinement/criteria"
import { GitToolWorkspaceFactory } from "../src/refinement/git-workspace"
import { ChildProcess } from "../src/refinement/process"
import { RefinementService } from "../src/refinement/service"
import type {
  BlindPacket,
  GateReport,
  GateRequest,
  GateRunner,
  PacketBuildRequest,
  PacketBuilder,
  PacketDelta,
  PacketDeltaSection,
  PacketDeltaSectionName,
  SubjectAnalysis,
  WorkbenchAssetManager,
  WorkbenchAssetsView,
} from "../src/refinement/types"

class FakePacketBuilder implements PacketBuilder {
  constructor(private readonly changedSections: PacketDeltaSectionName[] = ["components"]) {}

  async build(request: PacketBuildRequest): Promise<Result<BlindPacket, string>> {
    await mkdir(request.outputDirectory, { recursive: true })
    const manifestPath = join(request.outputDirectory, "packet.json")
    await writeFile(manifestPath, "{}\n")
    const files = [manifestPath]
    if (request.previousDirectory !== undefined) {
      const path = join(request.outputDirectory, "delta.json")
      await writeFile(path, `${JSON.stringify(this.delta(), null, 2)}\n`)
      files.push(path)
    }
    return ok({
      directory: request.outputDirectory,
      manifestPath,
      files,
      subjectName: request.subjectName,
      subjectCommit: request.subjectCommit,
      toolCommit: request.toolCommit,
      specHash: "hash",
    })
  }

  private delta(): PacketDelta {
    const empty = (): PacketDeltaSection => ({ added: [], removed: [], changed: [] })
    const section = (name: PacketDeltaSectionName): PacketDeltaSection =>
      this.changedSections.includes(name)
        ? {
            added: [],
            removed: [],
            changed: name === "coverage" ? ["coverage"] : [`${name}-candidate`],
          }
        : empty()

    return {
      version: 2,
      components: section("components"),
      relations: section("relations"),
      boundaries: section("boundaries"),
      flows: section("flows"),
      findings: section("findings"),
      unknowns: section("unknowns"),
      coverage: section("coverage"),
      changed_sections: [...this.changedSections],
    }
  }
}

class FakeAnalyzer implements SubjectAnalysis {
  async analyze(subjectRoot: string): Promise<Result<unknown, string>> {
    const path = join(subjectRoot, "spec", "generated", "spec.gen.json")
    await mkdir(join(subjectRoot, "spec", "generated"), { recursive: true })
    await writeFile(
      path,
      `${JSON.stringify({ implementation: { files: [{ path: "src/math.ts" }] } })}\n`,
    )
    return ok(true)
  }
}

class FakeGateRunner implements GateRunner {
  constructor(private readonly passed: boolean) {}

  async run(_request: GateRequest): Promise<Result<GateReport, string>> {
    return ok({
      passed: this.passed,
      commands: [],
      deterministic: true,
      changedPaths: [],
      failures: this.passed ? [] : ["tests exited 1"],
    })
  }
}

class SequenceGateRunner implements GateRunner {
  private index = 0

  constructor(private readonly outcomes: boolean[]) {}

  async run(_request: GateRequest): Promise<Result<GateReport, string>> {
    const passed = this.outcomes[this.index] ?? false
    this.index++

    return ok({
      passed,
      commands: [],
      deterministic: passed,
      changedPaths: [],
      failures: passed ? [] : ["tests exited 1"],
    })
  }
}

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

function criteria(score: number): Array<{ name: string; score: number; note: string }> {
  return REFINEMENT_CRITERIA.map((name) => ({ name, score, note: "" }))
}

function judgment(
  verdict: "pass" | "needs_refinement",
  severity: "blocker" | "major" | "minor" = "major",
  score = verdict === "pass" ? 4 : 2,
): unknown {
  return {
    version: 1,
    verdict,
    summary: verdict === "pass" ? "Representation is good." : "Missing relation.",
    criteria: criteria(score),
    issues:
      verdict === "pass"
        ? []
        : [
            {
              id: "J-001",
              classification: "defect",
              severity,
              criterion: "component-model",
              output_claim: "Math has no relation.",
              reality: "The service calls math.",
              evidence: [{ path: "src/math.ts", start_line: 1, end_line: 2 }],
              why_it_matters: "The map misses a dependency.",
              confidence: 0.9,
            },
          ],
  }
}

const outOfScopePlan = {
  version: 1,
  issues: [],
  out_of_scope: [{ judgment_id: "J-001", reason: "Requires work outside the analyzer scope." }],
}

const blind = {
  version: 1,
  system_purpose: "A small TypeScript service.",
  answers: [
    { question: "purpose", answer: "Add numbers.", clear: true },
    { question: "composition", answer: "Math.", clear: true },
    { question: "responsibilities", answer: "Math adds numbers.", clear: true },
    { question: "interactions", answer: "It has no interactions.", clear: true },
    { question: "boundaries", answer: "Filesystem.", clear: true },
  ],
  components: [{ name: "Math", responsibility: "Adds numbers.", confidence: "observed" }],
  relations: [],
  boundaries: ["Filesystem"],
  confusions: [],
}

const plan = {
  version: 1,
  issues: [
    {
      judgment_id: "J-001",
      root_cause: {
        module: "src/architecture/builder.ts",
        symbol: "ConceptualArchitectureBuilder.relationships",
        explanation: "Missing relation.",
      },
      change: "Emit the relation.",
      reproduction: "The generated relation is missing before the change and present afterward.",
      expected_delta: ["components"],
      tests: ["bun test tests/conceptual-architecture.test.ts"],
      risk: "More inferred edges.",
    },
  ],
  out_of_scope: [],
}

const revision = {
  version: 1,
  summary: "Changed the relation builder.",
  issues_addressed: ["J-001"],
  tests_run: [{ command: "bun test tests/conceptual-architecture.test.ts", exit_code: 0 }],
  remaining_risks: [],
}

async function git(args: string[], cwd: string): Promise<void> {
  const [result] = await ChildProcess.run(["git", ...args], { cwd, timeoutMs: 30000 })
  if (result === null || result.exitCode !== 0) throw new Error(result?.stderr ?? "git failed")
}

async function toolRepository(root: string): Promise<string> {
  const path = join(root, "tool")
  await mkdir(path, { recursive: true })
  await git(["init", "--quiet"], path)
  await writeFile(join(path, "README.md"), "tool\n")
  await git(["add", "-A"], path)
  await git(
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--quiet",
      "-m",
      "base",
    ],
    path,
  )

  return path
}

class FakeAssets implements WorkbenchAssetManager {
  async check(): Promise<Result<WorkbenchAssetsView, string>> {
    return ok({
      ready: true,
      built: false,
      directory: "/tmp/assets",
      entry: "/tmp/assets/index.html",
    })
  }

  async ensure(): Promise<Result<WorkbenchAssetsView, string>> {
    return this.check()
  }
}

async function service(
  gateRunner: GateRunner,
  runId: string,
  packetBuilder: PacketBuilder = new FakePacketBuilder(),
): Promise<{ root: string; loop: RefinementService }> {
  const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
  const repository = await toolRepository(root)
  const loop = new RefinementService(root, {
    workspaceFactory: new GitToolWorkspaceFactory(repository),
    packetBuilder,
    gateRunner,
    analyzerFactory: () => new FakeAnalyzer(),
    now: () => "2026-01-01T00:00:00.000Z",
    runId: () => runId,
    assets: new FakeAssets(),
    preflight: false,
  })

  return { root, loop }
}

async function candidateRevision(loop: RefinementService, runId: string, value = 1): Promise<void> {
  await loop.writeWorktree(runId, "src/analysis/value.ts", `export const value = ${value}\n`)
  await loop.recordRevision(runId, revision)
}

describe("refinement service", () => {
  test("runs a baseline and one isolated candidate to a reviewed patch", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-a")
    const [started, startError] = await loop.start(fixture, 1)
    expect(startError).toBeNull()
    expect(started?.phase).toBe("blind")
    expect(started?.revision).toBe(0)

    expect((await loop.recordBlind("RUN-service-a", blind))[1]).toBeNull()
    const [files, filesError] = loop.sourceList("RUN-service-a")
    expect(filesError).toBeNull()
    expect(files?.files).toEqual(["src/math.ts"])
    expect((await loop.sourceRead("RUN-service-a", "src/math.ts"))[1]).toBeNull()
    expect((await loop.sourceRead("RUN-service-a", "src/http.ts"))[1]).not.toBeNull()
    const [matches, searchError] = await loop.sourceSearch("RUN-service-a", "function add")
    expect(searchError).toBeNull()
    expect(matches?.matches.some((match) => match.path === "src/math.ts")).toBe(true)
    const [literal, literalError] = await loop.sourceSearch("RUN-service-a", "--not-an-rg-flag")
    expect(literalError).toBeNull()
    expect(literal?.matches).toEqual([])
    const [refining] = await loop.recordJudgment("RUN-service-a", judgment("needs_refinement"))
    expect(refining?.phase).toBe("refiner")
    expect(refining?.revision).toBe(1)
    expect((await loop.recordPlan("RUN-service-a", plan))[1]).toBeNull()
    await candidateRevision(loop, "RUN-service-a")
    const [gated] = await loop.gate("RUN-service-a")
    expect(gated?.phase).toBe("verify-blind")

    expect((await loop.recordBlind("RUN-service-a", blind))[1]).toBeNull()
    const [passed] = await loop.recordJudgment("RUN-service-a", judgment("pass"))
    expect(passed?.phase).toBe("passed")
    expect(passed?.accepted_revision).toBe(1)
    const [finished, finishError] = await loop.finish("RUN-service-a")
    expect(finishError).toBeNull()
    expect(finished?.phase).toBe("finished")
    expect(await Bun.file(finished?.report_path ?? "").exists()).toBe(true)
    expect(await Bun.file(finished?.diff_path ?? "").exists()).toBe(true)
    const patch = await Bun.file(finished?.diff_path ?? "").text()
    expect(patch).toContain("src/analysis/value.ts")
    const report = await Bun.file(finished?.report_path ?? "").text()
    expect(report).toContain("Revision 1 attempt 1 (verification)")
    expect(report).toContain("accepted: yes")
    await loop.dispose()
  }, 30000)

  test("promotes a verified improvement and exhausts a one-revision budget", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-improve")
    await loop.start(fixture, 1)
    await loop.recordBlind("RUN-service-improve", blind)
    await loop.recordJudgment("RUN-service-improve", judgment("needs_refinement", "blocker"))
    await loop.recordPlan("RUN-service-improve", plan)
    await candidateRevision(loop, "RUN-service-improve")
    await loop.gate("RUN-service-improve")
    await loop.recordBlind("RUN-service-improve", blind)
    const [recorded] = await loop.recordJudgment(
      "RUN-service-improve",
      judgment("needs_refinement", "major"),
    )
    expect(recorded?.phase).toBe("exhausted")
    expect(recorded?.accepted_revision).toBe(1)
    const [finished] = await loop.finish("RUN-service-improve")
    const patch = await Bun.file(finished?.diff_path ?? "").text()
    expect(patch).toContain("src/analysis/value.ts")
    await loop.dispose()
  }, 30000)

  test("continues autonomously after an accepted improvement without a revision cap", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-autonomous")
    const [started] = await loop.start(fixture)
    expect(started?.max_revisions).toBeNull()
    await loop.recordBlind("RUN-service-autonomous", blind)
    await loop.recordJudgment("RUN-service-autonomous", judgment("needs_refinement", "blocker"))
    await loop.recordPlan("RUN-service-autonomous", plan)
    await candidateRevision(loop, "RUN-service-autonomous")
    await loop.gate("RUN-service-autonomous")
    await loop.recordBlind("RUN-service-autonomous", blind)
    const [recorded] = await loop.recordJudgment(
      "RUN-service-autonomous",
      judgment("needs_refinement", "major"),
    )
    expect(recorded?.phase).toBe("refiner")
    expect(recorded?.revision).toBe(2)
    expect(recorded?.max_revisions).toBeNull()
    expect(recorded?.accepted_revision).toBe(1)
    await loop.finish("RUN-service-autonomous")
    await loop.dispose()
  }, 30000)

  test("defers an exhausted issue and plans the remaining issues", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-deferred")
    await loop.start(fixture, null, 1, 0)
    await loop.recordBlind("RUN-service-deferred", blind)
    const twoIssues = judgment("needs_refinement", "major") as {
      issues: Array<Record<string, unknown>>
    }
    twoIssues.issues.push({ ...twoIssues.issues[0], id: "J-002" })
    await loop.recordJudgment("RUN-service-deferred", twoIssues)
    await loop.recordPlan("RUN-service-deferred", plan)
    await candidateRevision(loop, "RUN-service-deferred")
    await loop.gate("RUN-service-deferred")
    await loop.recordBlind("RUN-service-deferred", blind)
    const [firstRejected] = await loop.recordJudgment("RUN-service-deferred", twoIssues)
    expect(firstRejected?.phase).toBe("refiner")
    expect(firstRejected?.deferred_issues).toEqual(["J-001"])
    expect(firstRejected?.message).toContain("verification retries exhausted")
    expect((await loop.recordPlan("RUN-service-deferred", plan))[1]).not.toBeNull()
    const secondPlan = {
      ...plan,
      issues: [{ ...plan.issues[0], judgment_id: "J-002" }],
    }
    const [planned] = await loop.recordPlan("RUN-service-deferred", secondPlan)
    expect(planned?.phase).toBe("reviser")
    await candidateRevision(loop, "RUN-service-deferred", 2)
    await loop.gate("RUN-service-deferred")
    await loop.recordBlind("RUN-service-deferred", blind)
    const [passed] = await loop.recordJudgment("RUN-service-deferred", judgment("pass"))
    expect(passed?.phase).toBe("passed")
    expect(passed?.accepted_revision).toBe(1)
    await loop.finish("RUN-service-deferred")
    await loop.dispose()
  }, 30000)

  test("cancel keeps the last accepted candidate and discards the active one", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-accepted")
    await loop.start(fixture, 2)
    await loop.recordBlind("RUN-service-accepted", blind)
    await loop.recordJudgment("RUN-service-accepted", judgment("needs_refinement", "blocker"))
    await loop.recordPlan("RUN-service-accepted", plan)
    await candidateRevision(loop, "RUN-service-accepted", 1)
    await loop.gate("RUN-service-accepted")
    await loop.recordBlind("RUN-service-accepted", blind)
    const [accepted] = await loop.recordJudgment(
      "RUN-service-accepted",
      judgment("needs_refinement", "major"),
    )
    expect(accepted?.phase).toBe("refiner")
    expect(accepted?.accepted_revision).toBe(1)
    expect((await loop.recordPlan("RUN-service-accepted", plan))[1]).toBeNull()
    await loop.writeWorktree(
      "RUN-service-accepted",
      "src/analysis/value.ts",
      "export const value = 2\n",
    )
    const [canceled] = await loop.cancel("RUN-service-accepted")
    expect(canceled?.accepted_revision).toBe(1)
    const patch = await Bun.file(canceled?.diff_path ?? "").text()
    expect(patch).toContain("src/analysis/value.ts")
    expect(patch).toContain("value = 1")
    expect(patch).not.toContain("value = 2")
    await loop.dispose()
  }, 30000)

  test("discards a semantically regressed candidate", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-regression")
    await loop.start(fixture, 1, 1, 0)
    await loop.recordBlind("RUN-service-regression", blind)
    await loop.recordJudgment("RUN-service-regression", judgment("needs_refinement", "major"))
    await loop.recordPlan("RUN-service-regression", plan)
    await candidateRevision(loop, "RUN-service-regression")
    await loop.gate("RUN-service-regression")
    await loop.recordBlind("RUN-service-regression", blind)
    const [recorded] = await loop.recordJudgment(
      "RUN-service-regression",
      judgment("needs_refinement", "blocker"),
    )
    expect(recorded?.phase).toBe("stopped")
    expect(recorded?.verification_retries).toBe(0)
    expect(recorded?.accepted_revision).toBe(0)
    const [finished] = await loop.finish("RUN-service-regression")
    const patch = await Bun.file(finished?.diff_path ?? "").text()
    expect(patch).toBe("")
    await loop.dispose()
  }, 30000)

  test("retries a judged rejection with the rejected evidence", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-verification-retry")
    await loop.start(fixture, 1, 1, 1)
    await loop.recordBlind("RUN-service-verification-retry", blind)
    await loop.recordJudgment(
      "RUN-service-verification-retry",
      judgment("needs_refinement", "major"),
    )
    await loop.recordPlan("RUN-service-verification-retry", plan)
    await candidateRevision(loop, "RUN-service-verification-retry", 1)
    await loop.gate("RUN-service-verification-retry")
    await loop.recordBlind("RUN-service-verification-retry", blind)
    const [retry] = await loop.recordJudgment(
      "RUN-service-verification-retry",
      judgment("needs_refinement", "blocker"),
    )
    expect(retry?.phase).toBe("refiner")
    expect(retry?.revision).toBe(1)
    expect(retry?.attempt).toBe(2)
    expect(retry?.verification_retries).toBe(1)
    expect(retry?.accepted_revision).toBe(0)
    const [rejectedPatch, patchError] = await loop.artifact(
      "RUN-service-verification-retry",
      "patch",
    )
    expect(patchError).toBeNull()
    expect(rejectedPatch?.text).toContain("value = 1")
    expect(retry?.message).toContain("candidate regressed")
    await loop.recordPlan("RUN-service-verification-retry", plan)
    await candidateRevision(loop, "RUN-service-verification-retry", 2)
    await loop.gate("RUN-service-verification-retry")
    await loop.recordBlind("RUN-service-verification-retry", blind)
    const [passed] = await loop.recordJudgment("RUN-service-verification-retry", judgment("pass"))
    expect(passed?.phase).toBe("passed")
    expect(passed?.accepted_revision).toBe(1)
    const [finished] = await loop.finish("RUN-service-verification-retry")
    const finalPatch = await Bun.file(finished?.diff_path ?? "").text()
    expect(finalPatch).toContain("value = 2")
    expect(finalPatch).not.toContain("value = 1")
    await loop.dispose()
  }, 30000)

  test("stops after verification retries are exhausted", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-verification-exhausted")
    await loop.start(fixture, 1, 1, 1)
    await loop.recordBlind("RUN-service-verification-exhausted", blind)
    await loop.recordJudgment(
      "RUN-service-verification-exhausted",
      judgment("needs_refinement", "major"),
    )
    await loop.recordPlan("RUN-service-verification-exhausted", plan)
    await candidateRevision(loop, "RUN-service-verification-exhausted", 1)
    await loop.gate("RUN-service-verification-exhausted")
    await loop.recordBlind("RUN-service-verification-exhausted", blind)
    await loop.recordJudgment(
      "RUN-service-verification-exhausted",
      judgment("needs_refinement", "blocker"),
    )
    await loop.recordPlan("RUN-service-verification-exhausted", plan)
    await candidateRevision(loop, "RUN-service-verification-exhausted", 2)
    await loop.gate("RUN-service-verification-exhausted")
    await loop.recordBlind("RUN-service-verification-exhausted", blind)
    const [stopped] = await loop.recordJudgment(
      "RUN-service-verification-exhausted",
      judgment("needs_refinement", "blocker"),
    )

    expect(stopped?.phase).toBe("stopped")
    expect(stopped?.verification_retries).toBe(1)
    expect(stopped?.accepted_revision).toBe(0)
    expect(stopped?.message).toContain("verification retries exhausted")
    const [finished] = await loop.finish("RUN-service-verification-exhausted")
    expect(await Bun.file(finished?.diff_path ?? "").text()).toBe("")
    await loop.dispose()
  }, 30000)

  test("rejects a gate-passed candidate with no generated-output change", async () => {
    const { loop } = await service(
      new FakeGateRunner(true),
      "RUN-service-noop",
      new FakePacketBuilder([]),
    )
    await loop.start(fixture, 1, 1, 1)
    await loop.recordBlind("RUN-service-noop", blind)
    await loop.recordJudgment("RUN-service-noop", judgment("needs_refinement", "major"))
    await loop.recordPlan("RUN-service-noop", plan)
    await candidateRevision(loop, "RUN-service-noop")
    const [retry] = await loop.gate("RUN-service-noop")

    expect(retry?.phase).toBe("refiner")
    expect(retry?.attempt).toBe(2)
    expect(retry?.verification_retries).toBe(1)
    expect(retry?.message).toContain("no generated-output change")
    expect((await loop.recordBlind("RUN-service-noop", blind))[1]).not.toBeNull()
    const [finished] = await loop.finish("RUN-service-noop")
    const report = await Bun.file(finished?.report_path ?? "").text()
    expect(report).toContain("candidate produced no generated-output change")
    expect(report).toContain("Pre-judgment rejections: 1")
    await loop.dispose()
  }, 30000)

  test("rejects a candidate that misses the planned delta sections", async () => {
    const { loop } = await service(
      new FakeGateRunner(true),
      "RUN-service-delta-mismatch",
      new FakePacketBuilder(["findings"]),
    )
    await loop.start(fixture, 1, 1, 0)
    await loop.recordBlind("RUN-service-delta-mismatch", blind)
    await loop.recordJudgment("RUN-service-delta-mismatch", judgment("needs_refinement", "major"))
    await loop.recordPlan("RUN-service-delta-mismatch", plan)
    await candidateRevision(loop, "RUN-service-delta-mismatch")
    const [stopped] = await loop.gate("RUN-service-delta-mismatch")

    expect(stopped?.phase).toBe("stopped")
    expect(stopped?.message).toContain("changed findings but planned components")
    const [finished] = await loop.finish("RUN-service-delta-mismatch")
    const report = await Bun.file(finished?.report_path ?? "").text()
    expect(report).toContain("planned components")
    await loop.dispose()
  }, 30000)

  test("rejects an empty blind analysis and keeps the blind phase usable", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-empty-blind")
    await loop.start(fixture, 1)
    const [recorded, error] = await loop.recordBlind("RUN-service-empty-blind", {
      ...blind,
      components: [],
    })
    expect(recorded).toBeNull()
    expect(error).toContain("empty")
    expect((await loop.status("RUN-service-empty-blind"))[0]?.phase).toBe("blind")
    expect((await loop.recordBlind("RUN-service-empty-blind", blind))[1]).toBeNull()
    await loop.finish("RUN-service-empty-blind")
    await loop.dispose()
  }, 30000)

  test("stops when blockers persist across candidates", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-blockers")
    await loop.start(fixture, 1)
    await loop.recordBlind("RUN-service-blockers", blind)
    await loop.recordJudgment("RUN-service-blockers", judgment("needs_refinement", "blocker"))
    await loop.recordPlan("RUN-service-blockers", plan)
    await candidateRevision(loop, "RUN-service-blockers")
    await loop.gate("RUN-service-blockers")
    await loop.recordBlind("RUN-service-blockers", blind)
    const [recorded] = await loop.recordJudgment(
      "RUN-service-blockers",
      judgment("needs_refinement", "blocker"),
    )
    expect(recorded?.phase).toBe("stopped")
    expect(recorded?.message).toContain("blockers persisted")
    await loop.dispose()
  }, 30000)

  test("stops when a blocker requires an out-of-scope change", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-out-of-scope")
    await loop.start(fixture, 1)
    await loop.recordBlind("RUN-service-out-of-scope", blind)
    await loop.recordJudgment("RUN-service-out-of-scope", judgment("needs_refinement", "blocker"))
    const [recorded] = await loop.recordPlan("RUN-service-out-of-scope", outOfScopePlan)
    expect(recorded?.phase).toBe("stopped")
    expect(recorded?.message).toContain("out-of-scope")
    await loop.dispose()
  }, 30000)

  test("cancels without promoting partial candidate edits", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-cancel")
    await loop.start(fixture, 1)
    await loop.recordBlind("RUN-service-cancel", blind)
    await loop.recordJudgment("RUN-service-cancel", judgment("needs_refinement"))
    await loop.recordPlan("RUN-service-cancel", plan)
    await loop.writeWorktree("RUN-service-cancel", "src/analysis/value.ts", "partial\n")
    const [cancelled, cancelError] = await loop.cancel()
    expect(cancelError).toBeNull()
    expect(cancelled?.phase).toBe("stopped")
    const patch = await Bun.file(cancelled?.diff_path ?? "").text()
    expect(patch).toBe("")
    expect((await loop.recordBlind("RUN-service-cancel", blind))[1]).not.toBeNull()
    expect((await loop.finish("RUN-service-cancel"))[1]).not.toBeNull()
    await loop.dispose()
  }, 30000)

  test("requires a finalized run before applying its patch", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-apply")
    await loop.start(fixture, 1)
    const [applied, applyError] = await loop.apply("RUN-service-apply")
    expect(applied).toBeNull()
    expect(applyError).toContain("not finalized")
    await loop.dispose()
  }, 30000)

  test("rejects tools used in the wrong phase", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-b")
    const [started] = await loop.start(fixture, 1)
    expect(started?.phase).toBe("blind")
    expect(loop.sourceList("RUN-service-b")[1]).not.toBeNull()
    expect((await loop.writeWorktree("RUN-service-b", "src/analysis/x.ts", "x"))[1]).not.toBeNull()
    expect((await loop.recordPlan("RUN-service-b", plan))[1]).not.toBeNull()
    await loop.dispose()
  }, 30000)

  test("status and review survive a service restart", async () => {
    const { root, loop } = await service(new FakeGateRunner(true), "RUN-service-e")
    await loop.start(fixture, 1)
    await loop.recordBlind("RUN-service-e", blind)
    await loop.recordJudgment("RUN-service-e", judgment("pass"))
    await loop.finish("RUN-service-e")
    await loop.dispose()

    const second = new RefinementService(root, { assets: new FakeAssets() })
    const [status, statusError] = await second.status()
    expect(statusError).toBeNull()
    expect(status?.run_id).toBe("RUN-service-e")
    expect(status?.phase).toBe("finished")
    const [runs, runsError] = await second.listRuns()
    expect(runsError).toBeNull()
    expect(runs?.map((run) => run.run_id)).toEqual(["RUN-service-e"])
    const [review, reviewError] = await second.review()
    expect(reviewError).toBeNull()
    expect(review?.run_id).toBe("RUN-service-e")
    expect(review?.scorecard).toContain("component-model")
    expect(review?.report).toContain("Refinement loop report")
    await second.dispose()
  }, 30000)

  test("records role usage in the final report", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-usage")
    await loop.start(fixture, 1)
    await loop.recordBlind("RUN-service-usage", blind, {
      input_tokens: 10,
      output_tokens: 5,
      reasoning_tokens: 1,
      cache_read_tokens: 2,
      cache_write_tokens: 1,
      cost: 0.25,
      duration_ms: 0,
    })
    await loop.recordJudgment("RUN-service-usage", judgment("pass"), {
      input_tokens: 20,
      output_tokens: 8,
      reasoning_tokens: 2,
      cache_read_tokens: 4,
      cache_write_tokens: 1,
      cost: 0.5,
      duration_ms: 0,
    })
    const [finished] = await loop.finish("RUN-service-usage")
    const report = await Bun.file(finished?.report_path ?? "").text()
    expect(report).toContain("usage:")
    expect(report).toContain("blind")
    expect(report).toContain("judge")
    expect(report).toContain("0.5000")
    await loop.dispose()
  }, 30000)

  test("stops before refinement when the baseline preflight fails", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const repository = await toolRepository(root)
    const loop = new RefinementService(root, {
      workspaceFactory: new GitToolWorkspaceFactory(repository),
      packetBuilder: new FakePacketBuilder(),
      gateRunner: new FakeGateRunner(false),
      analyzerFactory: () => new FakeAnalyzer(),
      now: () => "2026-01-01T00:00:00.000Z",
      runId: () => "RUN-service-preflight",
      assets: new FakeAssets(),
      preflight: true,
    })
    const [started, startError] = await loop.start(fixture, 1)
    expect(started).toBeNull()
    expect(startError).toContain("baseline preflight failed")
    await loop.dispose()
  }, 30000)

  test("retries a failed gate without consuming the revision budget", async () => {
    const gates = new SequenceGateRunner([false, true])
    const { loop } = await service(gates, "RUN-service-retry")
    await loop.start(fixture, 1, 1)
    await loop.recordBlind("RUN-service-retry", blind)
    await loop.recordJudgment("RUN-service-retry", judgment("needs_refinement"))
    await loop.recordPlan("RUN-service-retry", plan)
    await candidateRevision(loop, "RUN-service-retry", 1)
    const [retry] = await loop.gate("RUN-service-retry")
    expect(retry?.phase).toBe("refiner")
    expect(retry?.revision).toBe(1)
    expect(retry?.attempt).toBe(2)
    expect(retry?.gate_failures).toBe(1)
    const [gateArtifact, gateError] = await loop.artifact("RUN-service-retry", "gate")
    expect(gateError).toBeNull()
    expect(gateArtifact?.text).toContain("tests exited 1")
    await loop.recordPlan("RUN-service-retry", plan)
    await candidateRevision(loop, "RUN-service-retry", 2)
    const [passing] = await loop.gate("RUN-service-retry")
    expect(passing?.phase).toBe("verify-blind")
    await loop.recordBlind("RUN-service-retry", blind)
    const [passed] = await loop.recordJudgment("RUN-service-retry", judgment("pass"))
    expect(passed?.phase).toBe("passed")
    expect(passed?.accepted_revision).toBe(1)
    const [finished] = await loop.finish("RUN-service-retry")
    const patch = await Bun.file(finished?.diff_path ?? "").text()
    expect(patch).toContain("value = 2")
    await loop.dispose()
  }, 30000)

  test("runs a gate-only check without creating a run", async () => {
    const { loop } = await service(new FakeGateRunner(true), "RUN-service-check")
    const [check, checkError] = await loop.check()
    expect(checkError).toBeNull()
    expect(check?.passed).toBe(true)
    expect(check?.deterministic).toBe(true)
    expect(await Bun.file(check?.report_path ?? "").exists()).toBe(true)
    expect(await Bun.file(join(check?.directory ?? "", "gate.json")).exists()).toBe(true)
    expect((await loop.listRuns())[0]?.some((run) => run.run_id === "RUN-service-check")).toBe(
      false,
    )
    await loop.dispose()
  }, 30000)

  test("fails without promoting when the candidate gate fails", async () => {
    const { loop } = await service(new FakeGateRunner(false), "RUN-service-gate")
    await loop.start(fixture, 1, 0)
    await loop.recordBlind("RUN-service-gate", blind)
    await loop.recordJudgment("RUN-service-gate", judgment("needs_refinement"))
    await loop.recordPlan("RUN-service-gate", plan)
    await candidateRevision(loop, "RUN-service-gate")
    const [failed] = await loop.gate("RUN-service-gate")
    expect(failed?.phase).toBe("stopped")
    expect(failed?.accepted_revision).toBe(0)
    expect(failed?.message).toContain("gate failure")
    expect(failed?.deferred_issues).toEqual(["J-001"])
    const [finished] = await loop.finish("RUN-service-gate")
    const patch = await Bun.file(finished?.diff_path ?? "").text()
    expect(patch).toBe("")
    await loop.dispose()
  }, 30000)
})
