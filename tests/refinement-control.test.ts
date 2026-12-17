import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { ok } from "../src/core/result"
import { PatchApplier } from "../src/refinement/patch-applier"
import { ChildProcess } from "../src/refinement/process"
import { RefinementReviewAssembler } from "../src/refinement/review"
import { RunCatalog } from "../src/refinement/run-catalog"
import { RefinementService } from "../src/refinement/service"
import type {
  PersistedRefinementState,
  WorkbenchAssetManager,
  WorkbenchAssetsView,
} from "../src/refinement/types"
import { WorkbenchAssets } from "../src/refinement/workbench-assets"

const assetsView: WorkbenchAssetsView = {
  ready: true,
  built: false,
  directory: "/tmp/assets",
  entry: "/tmp/assets/index.html",
}

const assets: WorkbenchAssetManager = {
  async check() {
    return ok(assetsView)
  },
  async ensure() {
    return ok(assetsView)
  },
}

async function git(args: string[], cwd: string): Promise<string> {
  const [result] = await ChildProcess.run(["git", ...args], { cwd, timeoutMs: 30000 })
  if (result === null || result.exitCode !== 0) throw new Error(result?.stderr ?? "git failed")

  return result.stdout
}

async function repository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "refinement-control-"))
  await git(["init", "--quiet"], root)
  await git(
    [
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
    root,
  )

  return root
}

async function patch(root: string, path: string, before: string, after: string): Promise<string> {
  const file = join(root, path)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, before)
  await git(["add", "-A"], root)
  await git(
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--quiet",
      "-m",
      "source",
    ],
    root,
  )
  await writeFile(file, after)
  const diff = await git(["diff"], root)
  await git(["checkout", "--", "."], root)
  const patchPath = join(root, "change.patch")
  await writeFile(patchPath, diff)

  return patchPath
}

function state(runId: string, updatedAt: string): PersistedRefinementState {
  return {
    version: 4,
    run_id: runId,
    phase: "finished",
    revision: 1,
    max_revisions: 3,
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
    criteria: { "component-model": 4 },
    gate_failures: 0,
    deferred_issues: [],
    worktree: "/tmp/worktree",
    report_path: null,
    diff_path: null,
    started_at: "2026-01-01T00:00:00.000Z",
    updated_at: updatedAt,
    phase_started_at: updatedAt,
    message: "finished",
    latest_usage: {},
    latest_artifacts: { blind: null, judgment: null, plan: null, revision: null, gate: null },
  }
}

describe("workbench assets", () => {
  test("builds only when the workbench output is missing", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-assets-"))
    await writeFile(
      join(root, "package.json"),
      `${JSON.stringify(
        {
          name: "assets-fixture",
          private: true,
          scripts: { "build:workbench": "bun run scripts/build.ts" },
        },
        null,
        2,
      )}\n`,
    )
    await mkdir(join(root, "scripts"), { recursive: true })
    await writeFile(
      join(root, "scripts", "build.ts"),
      [
        'import { mkdir } from "node:fs/promises"',
        'const counter = Bun.file("build-count.txt")',
        "const count = (await counter.exists()) ? Number(await counter.text()) : 0",
        'await mkdir("src/workbench/web/dist", { recursive: true })',
        'await Bun.write("src/workbench/web/dist/index.html", "<html></html>")',
        'await Bun.write("build-count.txt", String(count + 1))',
        "",
      ].join("\n"),
    )
    const workbench = new WorkbenchAssets(root)
    const [missing, missingError] = await workbench.check()
    expect(missingError).toBeNull()
    expect(missing?.ready).toBe(false)
    expect(await Bun.file(join(root, "build-count.txt")).exists()).toBe(false)

    const [first, firstError] = await workbench.ensure()
    expect(firstError).toBeNull()
    expect(first?.ready).toBe(true)
    expect(first?.built).toBe(true)
    const [second, secondError] = await workbench.ensure()
    expect(secondError).toBeNull()
    expect(second?.ready).toBe(true)
    expect(second?.built).toBe(false)
    expect(await Bun.file(join(root, "build-count.txt")).text()).toBe("1")
  }, 30000)

  test("reports a failed build", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-assets-"))
    await writeFile(
      join(root, "package.json"),
      `${JSON.stringify(
        {
          name: "assets-fixture",
          private: true,
          scripts: { "build:workbench": "bun run scripts/fail.ts" },
        },
        null,
        2,
      )}\n`,
    )
    await mkdir(join(root, "scripts"), { recursive: true })
    await writeFile(join(root, "scripts", "fail.ts"), "process.exit(3)\n")
    const [built, buildError] = await new WorkbenchAssets(root).ensure()
    expect(built).toBeNull()
    expect(buildError).toContain("exited 3")
  }, 30000)
})

