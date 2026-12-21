import { describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { attemptAsync } from "../src/core/result"
import {
  ChecklistCatalog,
  ChecklistDriver,
  ChecklistRoleProcesses,
  ChecklistRunHost,
  ChecklistRunInspector,
  ChecklistRunStore,
  ChecklistWorkspace,
  CliRoleHost,
  type ChecklistRunState,
} from "../src/checklist"
import { CHECKLIST_ROLE_MODEL } from "../src/checklist/cli-role-host"
import { ChildProcess } from "../src/refinement/process"
import { ChecklistTerminalView } from "../src/checklist/terminal-view"
import { WorkbenchServer } from "../src/workbench"

const fakeOpencode = `#!/usr/bin/env bun
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

const args = process.argv.slice(2)
const agentIndex = args.indexOf("--agent")
const agent = agentIndex >= 0 ? args[agentIndex + 1] ?? "" : ""
const prompt = args[args.length - 1] ?? ""
const directoryMatch = /run_directory\\s+([^,\\s]+)/.exec(prompt)
const runDirectory = directoryMatch?.[1] ?? ""
const shortAgent = agent.replace("spec-checklist-", "")
const scenarioPath = join(runDirectory, "scenario.json")
const counterPath = join(runDirectory, "fake-counters.json")
const promptsPath = join(runDirectory, "fake-prompts.jsonl")
const scenarioText = await readFile(scenarioPath, "utf8").catch(() => "{}")
const scenario = JSON.parse(scenarioText)
const counterText = await readFile(counterPath, "utf8").catch(() => "{}")
const counters = JSON.parse(counterText)
const defaultActions = shortAgent === "triager"
  ? ["triage-implementable"]
  : shortAgent === "worker"
    ? ["implement"]
    : ["review-accept"]
const actions = Array.isArray(scenario[shortAgent]) ? scenario[shortAgent] : defaultActions
const index = counters[shortAgent] ?? 0
counters[shortAgent] = index + 1
await writeFile(counterPath, JSON.stringify(counters))
const action = actions[Math.min(index, actions.length - 1)]
console.log("fake opencode", shortAgent, action)
await appendFile(promptsPath, JSON.stringify({ agent: shortAgent, action, prompt }) + "\\n")

const artifactDirectory = join(runDirectory, "artifacts")
const record = async (kind, payload) => {
  await mkdir(artifactDirectory, { recursive: true })
  await writeFile(join(artifactDirectory, kind + ".json"), JSON.stringify(payload))
}
const waitForever = () => new Promise(() => {})

if (action === "crash") process.exit(1)
if (action === "hang-with-child") {
  const child = Bun.spawn(["sleep", "60"], { stdin: "ignore", stdout: "ignore", stderr: "ignore" })
  await writeFile(join(runDirectory, "fake-child.pid"), String(child.pid))
  await waitForever()
}

if (shortAgent === "triager") {
  if (action === "triage-human") {
    await record("triage", {
      version: 1,
      classification: "human_decision",
      deliverable: "Needs a decision.",
      acceptance_criteria: [],
      decisions: [],
      notes: "Needs human choice.",
    })
  } else {
    await record("triage", {
      version: 1,
      classification: "implementable",
      deliverable: "Implement item.",
      acceptance_criteria: ["gate passes"],
      decisions: [],
      notes: "Ready.",
    })
  }
  process.exit(0)
}

if (shortAgent === "worker") {
  if (action === "implement-timeout-edit") {
    await writeFile("progress.txt", "partial work\\n")
    await waitForever()
  }
  if (action === "implement-timeout-noop") await waitForever()
  if (action === "edit-crash") {
    await writeFile("partial.txt", "partial edit\\n")
    process.exit(1)
  }
  if (action === "implement-decision") {
    await mkdir("docs/design-decisions", { recursive: true })
    await writeFile("docs/design-decisions/0099-test.md", "# 0099 — Test decision\\n")
  }
  if (action === "implement") await writeFile("feature.txt", "implemented\\n")
  if (
    action === "implement" ||
    action === "implement-record-only" ||
    action === "implement-decision"
  ) {
    await record("implementation", {
      version: 1,
      summary: action === "implement" ? "Implemented." : "Continued partial work.",
      tests: ["bun test"],
      docs: [],
    })
    process.exit(0)
  }
  process.exit(1)
}

if (shortAgent === "reviewer") {
  if (action === "review-reject") {
    await record("review", {
      version: 1,
      verdict: "reject",
      defects: ["missing acceptance test"],
      summary: "Rejected.",
    })
  } else {
    await record("review", {
      version: 1,
      verdict: "accept",
      defects: [],
      summary: "Accepted.",
    })
  }
  process.exit(0)
}
process.exit(1)
`

interface FixtureOptions {
  scripts?: Record<string, string>
  files?: Record<string, string>
  gateTimeoutMs?: number
}

interface Fixture {
  root: string
  runId: string
  runDirectory: string
  store: ChecklistRunStore
  workspace: ChecklistWorkspace
  state: ChecklistRunState
  fakeOpencode: string
}

async function git(argumentsList: string[], workingDirectory: string): Promise<string> {
  const result = await ChildProcess.run(["git", ...argumentsList], {
    cwd: workingDirectory,
    timeoutMs: 30000,
  })
  if (result[1] !== null || result[0] === null || result[0].exitCode !== 0) {
    throw new Error(result[1] ?? result[0]?.stderr ?? "git command failed")
  }
  return result[0].stdout.trim()
}

async function createFixture(
  markdown: string,
  scenario: Record<string, string[]>,
  options: FixtureOptions = {},
): Promise<Fixture> {
  const root = await mkdtemp(join(tmpdir(), "checklist-runtime-"))
  const scripts = {
    "format:check": "true",
    lint: "true",
    typecheck: "true",
    test: "true",
    "build:workbench": "true",
    ...options.scripts,
  }
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "fixture", scripts }))
  await writeFile(join(root, "CHECKLIST.md"), markdown)
  await mkdir(join(root, "tests"), { recursive: true })
  await writeFile(
    join(root, "tests", "fixture.test.ts"),
    'import { expect, test } from "bun:test"\n\ntest("fixture gate", () => {\n  expect(true).toBe(true)\n})\n',
  )
  for (const [name, content] of Object.entries(options.files ?? {})) {
    await writeFile(join(root, name), content)
  }
  await git(["init", "--quiet"], root)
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
      "base",
    ],
    root,
  )
  const store = new ChecklistRunStore(root)
  const runId = store.runId()
  const runDirectory = store.runDirectory(runId)
  const prepared = await ChecklistWorkspace.prepare(root, runDirectory, runId, {
    gateTimeoutMs: options.gateTimeoutMs,
  })
  if (prepared[1] !== null || prepared[0] === null) {
    throw new Error(prepared[1] ?? "workspace failed")
  }
  const workspace = prepared[0]
  const now = new Date().toISOString()
  const state: ChecklistRunState = {
    version: 1,
    run_id: runId,
    status: "running",
    branch: workspace.branch,
    worktree: workspace.worktree,
    base_commit: workspace.baseCommit,
    checklist_path: "CHECKLIST.md",
    current: null,
    accepted: [],
    blocked: [],
    message: "started",
    started_at: now,
    updated_at: now,
  }
  await store.write(state)
  await writeFile(join(runDirectory, "scenario.json"), JSON.stringify(scenario))
  const fakePath = join(root, "fake-opencode.ts")
  await writeFile(fakePath, fakeOpencode)
  await chmod(fakePath, 0o755)
  return { root, runId, runDirectory, store, workspace, state, fakeOpencode: fakePath }
}

