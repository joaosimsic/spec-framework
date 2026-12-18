import { describe, expect, test } from "bun:test"
import { lstat, mkdtemp, mkdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  ChecklistCatalog,
  ChecklistDriver,
  ChecklistRunStore,
  ChecklistWorkspace,
  type ChecklistGateResult,
  type ChecklistRoleHost,
  type ChecklistRoleRequest,
  type ChecklistRunState,
} from "../src/checklist"
import { ChildProcess } from "../src/refinement/process"

const markdown = `# Checklist

## 1. First

- [ ] First item with a wrapped
      description.
- [x] Done item.

## 2. Second

- [ ] Second item.
- [ ] Human item.
`

describe("checklist catalog", () => {
  test("parses wrapped items, sections, and stable hashes", () => {
    const items = ChecklistCatalog.parse(markdown)

    expect(items.map((item) => item.id)).toEqual(["1.1", "1.2", "2.1", "2.2"])
    expect(items[0]?.text).toBe("First item with a wrapped description.")
    expect(items[1]?.checked).toBe(true)
    expect(items[0]?.hash).toHaveLength(16)
  })

  test("checks an item by hash without changing other lines", () => {
    const item = ChecklistCatalog.parse(markdown)[2]
    if (item === undefined) throw new Error("item missing")
    const toggled = ChecklistCatalog.toggle(markdown, item.hash)

    expect(toggled[1]).toBeNull()
    expect(toggled[0]).toContain("- [x] Second item.")
    expect(toggled[0]).toContain("- [ ] First item with a wrapped")
    expect(ChecklistCatalog.toggle(toggled[0] ?? "", item.hash)[1]).not.toBeNull()
  })
})

class FakeWorkspace {
  readonly resets: number[] = []
  closed = false
  committed: string[] = []
  headCommit = "BASE"
  headMessage = "base snapshot"
  signature = "SIG-1"

  constructor(private readonly worktree: string) {}

  async gate(): Promise<[ChecklistGateResult, null]> {
    return [{ passed: true, commands: [], failures: [] }, null]
  }

  async changedPaths(): Promise<[string[], null]> {
    return [["src/change.ts"], null]
  }

  async progressSignature(): Promise<[string, null]> {
    return [this.signature, null]
  }

  async diffStat(): Promise<[string, null]> {
    return ["src/change.ts | 1 +", null]
  }

  async diffHead(): Promise<[string, null]> {
    return ["diff --git a/src/change.ts b/src/change.ts", null]
  }

  async head(): Promise<[{ commit: string; message: string }, null]> {
    return [{ commit: this.headCommit, message: this.headMessage }, null]
  }

  async adoptCommit(commit: string): Promise<[true, null]> {
    this.headCommit = commit
    return [true, null]
  }

  async reset(): Promise<[true, null]> {
    this.resets.push(1)
    return [true, null]
  }

  async markChecked(item: Parameters<ChecklistWorkspace["markChecked"]>[0]): Promise<[true, null]> {
    const path = join(this.worktree, "CHECKLIST.md")
    const text = await Bun.file(path).text()
    const toggled = ChecklistCatalog.toggle(text, item.hash)
    if (toggled[0] === null) throw new Error(toggled[1] ?? "toggle failed")
    await writeFile(path, toggled[0])
    return [true, null]
  }

  async commit(message: string): Promise<[string, null]> {
    const commit = `COMMIT-${this.committed.length + 1}`
    this.committed.push(message)
    this.headCommit = commit
    this.headMessage = message
    return [commit, null]
  }

  async close(): Promise<void> {
    this.closed = true
  }
}

class FakeSessions implements ChecklistRoleHost {
  readonly records: Array<{
    id: string
    agent: string
    worktree: string
    removed: boolean
  }> = []
  humanDecision = true
  failNext = false
  memoryFailures = 0
  private next = 0