describe("run catalog", () => {
  test("loads runs from disk and status defaults to the latest", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-catalog-"))
    const catalog = new RunCatalog(root)
    expect((await catalog.write(state("RUN-old", "2026-01-01T00:00:00.000Z")))[1]).toBeNull()
    expect((await catalog.write(state("RUN-new", "2026-01-02T00:00:00.000Z")))[1]).toBeNull()
    const [runs, runsError] = await catalog.list()
    expect(runsError).toBeNull()
    expect(runs?.map((run) => run.id)).toEqual(["RUN-new", "RUN-old"])
    expect((await catalog.read("../outside"))[1]).toContain("invalid")

    const service = new RefinementService(root, { assets })
    const [latest, latestError] = await service.status()
    expect(latestError).toBeNull()
    expect(latest?.run_id).toBe("RUN-new")
    const [specific, specificError] = await service.status("RUN-old")
    expect(specificError).toBeNull()
    expect(specific?.run_id).toBe("RUN-old")
    const [listed, listedError] = await service.listRuns()
    expect(listedError).toBeNull()
    expect(listed?.map((run) => run.run_id)).toEqual(["RUN-new", "RUN-old"])
  })
})

describe("patch applier", () => {
  test("applies an allowed patch to the working tree without staging it", async () => {
    const root = await repository()
    const patchPath = await patch(
      root,
      "src/analysis/value.ts",
      "export const value = 1\n",
      "export const value = 2\n",
    )
    const runDirectory = join(root, ".spec", "refinement", "RUN-apply")
    const [applied, applyError] = await new PatchApplier(root).apply(
      { id: "RUN-apply", directory: runDirectory, subjectName: "fixture" },
      patchPath,
    )
    expect(applyError).toBeNull()
    expect(applied?.paths).toEqual(["src/analysis/value.ts"])
    expect(await Bun.file(join(root, "src", "analysis", "value.ts")).text()).toBe(
      "export const value = 2\n",
    )
    const status = await git(["status", "--porcelain"], root)
    expect(status.split(/\r?\n/)).toContain(" M src/analysis/value.ts")
    expect(status.split(/\r?\n/)).not.toContain("M  src/analysis/value.ts")
    expect(await Bun.file(join(runDirectory, "applied.json")).exists()).toBe(true)
  })

  test("rejects patches outside the refinement scope", async () => {
    const root = await repository()
    const patchPath = await patch(root, "package.json", '{"version":1}\n', '{"version":2}\n')
    const [applied, applyError] = await new PatchApplier(root).apply(
      {
        id: "RUN-scope",
        directory: join(root, ".spec", "refinement", "RUN-scope"),
        subjectName: "fixture",
      },
      patchPath,
    )
    expect(applied).toBeNull()
    expect(applyError).toContain("outside the refinement scope")
    expect(await Bun.file(join(root, "package.json")).text()).toBe('{"version":1}\n')
  })

  test("rejects a patch that modifies an existing test", async () => {
    const root = await repository()
    const patchPath = await patch(
      root,
      "tests/existing.test.ts",
      "test('old', () => {})\n",
      "test('new', () => {})\n",
    )
    const [applied, applyError] = await new PatchApplier(root).apply(
      {
        id: "RUN-existing-test",
        directory: join(root, ".spec", "refinement", "RUN-existing-test"),
        subjectName: "fixture",
      },
      patchPath,
    )
    expect(applied).toBeNull()
    expect(applyError).toContain("existing test")
  })

  test("rejects a patch with a subject-specific literal", async () => {
    const root = await repository()
    const patchPath = await patch(
      root,
      "src/analysis/label.ts",
      "export const label = 'before'\n",
      "export const label = 'subject-name'\n",
    )
    const [applied, applyError] = await new PatchApplier(root).apply(
      {
        id: "RUN-literal",
        directory: join(root, ".spec", "refinement", "RUN-literal"),
        subjectName: "subject-name",
      },
      patchPath,
    )
    expect(applied).toBeNull()
    expect(applyError).toContain("subject-specific literal")
  })

  test("rejects a patch that conflicts with the working tree", async () => {
    const root = await repository()
    const patchPath = await patch(
      root,
      "src/analysis/value.ts",
      "export const value = 1\n",
      "export const value = 2\n",
    )
    await writeFile(join(root, "src", "analysis", "value.ts"), "export const value = 3\n")
    const runDirectory = join(root, ".spec", "refinement", "RUN-conflict")
    const [applied, applyError] = await new PatchApplier(root).apply(
      { id: "RUN-conflict", directory: runDirectory, subjectName: "fixture" },
      patchPath,
    )
    expect(applied).toBeNull()
    expect(applyError).toContain("does not apply")
    expect(await Bun.file(join(root, "src", "analysis", "value.ts")).text()).toBe(
      "export const value = 3\n",
    )
    expect(await Bun.file(join(runDirectory, "applied.json")).exists()).toBe(false)
  })
})