interface RunOptions {
  workerTimeoutMs?: number
  workspace?: ChecklistWorkspace
  executable?: string
  state?: ChecklistRunState
}

async function runFixture(fixture: Fixture, options: RunOptions = {}) {
  const processes = new ChecklistRoleProcesses(fixture.store, fixture.runId)
  const roles = new CliRoleHost({
    executable: options.executable ?? fixture.fakeOpencode,
    processes,
  })
  const driver = new ChecklistDriver(
    fixture.runId,
    fixture.store,
    options.workspace ?? fixture.workspace,
    roles,
    {
      pollIntervalMs: 1,
      infraRetryMs: 1,
      maxInfraRetryMs: 1,
      triageTimeoutMs: 2000,
      workerTimeoutMs: options.workerTimeoutMs ?? 250,
      reviewTimeoutMs: 2000,
      sleep: async () => {
        const view = await fixture.store.view(fixture.runId)
        if (view[0]?.status === "waiting") await fixture.store.requestCancel(fixture.runId)
      },
    },
  )
  const result = await driver.run(options.state ?? fixture.state)
  return { result, processes }
}

async function readPrompts(runDirectory: string) {
  const [text] = await attemptAsync(() =>
    readFile(join(runDirectory, "fake-prompts.jsonl"), "utf8"),
  )
  if (text === null) return []
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as { agent: string; action: string; prompt: string })
}

