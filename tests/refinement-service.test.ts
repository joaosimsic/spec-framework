import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { ChildProcess } from "../src/refinement/process"
import { RefinementService } from "../src/refinement/service"
import type {
  BlindPacket,
  GateReport,
  GateRequest,
  GateRunner,
  PacketBuildRequest,
  PacketBuilder,
  SubjectAnalysis,
  WorkbenchAssetManager,
  WorkbenchAssetsView,
  ToolCheckpoint,
  ToolWorkspace,
  ToolWorkspaceFactory,
} from "../src/refinement/types"

class FakeWorkspace implements ToolWorkspace {
  readonly path: string
  readonly baseCommit: string
  reverted = false

  constructor(path: string, baseCommit: string) {
    this.path = path
    this.baseCommit = baseCommit
  }

  async checkpoint(
    label: string,
    outputDirectory: string,
  ): Promise<Result<ToolCheckpoint, string>> {
    await mkdir(outputDirectory, { recursive: true })
    const path = join(outputDirectory, `${label}.patch`)
    await writeFile(path, "")
    return ok({ path, label })
  }

  async revert(): Promise<Result<void, string>> {
    this.reverted = true
    return ok(undefined)
  }

  async diff(): Promise<Result<string, string>> {
    return ok("")
  }

  async changedPaths(): Promise<Result<string[], string>> {
    return ok([])
  }

  async close(): Promise<Result<void, string>> {
    return ok(undefined)
  }
}

class FakeWorkspaceFactory implements ToolWorkspaceFactory {
  constructor(private readonly target: FakeWorkspace) {}

  async create(): Promise<Result<ToolWorkspace, string>> {
    return ok(this.target)
  }

  workspace(): FakeWorkspace {
    return this.target
  }
}

class FakePacketBuilder implements PacketBuilder {
  async build(request: PacketBuildRequest): Promise<Result<BlindPacket, string>> {
    await mkdir(request.outputDirectory, { recursive: true })
    const manifestPath = join(request.outputDirectory, "packet.json")
    await writeFile(manifestPath, "{}\n")
    return ok({
      directory: request.outputDirectory,
      manifestPath,
      files: [manifestPath],
      subjectName: request.subjectName,
      subjectCommit: request.subjectCommit,
      toolCommit: request.toolCommit,
      specHash: "hash",
    })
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

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

function judgment(verdict: "pass" | "needs_refinement"): unknown {
  return {
    version: 1,
    verdict,
    summary: verdict === "pass" ? "Representation is good." : "Missing relation.",
    criteria: [{ name: "relationship_fidelity", score: verdict === "pass" ? 4 : 2, note: "" }],
    issues:
      verdict === "pass"
        ? []
        : [
            {
              id: "J-001",
              classification: "defect",
              severity: "major",
              criterion: "relationship_fidelity",
              output_claim: "Math has no relation.",
              reality: "The service calls math.",
              evidence: [{ path: "src/math.ts", start_line: 1, end_line: 2 }],
              why_it_matters: "The map misses a dependency.",
              confidence: 0.9,
            },
          ],
  }
}

const blind = {
  version: 1,
  system_purpose: "A small TypeScript service.",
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
  tests_run: [{ command: "bun test", exit_code: 0 }],
  remaining_risks: [],
}

async function workspace(root: string): Promise<FakeWorkspace> {
  const path = join(root, "tool")
  await mkdir(path, { recursive: true })
  await ChildProcess.run(["git", "init", "--quiet"], { cwd: path, timeoutMs: 30000 })
  await ChildProcess.run(["git", "add", "-A"], { cwd: path, timeoutMs: 30000 })
  await ChildProcess.run(
    [
      "git",
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "--quiet",
      "-m",
      "base",
    ],
    { cwd: path, timeoutMs: 30000 },
  )
  const [head] = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
    cwd: path,
    timeoutMs: 30000,
  })
  if (head === null || head.exitCode !== 0) throw new Error("base commit unavailable")
  return new FakeWorkspace(path, head.stdout.trim())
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

function service(
  root: string,
  workspaceFactory: FakeWorkspaceFactory,
  gateRunner: GateRunner,
  runId: string,
): RefinementService {
  return new RefinementService(root, {
    workspaceFactory,
    packetBuilder: new FakePacketBuilder(),
    gateRunner,
    analyzerFactory: () => new FakeAnalyzer(),
    now: () => "2026-01-01T00:00:00.000Z",
    runId: () => runId,
    assets: new FakeAssets(),
  })
}

describe("refinement service", () => {
  test("runs the opencode state machine to a reviewed patch", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const workspaceFactory = new FakeWorkspaceFactory(await workspace(root))
    const loop = service(root, workspaceFactory, new FakeGateRunner(true), "RUN-service-a")
    const [started, startError] = await loop.start(fixture, 2)
    expect(startError).toBeNull()
    expect(started?.phase).toBe("blind")
    expect(started?.iteration).toBe(1)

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
    const [judged] = await loop.recordJudgment("RUN-service-a", judgment("needs_refinement"))
    expect(judged?.phase).toBe("refiner")
    expect((await loop.recordPlan("RUN-service-a", plan))[1]).toBeNull()
    expect((await loop.recordRevision("RUN-service-a", revision))[1]).toBeNull()
    expect((await loop.gate("RUN-service-a"))[0]?.phase).toBe("advanced")
    const [advanced] = await loop.advance("RUN-service-a")
    expect(advanced?.iteration).toBe(2)
    expect(advanced?.phase).toBe("blind")

    expect((await loop.recordBlind("RUN-service-a", blind))[1]).toBeNull()
    const [passed] = await loop.recordJudgment("RUN-service-a", judgment("pass"))
    expect(passed?.phase).toBe("passed")
    const [finished, finishError] = await loop.finish("RUN-service-a")
    expect(finishError).toBeNull()
    expect(finished?.phase).toBe("finished")
    expect(await Bun.file(finished?.report_path ?? "").exists()).toBe(true)
    expect(await Bun.file(finished?.diff_path ?? "").exists()).toBe(true)
    await loop.dispose()
  }, 30000)

  test("resolves a relative subject path against the service base directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    await cp(fixture, join(root, "subject"), { recursive: true })
    const loop = service(
      root,
      new FakeWorkspaceFactory(await workspace(root)),
      new FakeGateRunner(true),
      "RUN-service-relative",
    )
    const [started, startError] = await loop.start("subject", 1)
    expect(startError).toBeNull()
    expect(started?.subject_name).toBe("subject")
    await loop.dispose()
  }, 30000)