describe("refinement run catalog", () => {
  test("adds verification retry defaults when reading version 2 state", async () => {
    const root = await repository()
    const directory = join(root, ".spec", "refinement", "RUN-v2")
    await mkdir(directory, { recursive: true })
    const previous = state("RUN-v2", "2026-01-02T00:00:00.000Z")
    await writeFile(
      join(directory, "state.json"),
      `${JSON.stringify(
        {
          ...previous,
          version: 2,
          verification_retries: undefined,
          max_verification_retries: undefined,
        },
        null,
        2,
      )}\n`,
    )
    const [run, error] = await new RunCatalog(root).read("RUN-v2")

    expect(error).toBeNull()
    expect(run?.state.version).toBe(4)
    expect(run?.state.verification_retries).toBe(0)
    expect(run?.state.max_verification_retries).toBe(0)
  })

  test("reads legacy state without resuming it", async () => {
    const root = await repository()
    const directory = join(root, ".spec", "refinement", "RUN-legacy")
    await mkdir(directory, { recursive: true })
    await writeFile(
      join(directory, "state.json"),
      `${JSON.stringify(
        {
          version: 1,
          run_id: "RUN-legacy",
          phase: "advanced",
          iteration: 2,
          iterations: 3,
          subject_name: "subject",
          subject_commit: "subject-commit",
          tool_base_commit: "tool-commit",
          actionable: 1,
          blockers: 0,
          majors: 1,
          minors: 0,
          criteria: { "component-model": 2 },
          gate_failures: 0,
          worktree: "/tmp/worktree",
          report_path: null,
          diff_path: null,
          started_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z",
          message: "legacy",
          latest_artifacts: { blind: null, judgment: null, plan: null, revision: null, gate: null },
        },
        null,
        2,
      )}\n`,
    )
    const [run, error] = await new RunCatalog(root).read("RUN-legacy")
    expect(error).toBeNull()
    expect(run?.state.version).toBe(4)
    expect(run?.state.phase).toBe("finished")
    expect(run?.state.revision).toBe(2)
    expect(run?.state.max_revisions).toBe(3)
    expect(run?.state.phase_started_at).toBe("2026-01-02T00:00:00.000Z")
  })
})