  constructor(
    private readonly runId: string,
    private readonly store: ChecklistRunStore,
    private readonly reviewVerdict: "accept" | "reject",
  ) {}

  async run(request: ChecklistRoleRequest) {
    this.next++
    this.records.push({
      id: `ROLE-${this.next}`,
      agent: request.agent,
      worktree: request.worktree,
      removed: true,
    })
    if (this.failNext) {
      this.failNext = false
      return [null, `infra: ${request.agent} timed out`] as [null, string]
    }
    if (this.memoryFailures > 0 && request.agent === "spec-checklist-worker") {
      this.memoryFailures--
      return [null, "infra: opencode exited 137 (memory limit or forced kill): killed"] as [
        null,
        string,
      ]
    }
    if (request.agent === "spec-checklist-triager") {
      const human = this.humanDecision && request.prompt.includes("Human item")
      await this.store.recordArtifact(this.runId, "triage", {
        version: 1,
        classification: human ? "human_decision" : "implementable",
        deliverable: "Implement the item.",
        acceptance_criteria: ["tests pass"],
        decisions: [],
        notes: human ? "Needs a product choice." : "Ready.",
      })
      return [{ exitCode: 0, timedOut: false, output: "" }, null] as [
        { exitCode: number; timedOut: boolean; output: string },
        null,
      ]
    }
    if (request.agent === "spec-checklist-worker") {
      await this.store.recordArtifact(this.runId, "implementation", {
        version: 1,
        summary: "Implemented the item.",
        tests: ["bun test"],
        docs: [],
      })
      return [{ exitCode: 0, timedOut: false, output: "" }, null] as [
        { exitCode: number; timedOut: boolean; output: string },
        null,
      ]
    }
    await this.store.recordArtifact(this.runId, "review", {
      version: 1,
      verdict: this.reviewVerdict,
      defects: this.reviewVerdict === "reject" ? ["missing acceptance test"] : [],
      summary: "Reviewed.",
    })
    return [{ exitCode: 0, timedOut: false, output: "" }, null] as [
      { exitCode: number; timedOut: boolean; output: string },
      null,
    ]
  }
}

async function runFixture(
  reviewVerdict: "accept" | "reject" = "accept",
  failFirst = false,
  memoryFailures = 0,
  seedBlocked: Array<{
    id: string
    title: string
    hash: string
    reason: string
    attempts: number
    needs_human: boolean
  }> = [],
) {
  const root = await mkdtemp(join(tmpdir(), "checklist-driver-"))
  const worktree = join(root, "worktree")
  await mkdir(worktree, { recursive: true })
  await writeFile(join(worktree, "CHECKLIST.md"), markdown)
  const store = new ChecklistRunStore(root)
  for (const item of seedBlocked) {
    await store.rememberBlocked("CHECK-previous", "CHECKLIST.md", item)
  }
  const runId = "CHECK-test"
  const workspace = new FakeWorkspace(worktree)
  const sessions = new FakeSessions(runId, store, reviewVerdict)
  const now = "2026-01-01T00:00:00.000Z"
  const initial: ChecklistRunState = {
    version: 1,
    run_id: runId,
    status: "running",
    branch: "spec-checklist/CHECK-test",
    worktree,
    base_commit: "BASE",
    checklist_path: "CHECKLIST.md",
    current: null,
    accepted: [],
    blocked: [],
    message: "started",
    started_at: now,
    updated_at: now,
  }
  await store.write(initial)
  sessions.failNext = failFirst
  sessions.memoryFailures = memoryFailures
  let waitingSeen = false
  let polls = 0
  const driver = new ChecklistDriver(
    runId,
    store,
    workspace as unknown as ChecklistWorkspace,
    sessions,
    {
      pollIntervalMs: 1,
      infraRetryMs: 1,
      sleep: async () => {
        const view = await store.view(runId)
        if (view[0]?.status !== "waiting") return
        polls++
        if (polls > 1) return
        waitingSeen = true
        await store.requestCancel(runId)
      },
    },
  )
  const result = await driver.run(initial)
  return { result, workspace, sessions, store, waitingSeen }
}

