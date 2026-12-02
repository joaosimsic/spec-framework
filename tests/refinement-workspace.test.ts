import { describe, expect, test } from "bun:test"
import { lstat, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GitToolWorkspaceFactory } from "../src/refinement/git-workspace"
import { WorktreeEditor } from "../src/refinement/worktree-editor"
import { ChildProcess } from "../src/refinement/process"

async function git(args: string[], cwd: string): Promise<void> {
  const [result] = await ChildProcess.run(["git", ...args], { cwd, timeoutMs: 30000 })
  if (result === null || result.exitCode !== 0) throw new Error(result?.stderr ?? "git failed")
}

describe("refinement tool workspace", () => {
  test("isolates, promotes, and discards candidate revisions", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-workspace-"))
    await git(["init", "--quiet"], root)
    await writeFile(join(root, "source.ts"), "const value = 1\n")
    await git(["add", "-A"], root)
    await git(
      ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-m", "base"],
      root,
    )
    const runDirectory = join(root, ".spec-run")
    const [workspace, workspaceError] = await new GitToolWorkspaceFactory(root).create(runDirectory)
    expect(workspaceError).toBeNull()
    if (workspace === null) throw new Error("workspace unavailable")

    const [candidate, candidateError] = await workspace.createCandidate("revision-001")
    expect(candidateError).toBeNull()
    if (candidate === null) throw new Error("candidate unavailable")
    await writeFile(join(candidate.path, "source.ts"), "const value = 2\n")
    const [committed, commitError] = await candidate.commit("candidate one")
    expect(commitError).toBeNull()
    expect(committed).not.toBeNull()
    const candidateDiff = await candidate.diff()
    expect(candidateDiff[1]).toBeNull()
    expect(candidateDiff[0]).toContain("const value = 2")
    expect(await readFile(join(workspace.path, "source.ts"), "utf8")).toBe("const value = 1\n")

    const [promoted, promoteError] = await workspace.promote(candidate)
    expect(promoteError).toBeNull()
    expect(promoted).toBe(true)
    expect(await readFile(join(workspace.path, "source.ts"), "utf8")).toBe("const value = 2\n")
    const accepted = await workspace.acceptedDiff()
    expect(accepted[1]).toBeNull()
    expect(accepted[0]).toContain("const value = 2")

    const [discarded, discardError] = await workspace.createCandidate("revision-002")
    expect(discardError).toBeNull()
    if (discarded === null) throw new Error("discarded candidate unavailable")
    await writeFile(join(discarded.path, "source.ts"), "const value = 3\n")
    await discarded.commit("candidate two")
    const [removed, removeError] = await workspace.discard(discarded)
    expect(removeError).toBeNull()
    expect(removed).toBe(true)
    expect(await readFile(join(workspace.path, "source.ts"), "utf8")).toBe("const value = 2\n")
    await workspace.close()
  }, 30000)

  test("links root and workspace dependencies into the snapshot", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-workspace-"))
    await git(["init", "--quiet"], root)
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ name: "workspace", private: true, workspaces: ["packages/app"] }),
    )
    await mkdir(join(root, "node_modules"), { recursive: true })
    await mkdir(join(root, "packages", "app", "node_modules"), { recursive: true })
    await git(["add", "-A"], root)
    await git(
      ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-m", "base"],
      root,
    )
    const [workspace, workspaceError] = await new GitToolWorkspaceFactory(root).create(
      join(root, ".spec-run"),
    )
    expect(workspaceError).toBeNull()
    if (workspace === null) throw new Error("workspace unavailable")
    expect((await lstat(join(workspace.path, "node_modules"))).isSymbolicLink()).toBe(true)
    expect(
      (await lstat(join(workspace.path, "packages", "app", "node_modules"))).isSymbolicLink(),
    ).toBe(true)
    await workspace.close()
  }, 30000)
})

describe("refinement worktree editor", () => {
  test("rejects out-of-scope files and commands", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-workspace-"))
    await git(["init", "--quiet"], root)
    await git(
      [
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-m",
        "base",
      ],
      root,
    )
    await writeFile(join(root, "source.ts"), "const value = 1\n")
    await Bun.write(join(root, "tests", "existing.test.ts"), "test\n")
    await git(["add", "-A"], root)
    await git(
      ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-m", "source"],
      root,
    )
    const runDirectory = join(root, ".spec-run")
    const [workspace, workspaceError] = await new GitToolWorkspaceFactory(root).create(runDirectory)
    expect(workspaceError).toBeNull()
    if (workspace === null) throw new Error("workspace unavailable")
    const [editor, editorError] = await WorktreeEditor.create(workspace)
    expect(editorError).toBeNull()
    if (editor === null) throw new Error("editor unavailable")

    expect((await editor.write("src/analysis/ok.ts", "export const value = 1\n"))[1]).toBeNull()
    expect((await editor.write("spec/generated/spec.gen.json", "{}"))[1]).not.toBeNull()
    expect((await editor.write("tests/existing.test.ts", "changed\n"))[1]).not.toBeNull()
    expect((await editor.write("tests/new.test.ts", "new\n"))[1]).toBeNull()
    expect((await editor.read("../outside.ts"))[1]).not.toBeNull()
    expect((await editor.bash(["rm", "-rf", "."]))[1]).not.toBeNull()
    expect((await editor.bash(["git", "diff", "--output=/tmp/patch"]))[1]).not.toBeNull()
    expect((await editor.bash(["git", "show", "--ext-diff", "HEAD"]))[1]).not.toBeNull()
    expect((await editor.bash(["rg", "--pre=echo", "value", "."]))[1]).not.toBeNull()
    expect((await editor.bash(["rg", "--pre-glob=*.ts", "value", "."]))[1]).not.toBeNull()
    expect((await editor.bash(["bun", "run", "typecheck"]))[1]).toBeNull()
    await workspace.close()
  }, 30000)
})
