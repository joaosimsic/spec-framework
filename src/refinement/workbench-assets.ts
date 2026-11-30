import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import { ChildProcess } from "./process"
import type { WorkbenchAssetManager, WorkbenchAssetsView } from "./types"

export class WorkbenchAssets implements WorkbenchAssetManager {
  private readonly root: string
  private readonly directory: string

  constructor(root = join(import.meta.dir, "..", "..")) {
    this.root = root
    this.directory = join(root, "src", "workbench", "web", "dist")
  }

  directoryPath(): string {
    return this.directory
  }

  async check(): Promise<Result<WorkbenchAssetsView, string>> {
    const entry = join(this.directory, "index.html")
    const [ready, error] = await attemptAsync(() => Bun.file(entry).exists())
    if (error !== null) return fail(`cannot read workbench assets: ${error}`)

    return ok({ ready, built: false, directory: this.directory, entry })
  }

  async ensure(): Promise<Result<WorkbenchAssetsView, string>> {
    const checked = await this.check()
    if (checked[1] !== null || checked[0] === null)
      return fail(checked[1] ?? "workbench assets are unavailable")
    if (checked[0].ready) return checked
    if (Bun.which("bun") === null) {
      return fail("bun is required to build the workbench assets")
    }
    const built = await ChildProcess.run(["bun", "run", "build:workbench"], {
      cwd: this.root,
      timeoutMs: 300000,
    })
    if (built[1] !== null || built[0] === null) {
      return fail(`cannot build workbench assets: ${built[1] ?? "build did not run"}`)
    }
    if (built[0].exitCode !== 0) {
      const output = `${built[0].stdout}${built[0].stderr}`.trim().slice(-2000)
      return fail(
        `workbench build exited ${built[0].exitCode}${output === "" ? "" : `: ${output}`}`,
      )
    }
    const verified = await this.check()
    if (verified[1] !== null || verified[0] === null)
      return fail(verified[1] ?? "workbench assets are unavailable")
    if (!verified[0].ready) {
      return fail("workbench build finished without producing src/workbench/web/dist/index.html")
    }

    return ok({ ...verified[0], built: true })
  }
}