describe("checklist run store", () => {
  test("allows one supervisor lease and releases it only for the owner", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-lease-"))
    const store = new ChecklistRunStore(root)
    const now = "2026-01-01T00:00:00.000Z"
    await store.write({
      version: 1,
      run_id: "CHECK-lease",
      status: "running",
      branch: "b",
      worktree: "/tmp/w",
      base_commit: "BASE",
      checklist_path: "CHECKLIST.md",
      current: null,
      accepted: [],
      blocked: [],
      message: "started",
      started_at: now,
      updated_at: now,
    })
    expect((await store.acquireLease("CHECK-lease", 100))[1]).toBeNull()
    expect((await store.acquireLease("CHECK-lease", 200))[1]).not.toBeNull()
    await store.writeLease("CHECK-lease", 100)
    expect((await store.readLease("CHECK-lease"))[0]?.pid).toBe(100)
    await store.releaseLease("CHECK-lease", 200)
    expect((await store.acquireLease("CHECK-lease", 300))[1]).not.toBeNull()
    await store.releaseLease("CHECK-lease", 100)
    expect((await store.acquireLease("CHECK-lease", 300))[1]).toBeNull()
  })
})

describe("checklist driver", () => {
  test("accepts one item in fresh sessions, skips a human-decision item, and finishes", async () => {
    const { result, workspace, sessions, waitingSeen } = await runFixture()
    const state = result[0]

    expect(result[1]).toBeNull()
    expect(waitingSeen).toBe(true)
    expect(state?.status).toBe("cancelled")
    expect(state?.accepted).toHaveLength(2)
    expect(state?.accepted[0]?.id).toBe("1.1")
    expect(state?.accepted[1]?.id).toBe("2.1")
    expect(state?.blocked).toHaveLength(1)
    expect(state?.blocked[0]?.needs_human).toBe(true)
    expect(workspace.committed).toEqual([
      "checklist: 1.1 First item with a wrapped description.",
      "checklist: 2.1 Second item.",
    ])
    expect(workspace.closed).toBe(true)
    expect(sessions.records.map((record) => record.agent)).toEqual([
      "spec-checklist-triager",
      "spec-checklist-worker",
      "spec-checklist-reviewer",
      "spec-checklist-triager",
      "spec-checklist-worker",
      "spec-checklist-reviewer",
      "spec-checklist-triager",
    ])
    expect(sessions.records.every((record) => record.removed)).toBe(true)
    expect(new Set(sessions.records.map((record) => record.id)).size).toBe(7)
  })

  test("retries an infrastructure failure in a fresh role process without blocking the item", async () => {
    const { result, sessions } = await runFixture("accept", true)
    const state = result[0]

    expect(state?.accepted).toHaveLength(2)
    expect(sessions.records[0]?.agent).toBe("spec-checklist-triager")
    expect(
      sessions.records.filter((record) => record.agent === "spec-checklist-triager"),
    ).toHaveLength(4)
    expect(state?.blocked.map((item) => item.needs_human)).toEqual([true])
  })

  test("carries durably blocked items across runs without spawning triage", async () => {
    const first = ChecklistCatalog.parse(markdown)[0]
    if (first === undefined) throw new Error("item missing")
    const { result, sessions } = await runFixture("accept", false, 0, [
      {
        id: first.id,
        title: first.text,
        hash: first.hash,
        reason: "needs human decision: prior run blocked this item",
        attempts: 0,
        needs_human: true,
      },
    ])
    const state = result[0]

    expect(state?.accepted.map((item) => item.id)).toEqual(["2.1"])
    expect(state?.blocked.some((item) => item.id === "1.1" && item.needs_human)).toBe(true)
    expect(state?.blocked.some((item) => item.id === "2.2" && item.needs_human)).toBe(true)
    expect(sessions.records).toHaveLength(4)
  })

  test("blocks an item after repeated memory-limit failures and continues", async () => {
    const { result, sessions } = await runFixture("accept", false, 3)
    const state = result[0]

    expect(state?.accepted.map((item) => item.id)).toEqual(["2.1"])
    expect(
      state?.blocked.some((item) => item.id === "1.1" && item.reason.includes("resource-limit")),
    ).toBe(true)
    expect(
      sessions.records.filter((record) => record.agent === "spec-checklist-worker"),
    ).toHaveLength(4)
  })

  test("waits on blocked items and resumes when a human unblocks them", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-unblock-"))
    const worktree = join(root, "worktree")
    await mkdir(worktree, { recursive: true })
    await writeFile(
      join(worktree, "CHECKLIST.md"),
      "# Checklist\n\n## 1. Part\n\n- [ ] Human item.\n",
    )
    const store = new ChecklistRunStore(root)
    const runId = "CHECK-unblock"
    const workspace = new FakeWorkspace(worktree)
    const sessions = new FakeSessions(runId, store, "accept")
    const now = "2026-01-01T00:00:00.000Z"
    const initial: ChecklistRunState = {
      version: 1,
      run_id: runId,
      status: "running",
      branch: "spec-checklist/CHECK-unblock",
      worktree,
      base_commit: "BASE",
      checklist_path: "CHECKLIST.md",
      current: null,
      accepted: [],
      blocked: [],
      message: "started",
      started_at: now,
      updated_at: now,
    }
    await store.write(initial)
    let polls = 0
    const driver = new ChecklistDriver(
      runId,
      store,
      workspace as unknown as ChecklistWorkspace,
      sessions,
      {
        pollIntervalMs: 1,
        sleep: async () => {
          polls++
          if (polls > 1) return
          const waiting = await store.view(runId)
          expect(waiting[0]?.status).toBe("waiting")
          sessions.humanDecision = false
          await store.unblock(runId)
        },
      },
    )
    const result = await driver.run(initial)

    expect(result[0]?.status).toBe("finished")
    expect(result[0]?.accepted).toHaveLength(1)
    expect(workspace.committed).toHaveLength(1)
    expect((await store.blockedLedger())[0]).toEqual([])
  })

  test("resets rejected attempts and blocks an item after two reviews", async () => {
    const { result, workspace, sessions } = await runFixture("reject")
    const state = result[0]

    expect(state?.status).toBe("cancelled")
    expect(state?.accepted).toEqual([])
    expect(state?.blocked[0]?.attempts).toBe(2)
    expect(state?.blocked[0]?.reason).toContain("missing acceptance test")
    expect(state?.blocked).toHaveLength(3)
    expect(workspace.committed).toEqual([])
    expect(workspace.resets.length).toBe(10)
    expect(
      sessions.records.filter((record) => record.agent === "spec-checklist-reviewer"),
    ).toHaveLength(4)
  })
})

