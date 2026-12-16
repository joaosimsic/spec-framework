import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureScenarioValidator } from "./capture-scenario-validator"
import { RuntimeSandboxExecutionController } from "./sandbox-execution"
import { RuntimeSandboxPolicyChecker } from "./sandbox-policy"
import { RuntimeSandboxReadiness } from "./sandbox-readiness"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxBackend,
  type RuntimeSandboxExecution,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
} from "./sandbox-types"

export class RuntimeSandboxRunner {
  private readonly scenarios = new RuntimeCaptureScenarioValidator()
  private readonly readiness = new RuntimeSandboxReadiness()

  constructor(private readonly backend: RuntimeSandboxBackend) {}

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxExecution, RuntimeSandboxFailure>> {
    const scenario = this.scenarios.structure(request.scenario)
    if (scenario[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.invalid(scenario[1]))
    }
    const capabilities = await this.backend.probe()
    if (capabilities[1] !== null) return fail(capabilities[1])
    const policy = RuntimeSandboxPolicyChecker.check(scenario[0], capabilities[0])
    if (policy[1] !== null) return fail(policy[1])
    const environment = RuntimeSandboxPolicyChecker.environment(
      scenario[0].env_allowlist,
      request.environment,
    )
    const started = await this.backend.start({
      scenario: scenario[0],
      repositoryRoot: request.repositoryRoot,
      environment,
    })
    if (started[1] !== null) return fail(started[1])
    const execution = new RuntimeSandboxExecutionController(scenario[0], started[0])
    execution.backend = capabilities[0].backend
    const ready = await this.readiness.wait(started[0], scenario[0].readiness)
    if (ready[1] !== null) {
      await execution.stop()
      return fail(ready[1])
    }

    return ok(execution)
  }
}