async function waitForExit(processId: number): Promise<boolean> {
  for (let check = 0; check < 40; check++) {
    const stat = await attemptAsync(() => readFile(`/proc/${processId}/stat`, "utf8"))
    if (stat[1] !== null || stat[0] === null) return true
    const closing = stat[0].lastIndexOf(")")
    const state = closing >= 0 ? stat[0].slice(closing + 2, closing + 3) : ""
    if (state === "Z" || state === "X") return true
    await Bun.sleep(25)
  }
  return false
}

describe("checklist runtime", () => {
  test("rolls over worker context on timeout, keeps partial work, and commits it", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n", {
      triager: ["triage-implementable"],
      worker: ["implement-timeout-edit", "implement-record-only"],
      reviewer: ["review-accept"],
    })
    const { result } = await runFixture(fixture)
    const state = result[0]

    expect(result[1]).toBeNull()
    expect(state?.status).toBe("finished")
    expect(state?.accepted).toHaveLength(1)
    const prompts = (await readPrompts(fixture.runDirectory)).filter(
      (entry) => entry.agent === "worker",
    )
    expect(prompts).toHaveLength(2)
    expect(prompts[0]?.action).toBe("implement-timeout-edit")
    expect(prompts[1]?.prompt).toContain("fresh worker process in context window 2")
    expect(prompts[1]?.prompt).toContain("progress.txt")
    expect(prompts[1]?.prompt).toContain("No previous conversation is available")
    const committed = await ChildProcess.run(["git", "show", `${state?.branch}:progress.txt`], {
      cwd: fixture.root,
      timeoutMs: 30000,
    })
    expect(committed[0]?.stdout).toBe("partial work\n")
    const events = await fixture.store.events(fixture.runId)
    expect(events[1]).toBeNull()
    const kinds = events[0]?.map((event) => event.kind) ?? []
    expect(kinds).toContain("item.started")
    expect(kinds).toContain("worker.window.started")
    expect(kinds).toContain("worker.window.ended")
    expect(kinds).toContain("gate.finished")
    expect(kinds).toContain("review.finished")
    expect(kinds).toContain("commit.finished")
    expect(kinds).toContain("run.finished")
    const detail = await new ChecklistRunInspector(fixture.root).detail(fixture.runId)
    expect(detail[1]).toBeNull()
    expect(detail[0]?.items[0]?.state).toBe("accepted")
    expect(detail[0]?.log_tail?.text).toContain("fake opencode reviewer")
    expect(detail[0]?.logs.some((log) => log.name.includes("worker"))).toBe(true)
    const detailValue = detail[0]
    const rendered = detailValue === null ? "" : ChecklistTerminalView.render(detailValue)
    expect(rendered).toContain("CHECKLIST FINISHED")
    expect(rendered).toContain("Feature item")
    expect(rendered).toContain("fake opencode reviewer")
  }, 30000)

  test("blocks an item after two no-progress worker windows and continues", async () => {
    const fixture = await createFixture(
      "# Checklist\n\n## 1. Part\n\n- [ ] Stalled item.\n- [ ] Next item.\n",
      {
        triager: ["triage-implementable"],
        worker: ["implement-timeout-noop", "implement-timeout-noop", "implement"],
        reviewer: ["review-accept"],
      },
    )
    const { result } = await runFixture(fixture)
    const state = result[0]

    expect(state?.accepted.map((item) => item.id)).toEqual(["1.2"])
    expect(state?.blocked).toHaveLength(1)
    expect(state?.blocked[0]?.id).toBe("1.1")
    expect(state?.blocked[0]?.reason).toContain("no file progress")
    const workerPrompts = (await readPrompts(fixture.runDirectory)).filter(
      (entry) => entry.agent === "worker",
    )
    expect(workerPrompts).toHaveLength(3)
  }, 30000)

  test("rejects automated decision-record changes at the gate and blocks after retry", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Decision item.\n", {
      triager: ["triage-implementable"],
      worker: ["implement-decision", "implement-decision"],
      reviewer: ["review-accept"],
    })
    const { result } = await runFixture(fixture)
    const state = result[0]

    expect(state?.accepted).toEqual([])
    expect(state?.blocked[0]?.reason).toContain("may not add or modify decision records")
    const prompts = await readPrompts(fixture.runDirectory)
    expect(prompts.filter((entry) => entry.agent === "worker")).toHaveLength(2)
    expect(prompts.filter((entry) => entry.agent === "reviewer")).toHaveLength(0)
  }, 30000)

  test("stop immediately records cancellation and clears active role", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n", {
      triager: ["triage-implementable"],
      worker: ["implement-timeout-noop"],
      reviewer: ["review-accept"],
    })
    const host = new ChecklistRunHost(fixture.root)
    const attached = await host.attach(fixture.runId, {
      executable: fixture.fakeOpencode,
      driver: {
        pollIntervalMs: 10,
        infraRetryMs: 10,
        maxInfraRetryMs: 10,
        triageTimeoutMs: 2000,
        workerTimeoutMs: 60000,
        reviewTimeoutMs: 2000,
      },
    })
    expect(attached[1]).toBeNull()
    const handle = attached[0]
    if (handle === null) return
    for (let poll = 0; poll < 200; poll++) {
      const active = await fixture.store.readActiveRole(fixture.runId)
      if (active[0]?.agent === "spec-checklist-worker") break
      await Bun.sleep(25)
    }
    await handle.stop()
    const stopped = await fixture.store.read(fixture.runId)
    expect(stopped[0]?.status).toBe("cancelled")
    expect(stopped[0]?.current).toBeNull()
    expect((await fixture.store.readActiveRole(fixture.runId))[0]).toBeNull()
    const events = await fixture.store.events(fixture.runId)
    expect(events[0]?.filter((event) => event.kind === "run.cancelled")).toHaveLength(1)
    await handle.completion
  }, 30000)

  test("retries a crashed worker in a fresh process without consuming an attempt", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n", {
      triager: ["triage-implementable"],
      worker: ["edit-crash", "implement-record-only"],
      reviewer: ["review-accept"],
    })
    const { result } = await runFixture(fixture)
    const state = result[0]

    expect(state?.status).toBe("finished")
    expect(state?.accepted).toHaveLength(1)
    expect(state?.blocked).toEqual([])
    const workerPrompts = (await readPrompts(fixture.runDirectory)).filter(
      (entry) => entry.agent === "worker",
    )
    expect(workerPrompts).toHaveLength(2)
    expect(workerPrompts[1]?.prompt).toContain("partial.txt")
    const committed = await ChildProcess.run(["git", "show", `${state?.branch}:partial.txt`], {
      cwd: fixture.root,
      timeoutMs: 30000,
    })
    expect(committed[0]?.stdout).toBe("partial edit\n")
  }, 30000)

  test("resumes an interrupted implementation in a reopened workspace without resetting partial work", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n", {
      triager: ["triage-implementable"],
      worker: ["implement-record-only"],
      reviewer: ["review-accept"],
    })
    const markdownText = await readFile(join(fixture.workspace.worktree, "CHECKLIST.md"), "utf8")
    const item = ChecklistCatalog.parse(markdownText)[0]
    if (item === undefined) throw new Error("fixture item missing")
    const now = new Date().toISOString()
    const state: ChecklistRunState = {
      ...fixture.state,
      current: {
        id: item.id,
        title: item.text,
        hash: item.hash,
        attempt: 1,
        phase: "implement",
        defects: ["earlier reviewer defect"],
        worker_windows: 1,
        worker_stalls: 0,
        progress_signature: null,
      },
    }
    await fixture.store.recordArtifact(fixture.runId, "triage", {
      version: 1,
      classification: "implementable",
      deliverable: "Implement item.",
      acceptance_criteria: ["gate passes"],
      decisions: [],
      notes: "Ready.",
    })
    await writeFile(join(fixture.workspace.worktree, "partial.txt"), "partial edit\n")
    await fixture.store.write({ ...state, updated_at: now })
    const reopened = await ChecklistWorkspace.open(fixture.root, state)
    expect(reopened[1]).toBeNull()
    const { result } = await runFixture(fixture, {
      workspace: reopened[0] ?? fixture.workspace,
      state,
    })

    expect(result[0]?.status).toBe("finished")
    expect(result[0]?.accepted).toHaveLength(1)
    const workerPrompts = (await readPrompts(fixture.runDirectory)).filter(
      (entry) => entry.agent === "worker",
    )
    expect(workerPrompts).toHaveLength(1)
    expect(workerPrompts[0]?.prompt).toContain("partial.txt")
    expect(workerPrompts[0]?.prompt).toContain("earlier reviewer defect")
    const committed = await ChildProcess.run(["git", "show", `${result[0]?.branch}:partial.txt`], {
      cwd: fixture.root,
      timeoutMs: 30000,
    })
    expect(committed[0]?.stdout).toBe("partial edit\n")
  }, 30000)

  test("adopts an accepted commit left on the branch before state was recorded", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n", {
      triager: [],
      worker: [],
      reviewer: [],
    })
    const markdownText = await readFile(join(fixture.workspace.worktree, "CHECKLIST.md"), "utf8")
    const item = ChecklistCatalog.parse(markdownText)[0]
    if (item === undefined) throw new Error("fixture item missing")
    const state: ChecklistRunState = {
      ...fixture.state,
      current: {
        id: item.id,
        title: item.text,
        hash: item.hash,
        attempt: 1,
        phase: "commit",
        defects: [],
        worker_windows: 0,
        worker_stalls: 0,
        progress_signature: null,
      },
    }
    await fixture.workspace.markChecked(item)
    const committed = await fixture.workspace.commit(`checklist: ${item.id} ${item.text}`)
    if (committed[1] !== null || committed[0] === null) throw new Error("fixture commit failed")
    await fixture.store.write(state)
    const reopened = await ChecklistWorkspace.open(fixture.root, state)
    expect(reopened[1]).toBeNull()
    const { result } = await runFixture(fixture, {
      workspace: reopened[0] ?? fixture.workspace,
      state,
    })

    expect(result[0]?.status).toBe("finished")
    expect(result[0]?.accepted).toEqual([{ id: item.id, title: item.text, commit: committed[0] }])
    expect(await readPrompts(fixture.runDirectory)).toEqual([])
  }, 30000)

  test("kills a hung role process group on timeout and clears its active process record", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-host-"))
    const store = new ChecklistRunStore(root)
    const runId = "CHECK-cli-hang"
    const runDirectory = store.runDirectory(runId)
    await mkdir(runDirectory, { recursive: true })
    await writeFile(
      join(runDirectory, "scenario.json"),
      JSON.stringify({ worker: ["hang-with-child"] }),
    )
    const executable = join(root, "fake-opencode.ts")
    await writeFile(executable, fakeOpencode)
    await chmod(executable, 0o755)
    const processes = new ChecklistRoleProcesses(store, runId)
    const host = new CliRoleHost({ executable, processes })
    const result = await host.run({
      agent: "spec-checklist-worker",
      prompt: `run_directory ${runDirectory}, kind implementation`,
      worktree: root,
      title: "hang test",
      timeoutMs: 300,
    })

    expect(result[1]).toBeNull()
    expect(result[0]?.timedOut).toBe(true)
    const childProcessId = Number(
      (await readFile(join(runDirectory, "fake-child.pid"), "utf8")).trim(),
    )
    expect(await waitForExit(childProcessId)).toBe(true)
    expect((await store.readActiveRole(runId))[0]).toBeNull()
  }, 30000)

  test("reports an unavailable executable as an infrastructure failure", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-missing-"))
    const store = new ChecklistRunStore(root)
    const runId = "CHECK-cli-missing"
    const processes = new ChecklistRoleProcesses(store, runId)
    const host = new CliRoleHost({
      executable: join(root, "missing-opencode"),
      processes,
    })
    const result = await host.run({
      agent: "spec-checklist-triager",
      prompt: "triage",
      worktree: root,
      title: "missing test",
      timeoutMs: 500,
    })

    expect(result[1]).toContain("infra:")
    expect((await store.readActiveRole(runId))[0]).toBeNull()
  })

  test("pins every role to the checklist model", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-model-"))
    const argsPath = join(root, "args.json")
    const executable = join(root, "fake-opencode.ts")
    await writeFile(
      executable,
      `#!/usr/bin/env bun\nawait Bun.write(${JSON.stringify(argsPath)}, JSON.stringify(process.argv.slice(2)))\n`,
    )
    await chmod(executable, 0o755)
    const host = new CliRoleHost({ executable })
    const result = await host.run({
      agent: "spec-checklist-triager",
      prompt: "triage",
      worktree: root,
      title: "model test",
      timeoutMs: 5000,
    })

    expect(result[1]).toBeNull()
    const args = JSON.parse(await readFile(argsPath, "utf8")) as string[]
    expect(args[args.indexOf("--model") + 1]).toBe(CHECKLIST_ROLE_MODEL)
    expect(CHECKLIST_ROLE_MODEL).toBe("opencode-go/deepseek-v4.1-flash#max")
  }, 30000)

  test("kills an orphaned role process group left by a dead supervisor", async () => {
    const root = await mkdtemp(join(tmpdir(), "checklist-orphan-"))
    const store = new ChecklistRunStore(root)
    const runId = "CHECK-orphan"
    const child = Bun.spawn(["setsid", "sleep", "60"], {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    })
    await store.writeActiveRole(runId, {
      pid: child.pid,
      pgid: child.pid,
      agent: "spec-checklist-worker",
      started_at: new Date().toISOString(),
    })
    const processes = new ChecklistRoleProcesses(store, runId)
    await processes.stopStale()

    expect(await waitForExit(child.pid)).toBe(true)
    expect((await store.readActiveRole(runId))[0]).toBeNull()
  })

  test("serves attached checklist runs, live details, and SSE updates from the workbench", async () => {
    const fixture = await createFixture("# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n", {})
    const server = new WorkbenchServer({
      target: fixture.root,
      port: 0,
      token: "checklist-token",
      assetDirectory: join(fixture.root, "missing-assets"),
      checklistHostOptions: {
        executable: fixture.fakeOpencode,
        driver: {
          pollIntervalMs: 10,
          infraRetryMs: 10,
          maxInfraRetryMs: 10,
          triageTimeoutMs: 2000,
          workerTimeoutMs: 1000,
          reviewTimeoutMs: 2000,
        },
      },
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    try {
      const startResponse = await fetch(`${handle.url}/api/v1/checklist/runs`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-csrf-token": "checklist-token",
          origin: handle.url,
        },
        body: "{}",
      })
      expect(startResponse.status).toBe(201)
      const started = (await startResponse.json()) as {
        data: { run: { run_id: string; status: string } }
      }
      const runId = started.data.run.run_id
      interface DetailBody {
        data: {
          run: { run_id: string; status: string; accepted: Array<{ id: string }> }
          events: Array<{ kind: string }>
          log_tail: { name: string; text: string } | null
        }
      }
      let detail: DetailBody | null = null
      for (let poll = 0; poll < 120; poll++) {
        const response = await fetch(`${handle.url}/api/v1/checklist/runs/${runId}`)
        detail = (await response.json()) as DetailBody
        if (detail.data.run.status === "finished") break
        await Bun.sleep(50)
      }
      expect(detail?.data.run.status).toBe("finished")
      expect(detail?.data.run.accepted.map((item) => item.id)).toEqual(["1.1"])
      expect(detail?.data.events.map((event) => event.kind)).toContain("run.started")
      expect(detail?.data.events.map((event) => event.kind)).toContain("commit.finished")
      expect(detail?.data.log_tail?.text).toContain("fake opencode reviewer")

      const runsResponse = await fetch(`${handle.url}/api/v1/checklist/runs`)
      const runsBody = (await runsResponse.json()) as {
        data: Array<{ run_id: string }>
      }
      expect(runsBody.data.some((run) => run.run_id === runId)).toBe(true)

      const attachResponse = await fetch(
        `${handle.url}/api/v1/checklist/runs/${fixture.runId}/attach`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-csrf-token": "checklist-token",
            origin: handle.url,
          },
          body: "{}",
        },
      )
      expect(attachResponse.status).toBe(200)
      const attached = (await attachResponse.json()) as DetailBody
      expect(attached.data.run.run_id).toBe(fixture.runId)
      let attachedStatus = attached.data.run.status
      for (let poll = 0; poll < 120; poll++) {
        const response = await fetch(`${handle.url}/api/v1/checklist/runs/${fixture.runId}`)
        const attachedDetail = (await response.json()) as DetailBody
        attachedStatus = attachedDetail.data.run.status
        if (attachedStatus === "finished") break
        await Bun.sleep(50)
      }
      expect(attachedStatus).toBe("finished")

      const stream = await fetch(`${handle.url}/api/v1/checklist/runs/${runId}/events`)
      expect(stream.headers.get("content-type")).toContain("text/event-stream")
      const reader = stream.body?.getReader()
      const first = await reader?.read()
      expect(new TextDecoder().decode(first?.value)).toContain('"run_id"')
      await reader?.cancel()
    } finally {
      handle.close()
    }
  }, 30000)

  test("times out a hung gate command and kills its process group", async () => {
    const fixture = await createFixture(
      "# Checklist\n\n## 1. Part\n\n- [ ] Feature item.\n",
      {},
      {
        scripts: { "format:check": "bun hang-gate.ts" },
        files: {
          "hang-gate.ts": [
            'import { writeFile } from "node:fs/promises"',
            'const child = Bun.spawn(["sleep", "60"], { stdin: "ignore", stdout: "ignore", stderr: "ignore" })',
            'await writeFile("gate-child.pid", String(child.pid))',
            "await child.exited",
          ].join("\n"),
        },
        gateTimeoutMs: 400,
      },
    )
    const gate = await fixture.workspace.gate()

    expect(gate[1]).toContain("infra: gate format did not complete")
    expect(gate[1]).toContain("timed out")
    const childProcessId = Number(
      (await readFile(join(fixture.workspace.worktree, "gate-child.pid"), "utf8")).trim(),
    )
    expect(await waitForExit(childProcessId)).toBe(true)
    await fixture.workspace.close()
  }, 30000)
})