  test("returns the current iteration blind artifact after advancing", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const loop = service(
      root,
      new FakeWorkspaceFactory(await workspace(root)),
      new FakeGateRunner(true),
      "RUN-service-artifact",
    )
    await loop.start(fixture, 2)
    await loop.recordBlind("RUN-service-artifact", blind)
    await loop.recordJudgment("RUN-service-artifact", judgment("needs_refinement"))
    await loop.recordPlan("RUN-service-artifact", plan)
    await loop.recordRevision("RUN-service-artifact", revision)
    await loop.gate("RUN-service-artifact")
    await loop.advance("RUN-service-artifact")
    const current = { ...blind, system_purpose: "Current iteration purpose." }
    await loop.recordBlind("RUN-service-artifact", current)
    const [artifact, artifactError] = await loop.artifact("RUN-service-artifact", "blind")
    expect(artifactError).toBeNull()
    expect(artifact?.text).toContain("Current iteration purpose.")
    expect(artifact?.text).not.toContain("A small TypeScript service.")
    await loop.dispose()
  }, 30000)

  test("requires a finalized run before applying its patch", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const loop = service(
      root,
      new FakeWorkspaceFactory(await workspace(root)),
      new FakeGateRunner(true),
      "RUN-service-apply",
    )
    await loop.start(fixture, 1)
    const [applied, applyError] = await loop.apply("RUN-service-apply")
    expect(applied).toBeNull()
    expect(applyError).toContain("not finalized")
    await loop.dispose()
  }, 30000)

  test("rejects tools used in the wrong phase", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const loop = service(
      root,
      new FakeWorkspaceFactory(await workspace(root)),
      new FakeGateRunner(true),
      "RUN-service-b",
    )
    const [started] = await loop.start(fixture, 1)
    expect(started?.phase).toBe("blind")
    expect(loop.sourceList("RUN-service-b")[1]).not.toBeNull()
    expect((await loop.writeWorktree("RUN-service-b", "src/analysis/x.ts", "x"))[1]).not.toBeNull()
    expect((await loop.recordPlan("RUN-service-b", plan))[1]).not.toBeNull()
    await loop.dispose()
  }, 30000)

  test("cancels an active run and blocks further phases", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const loop = service(
      root,
      new FakeWorkspaceFactory(await workspace(root)),
      new FakeGateRunner(true),
      "RUN-service-d",
    )
    await loop.start(fixture, 2)
    const [cancelled, cancelError] = await loop.cancel()
    expect(cancelError).toBeNull()
    expect(cancelled?.phase).toBe("stopped")
    expect(await Bun.file(cancelled?.report_path ?? "").exists()).toBe(true)
    expect(await Bun.file(cancelled?.diff_path ?? "").exists()).toBe(true)
    expect((await loop.recordBlind("RUN-service-d", blind))[1]).not.toBeNull()
    expect((await loop.finish("RUN-service-d"))[1]).not.toBeNull()
    await loop.dispose()
  }, 30000)

  test("status and review survive a service restart", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const first = service(
      root,
      new FakeWorkspaceFactory(await workspace(root)),
      new FakeGateRunner(true),
      "RUN-service-e",
    )
    await first.start(fixture, 1)
    await first.recordBlind("RUN-service-e", blind)
    await first.recordJudgment("RUN-service-e", judgment("pass"))
    await first.finish("RUN-service-e")
    await first.dispose()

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
    expect(review?.scorecard).toContain("relationship_fidelity")
    expect(review?.report).toContain("Refinement loop report")
    await second.dispose()
  }, 30000)

  test("reverts a gate failure", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-service-"))
    const workspaceFactory = new FakeWorkspaceFactory(await workspace(root))
    const loop = service(root, workspaceFactory, new FakeGateRunner(false), "RUN-service-c")
    await loop.start(fixture, 2)
    await loop.recordBlind("RUN-service-c", blind)
    await loop.recordJudgment("RUN-service-c", judgment("needs_refinement"))
    await loop.recordPlan("RUN-service-c", plan)
    await loop.recordRevision("RUN-service-c", revision)
    const [failed] = await loop.gate("RUN-service-c")
    expect(failed?.phase).toBe("refiner")
    expect(failed?.gate_failures).toBe(1)
    expect(workspaceFactory.workspace().reverted).toBe(true)
    await loop.dispose()
  }, 30000)
})