describe("refinement review", () => {
  test("returns the report, scorecard, judgment, and patch summary", async () => {
    const root = await repository()
    const patchPath = await patch(
      root,
      "src/architecture/graph.ts",
      "export const nodes = 1\n",
      "export const nodes = 2\n",
    )
    const runDirectory = join(root, ".spec", "refinement", "RUN-review")
    await mkdir(runDirectory, { recursive: true })
    await writeFile(join(runDirectory, "report.md"), "# Refinement report\n\nAll good.\n")
    const judgmentPath = join(runDirectory, "judgment.json")
    await writeFile(
      judgmentPath,
      `${JSON.stringify(
        {
          version: 1,
          verdict: "pass",
          summary: "Representation is faithful.",
          criteria: [{ name: "component-model", score: 4, note: "" }],
          issues: [],
        },
        null,
        2,
      )}\n`,
    )
    const reviewState = {
      ...state("RUN-review", "2026-01-03T00:00:00.000Z"),
      diff_path: patchPath,
      report_path: join(runDirectory, "report.md"),
      latest_artifacts: {
        blind: null,
        judgment: judgmentPath,
        plan: null,
        revision: null,
        gate: null,
      },
    }
    const [review, reviewError] = await new RefinementReviewAssembler(new PatchApplier(root)).build(
      { id: "RUN-review", directory: runDirectory, state: reviewState },
    )
    expect(reviewError).toBeNull()
    expect(review?.report).toContain("Refinement report")
    expect(review?.scorecard).toContain("component-model")
    expect(review?.judgment?.summary).toBe("Representation is faithful.")
    expect(review?.patch?.files).toEqual(["src/architecture/graph.ts"])
    expect(review?.artifacts.patch).toBe(patchPath)
    expect(review?.applied).toBe(false)
  })

  test("shows rejected candidate patches when there are no accepted changes", async () => {
    const root = await repository()
    const runDirectory = join(root, ".spec", "refinement", "RUN-rejected")
    await mkdir(runDirectory, { recursive: true })
    const candidatePatch = join(runDirectory, "candidate.patch")
    const noopPatch = join(runDirectory, "noop.patch")
    await writeFile(candidatePatch, "diff --git a/src/analysis/value.ts b/src/analysis/value.ts\n")
    await writeFile(
      noopPatch,
      "diff --git a/src/architecture/builder.ts b/src/architecture/builder.ts\n",
    )
    await writeFile(
      join(runDirectory, "scorecard.json"),
      `${JSON.stringify(
        {
          evaluations: [
            {
              revision: 1,
              attempt: 2,
              accepted: false,
              candidatePatchFile: candidatePatch,
              rejection: "candidate regressed the accepted representation",
            },
          ],
          rejections: [
            {
              revision: 1,
              attempt: 1,
              reason: "candidate produced no generated-output change",
              candidatePatchFile: noopPatch,
            },
          ],
        },
        null,
        2,
      )}\n`,
    )
    const reviewState = {
      ...state("RUN-rejected", "2026-01-03T00:00:00.000Z"),
      accepted_revision: 0,
      diff_path: null,
      latest_artifacts: {
        blind: null,
        judgment: null,
        plan: null,
        revision: null,
        gate: null,
      },
    }
    const [review, reviewError] = await new RefinementReviewAssembler(new PatchApplier(root)).build(
      { id: "RUN-rejected", directory: runDirectory, state: reviewState },
    )

    expect(reviewError).toBeNull()
    expect(review?.accepted_revision).toBe(0)
    expect(review?.patch).toBeNull()
    expect(review?.rejected_patches).toEqual([
      {
        revision: 1,
        attempt: 1,
        path: noopPatch,
        rejection: "candidate produced no generated-output change",
      },
      {
        revision: 1,
        attempt: 2,
        path: candidatePatch,
        rejection: "candidate regressed the accepted representation",
      },
    ])
    expect(review?.scorecard).toContain("Max verification retries")
  })
})
