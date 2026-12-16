import { SpecFrameworkConfigLoader } from "../config"
import { fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "../runtime"
import { CaptureLaunchFailureFactory, type CaptureLaunchFailure } from "./capture-launch-types"

export class WorkbenchCaptureScenarios {
  constructor(private readonly repositoryRoot: string) {}

  async find(scenarioId: string): Promise<Result<RuntimeCaptureScenario, CaptureLaunchFailure>> {
    const loaded = await new SpecFrameworkConfigLoader(this.repositoryRoot).load()
    if (loaded[1] !== null || loaded[0] === null) {
      return fail(
        CaptureLaunchFailureFactory.invalid(
          loaded[1] ?? "spec-framework.json configuration is unavailable",
        ),
      )
    }
    const found = loaded[0].runtime.scenarios.find(
      (scenario) => scenario.id === scenarioId && "kind" in scenario,
    )
    if (found === undefined || !("kind" in found)) {
      return fail(
        CaptureLaunchFailureFactory.notFound(`runtime capture scenario not found: ${scenarioId}`),
      )
    }
    return ok(found)
  }

  async optional(scenarioId: string): Promise<RuntimeCaptureScenario | null> {
    const scenario = await this.find(scenarioId)
    if (scenario[1] !== null) return null
    return scenario[0]
  }
}