describe("checklist workspace", () => {
  test("snapshots dirty working tree into a branch worktree and commits an accepted item", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-workspace-"))
    await writeFile(join(root, "package.json"), `${JSON.stringify({ name: "fixture" })}\n`)
    await writeFile(join(root, "CHECKLIST.md"), markdown)
    const initial = await ChildProcess.run(["git", "init", "--quiet"], {
      cwd: root,
      timeoutMs: 30000,
    })
    expect(initial[1]).toBeNull()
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
    await writeFile(join(root, "dirty.txt"), "pending work\n")
    await writeFile(join(root, "untracked.txt"), "new file\n")
    const prepared = await ChecklistWorkspace.prepare(
      root,
      join(root, ".spec", "checklist", "RUN-1"),
      "RUN-1",
    )
    expect(prepared[1]).toBeNull()
    const workspace = prepared[0]
    if (workspace === null) throw new Error("workspace missing")

    expect(await Bun.file(join(workspace.worktree, "dirty.txt")).text()).toBe("pending work\n")
    expect(await Bun.file(join(workspace.worktree, "untracked.txt")).text()).toBe("new file\n")
    expect(workspace.worktree).toBe(
      join(root, ".spec", "checklist", "worktrees", "RUN-1", "worktree"),
    )
    const item = ChecklistCatalog.parse(markdown)[0]
    if (item === undefined) throw new Error("item missing")
    expect((await workspace.markChecked(item))[1]).toBeNull()
    const committed = await workspace.commit("checklist: test item")
    expect(committed[1]).toBeNull()
    expect(committed[0]).not.toBe(workspace.baseCommit)
    expect(await Bun.file(join(workspace.worktree, "CHECKLIST.md")).text()).toContain(
      "- [x] First item",
    )
    await mkdir(join(workspace.worktree, "docs", "design-decisions"), { recursive: true })
    await writeFile(
      join(workspace.worktree, "docs", "design-decisions", "0099-test.md"),
      "# 0099 — Test decision\n",
    )
    const policy = await workspace.gate()
    expect(policy[1]).toBeNull()
    expect(policy[0]?.passed).toBe(false)
    expect(policy[0]?.failures.join(" ")).toContain("may not add or modify decision records")
    await workspace.close()
  }, 30000)

  test("excludes linked module symlinks from changes, progress, resets, and commits", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-linked-modules-"))
    await writeFile(join(root, "package.json"), `${JSON.stringify({ name: "fixture" })}\n`)
    await writeFile(join(root, ".gitignore"), "node_modules/\n")
    await writeFile(join(root, "CHECKLIST.md"), markdown)
    await mkdir(join(root, "node_modules"), { recursive: true })
    await writeFile(join(root, "node_modules", "ignored.txt"), "ignored\n")
    await mkdir(join(root, "plugin", "opencode", "node_modules"), { recursive: true })
    await writeFile(join(root, "plugin", "opencode", "node_modules", "ignored.txt"), "ignored\n")
    await ChildProcess.run(["git", "init", "--quiet"], { cwd: root, timeoutMs: 30000 })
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
    const prepared = await ChecklistWorkspace.prepare(
      root,
      join(root, ".spec", "checklist", "RUN-LINK"),
      "RUN-LINK",
    )
    expect(prepared[1]).toBeNull()
    const workspace = prepared[0]
    if (workspace === null) throw new Error("workspace missing")

    expect((await workspace.changedPaths())[0]).toEqual([])
    expect((await workspace.progressSignature())[1]).toBeNull()
    const item = ChecklistCatalog.parse(markdown)[0]
    if (item === undefined) throw new Error("item missing")
    expect((await workspace.markChecked(item))[1]).toBeNull()
    const committed = await workspace.commit("checklist: test item")
    expect(committed[1]).toBeNull()
    const tree = await ChildProcess.run(["git", "ls-tree", "-r", "--name-only", "HEAD"], {
      cwd: workspace.worktree,
      timeoutMs: 30000,
    })
    expect(tree[0]?.stdout).not.toContain("node_modules")
    expect(tree[0]?.stdout).toContain("CHECKLIST.md")
    expect((await lstat(join(workspace.worktree, "node_modules"))).isSymbolicLink()).toBe(true)
    expect(
      (
        await lstat(join(workspace.worktree, "plugin", "opencode", "node_modules"))
      ).isSymbolicLink(),
    ).toBe(true)
    expect((await workspace.reset())[1]).toBeNull()
    expect((await lstat(join(workspace.worktree, "node_modules"))).isSymbolicLink()).toBe(true)
    expect(
      (
        await lstat(join(workspace.worktree, "plugin", "opencode", "node_modules"))
      ).isSymbolicLink(),
    ).toBe(true)
    await workspace.close()
  }, 30000)
})
