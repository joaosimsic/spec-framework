import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ok, type Result } from "../src/core/result"
import { RefinementGateRunner } from "../src/refinement/gates"
import { ChildProcess } from "../src/refinement/process"
import type { ToolCheckpoint, ToolWorkspace } from "../src/refinement/types"

class OutOfScopeWorkspace implements ToolWorkspace {
  constructor(
    readonly path: string,
    readonly baseCommit: string,
  ) {}

  async checkpoint(label: string): Promise<Result<ToolCheckpoint, string>> {
    return ok({ path: join(this.path, `${label}.patch`), label })
  }

  async revert(): Promise<Result<void, string>> {
    return ok(undefined)
  }

  async diff(): Promise<Result<string, string>> {
    return ok("")
  }

  async changedPaths(): Promise<Result<string[], string>> {
    return ok(["outside/file.ts"])
  }

  async close(): Promise<Result<void, string>> {
    return ok(undefined)
  }
}

async function repository(): Promise<string> {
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
  if (head === null || head.exitCode !== 0) throw new Error("base commit unavailable")

  return root
}

describe("refinement gate", () => {
  test("stops before commands when the path guard fails", async () => {
    const root = await repository()
    const [head] = await ChildProcess.run(["git", "rev-parse", "HEAD"], {
      cwd: root,
      timeoutMs: 30000,
    })
    if (head === null) throw new Error("commit unavailable")
    const workspace = new OutOfScopeWorkspace(root, head.stdout.trim())
    const [report, error] = await new RefinementGateRunner().run({
      workspace,
      subjectRoot: root,
      iterationDirectory: join(root, "iteration"),
    })

    expect(error).toBeNull()
    expect(report?.passed).toBe(false)
    expect(report?.commands).toEqual([])
    expect(report?.failures.join("; ")).toContain("outside the refinement scope")
  }, 30000)
})
