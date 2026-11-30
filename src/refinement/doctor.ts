import { join } from "node:path"
import { attemptAsync, ok, type Result } from "../core/result"
import { ChromeViewCapture } from "./chrome-view-capture"
import type { RefinementDoctorCheck, RefinementDoctorView, WorkbenchAssetManager } from "./types"
import { WorkbenchAssets } from "./workbench-assets"

export interface DoctorDependencies {
  executable?: (name: string) => string | null
  assets?: WorkbenchAssetManager
}

export class RefinementDoctor {
  private readonly executable: (name: string) => string | null
  private readonly assets: WorkbenchAssetManager
  private readonly baseDirectory: string

  constructor(baseDirectory: string, dependencies: DoctorDependencies = {}) {
    this.baseDirectory = baseDirectory
    this.executable = dependencies.executable ?? ((name) => Bun.which(name))
    this.assets = dependencies.assets ?? new WorkbenchAssets(baseDirectory)
  }

  async check(): Promise<Result<RefinementDoctorView, string>> {
    const checks: RefinementDoctorCheck[] = []
    for (const name of ["bun", "git", "opencode"]) {
      const path = this.executable(name)
      checks.push({
        name,
        ok: path !== null,
        detail: path ?? `${name} is not installed or not on PATH`,
      })
    }
    const chrome = ChromeViewCapture.executable()
    checks.push({
      name: "chrome",
      ok: chrome !== null,
      detail: chrome ?? "Chrome/Chromium is not installed or not on PATH",
    })
    const assets = await this.assets.check()
    checks.push({
      name: "assets",
      ok: assets[1] === null && assets[0]?.ready === true,
      detail:
        assets[1] !== null
          ? assets[1]
          : assets[0]?.ready === true
            ? assets[0].entry
            : `${assets[0]?.entry ?? "workbench assets"} is missing`,
    })
    const pluginPath = join(this.baseDirectory, ".opencode", "plugins", "spec", "index.ts")
    const [plugin] = await attemptAsync(() => Bun.file(pluginPath).exists())
    checks.push({
      name: "plugin",
      ok: plugin === true,
      detail:
        plugin === true
          ? pluginPath
          : `${pluginPath} is missing; load the spec-framework opencode plugin`,
    })

    return ok({ ready: checks.every((check) => check.ok), checks })
  }
}
