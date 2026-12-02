import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { RefinementGateRunner, type GateAnalyzer } from "../src/refinement/gates"
import { ChildProcess } from "../src/refinement/process"
import type { DeterminismResult } from "../src/refinement/subject-analyzer"
import type { ToolWorkspace } from "../src/refinement/types"

class TestWorkspace implements ToolWorkspace {
  constructor(
    readonly path: string,
    readonly baseCommit: string,
    private readonly paths: string[] = [],
  ) {}

  async diff(): Promise<Result<string, string>> {
    return ok("")
  }

  async changedPaths(): Promise<Result<string[], string>> {
    return ok(this.paths)
  }

  async close(): Promise<Result<void, string>> {
    return ok(undefined)
  }
}

class FakeAnalyzer implements GateAnalyzer {
  constructor(private readonly deterministicValue: boolean) {}

  async deterministic(): Promise<Result<DeterminismResult, string>> {
    return ok({
      firstHash: this.deterministicValue ? "same" : "first",
      secondHash: this.deterministicValue ? "same" : "second",
      deterministic: this.deterministicValue,
    })
  }
}

class DiffAnalyzer implements GateAnalyzer {
  async deterministic(
    _subjectRoot: string,
    outputDirectory?: string,
  ): Promise<Result<DeterminismResult, string>> {
    if (outputDirectory === undefined) throw new Error("output directory missing")
    await mkdir(outputDirectory, { recursive: true })
    const firstPath = join(outputDirectory, "first.json")
    const secondPath = join(outputDirectory, "second.json")
    const diffPath = join(outputDirectory, "determinism.diff")
    await writeFile(firstPath, '{"value":1}\n')
    await writeFile(secondPath, '{"value":2}\n')
    await writeFile(diffPath, "- one\n+ two\n")

    return ok({
      firstHash: "first",
      secondHash: "second",
      deterministic: false,
      firstPath,
      secondPath,
      diffPath,
      diff: "- one\n+ two",
    })
  }
}

async function repository(): Promise<{ root: string; commit: string }> {
  const root = await mkdtemp(join(tmpdir(), "refinement-gate-"))
  await ChildProcess.run(["git", "init", "--quiet"], { cwd: root, timeoutMs: 30000 })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        name: "gate-fixture",
        private: true,
        scripts: {
          "format:check": 'bun -e "process.exit(0)"',
          lint: 'bun -e "process.exit(0)"',
          typecheck: 'bun -e "process.exit(0)"',
          test: 'bun -e "process.exit(0)"',
        },
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "gate.test.ts"),
    'import { expect, test } from "bun:test"\ntest("gate fixture", () => { expect(1).toBe(1) })\n',
  )
  await ChildProcess.run(["git", "add", "-A"], { cwd: root, timeoutMs: 30000 })
  await ChildProcess.run(
    [
      "git",
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--quiet",
      "-m",
      "base",
    ],
    { cwd: root, timeoutMs: 30000 },
  )
  const [head] = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
    cwd: root,
    timeoutMs: 30000,
  })
  if (head === null || head.exitCode !== 0) throw new Error("base commit unavailable")

  return { root, commit: head.stdout.trim() }
}

describe("refinement gate", () => {
  test("stops before commands when the path guard fails", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-gate-"))
    await ChildProcess.run(["git", "init", "--quiet"], { cwd: root, timeoutMs: 30000 })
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
      { cwd: root, timeoutMs: 30000 },
    )
    const [head] = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
      cwd: root,
      timeoutMs: 30000,
    })
    if (head === null) throw new Error("commit unavailable")
    const workspace = new TestWorkspace(root, head.stdout.trim(), ["outside/file.ts"])
    const [report, error] = await new RefinementGateRunner(() => new FakeAnalyzer(true)).run({
      workspace,
      subjectRoot: root,
      evaluationDirectory: join(root, "iteration"),
    })

    expect(error).toBeNull()
    expect(report?.passed).toBe(false)
    expect(report?.commands).toEqual([])
    expect(report?.failures.join("; ")).toContain("outside the refinement scope")
  }, 30000)

  test("runs deterministic gates and records hashes", async () => {
    const fixture = await repository()
    const workspace = new TestWorkspace(fixture.root, fixture.commit)
    const [report, error] = await new RefinementGateRunner(() => new FakeAnalyzer(true)).run({
      workspace,
      subjectRoot: fixture.root,
      evaluationDirectory: join(fixture.root, "iteration"),
    })

    expect(error).toBeNull()
    expect(report?.passed).toBe(true)
    expect(report?.commands.map((command) => command.name)).toEqual([
      "format",
      "lint",
      "typecheck",
      "tests",
    ])
    expect(report?.determinism).toEqual({ firstHash: "same", secondHash: "same" })
  }, 30000)

  test("fails on nondeterministic analysis with both hashes", async () => {
    const fixture = await repository()
    const workspace = new TestWorkspace(fixture.root, fixture.commit)
    const [report, error] = await new RefinementGateRunner(() => new FakeAnalyzer(false)).run({
      workspace,
      subjectRoot: fixture.root,
      evaluationDirectory: join(fixture.root, "iteration"),
    })

    expect(error).toBeNull()
    expect(report?.passed).toBe(false)
    expect(report?.failures.join("; ")).toContain("generated spec is not deterministic")
    expect(report?.determinism).toEqual({ firstHash: "first", secondHash: "second" })
  }, 30000)

  test("records determinism artifacts and diff when analysis is unstable", async () => {
    const fixture = await repository()
    const workspace = new TestWorkspace(fixture.root, fixture.commit)
    const evaluationDirectory = join(fixture.root, "iteration")
    const [report, error] = await new RefinementGateRunner(() => new DiffAnalyzer()).run({
      workspace,
      subjectRoot: fixture.root,
      evaluationDirectory,
    })

    expect(error).toBeNull()
    expect(report?.passed).toBe(false)
    expect(report?.determinism).toMatchObject({
      firstHash: "first",
      secondHash: "second",
      diff: "- one\n+ two",
    })
    expect(report?.determinism?.firstPath).toBe(
      join(evaluationDirectory, "determinism", "first.json"),
    )
    expect(report?.determinism?.secondPath).toBe(
      join(evaluationDirectory, "determinism", "second.json"),
    )
    expect(report?.determinism?.diffPath).toBe(
      join(evaluationDirectory, "determinism", "determinism.diff"),
    )
    expect(await Bun.file(report?.determinism?.diffPath ?? "").text()).toBe("- one\n+ two\n")
  }, 30000)
})
