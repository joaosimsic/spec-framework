import { SpecFrameworkConfigLoader } from "../config"
import { fail, ok, type Result } from "../core/result"
import type { RuntimeCaptureScenario } from "../runtime"
import { CaptureLaunchFailureFactory, type CaptureLaunchFailure } from "./capture-launch-types"

export class WorkbenchCaptureScenarios {
  constructor(private readonly repositoryRoot: string) {}

  async list(): Promise<Result<RuntimeCaptureScenario[], CaptureLaunchFailure>> {
    const loaded = await new SpecFrameworkConfigLoader(this.repositoryRoot).load()
    if (loaded[1] !== null || loaded[0] === null) {
      return fail(
        CaptureLaunchFailureFactory.invalid(
          loaded[1] ?? "spec-framework.json configuration is unavailable",
        ),
      )
    }
    return ok(
      loaded[0].runtime.scenarios.filter(
        (scenario): scenario is RuntimeCaptureScenario => !("coverage" in scenario),
      ),
    )
  }

  async find(scenarioId: string): Promise<Result<RuntimeCaptureScenario, CaptureLaunchFailure>> {
    const listed = await this.list()
    if (listed[1] !== null) return fail(listed[1])
    const found = listed[0].find((scenario) => scenario.id === scenarioId)
    if (found === undefined) {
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
