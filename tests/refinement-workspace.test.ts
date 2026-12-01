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
  test("restores a checkpoint after a failed iteration", async () => {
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
    await git(["add", "-A"], root)
    await git(
      ["-c", "user.name=test", "-c", "user.email=test@example.invalid", "commit", "-m", "source"],
      root,
    )
    const runDirectory = join(root, ".spec-run")
    const [workspace, workspaceError] = await new GitToolWorkspaceFactory(root).create(runDirectory)

    expect(workspaceError).toBeNull()
    if (workspace === null) throw new Error("workspace unavailable")
    await writeFile(join(workspace.path, "source.ts"), "const value = 2\n")
    await writeFile(join(workspace.path, "new.ts"), "export const added = true\n")
    const [checkpoint, checkpointError] = await workspace.checkpoint("iteration-1", runDirectory)
    expect(checkpointError).toBeNull()
    if (checkpoint === null) throw new Error("checkpoint unavailable")
    await writeFile(join(workspace.path, "source.ts"), "const value = 3\n")
    const [reverted, revertError] = await workspace.revert(checkpoint)
    expect(revertError).toBeNull()
    expect(reverted).toBeUndefined()
    expect(await readFile(join(workspace.path, "source.ts"), "utf8")).toBe("const value = 2\n")
    expect(await readFile(join(workspace.path, "new.ts"), "utf8")).toBe(
      "export const added = true\n",
    )
    const [changed, changedError] = await workspace.changedPaths()
    expect(changedError).toBeNull()
    expect(changed).toContain("source.ts")
    expect(changed).toContain("new.ts")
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
