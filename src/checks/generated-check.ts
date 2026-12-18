import { fail, ok, type Result } from "../core/result"
import { SpecFrameworkConfigLoader } from "../config"
import {
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeScenarioConfig,
} from "../runtime"
import { GeneratedSpecValidator, type GeneratedSpec } from "../spec"
import { RuntimeBindingCheck } from "./runtime-binding-check"
import { CheckRunner, type CheckExecution } from "./runner"

export interface GeneratedCheckResult {
  errors: number
  warnings: number
  findings: string[]
  warningFindings: string[]
  output: string[]
  executions: CheckExecution[]
}

export class GeneratedCheck {
  async run(root: string, spec: GeneratedSpec): Promise<Result<GeneratedCheckResult, string>> {
    const findings: string[] = []
    const validator = new GeneratedSpecValidator()
    const [validated, validationError] = validator.check(spec)
    if (validationError !== null) findings.push(validationError)
    if (validated !== null) {
      const [, referenceError] = validator.checkReferences(validated)
      if (referenceError !== null) findings.push(referenceError)
    }
    const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
    if (configError !== null || config === null) return fail(configError ?? "config unavailable")
    const bindingFindings = await this.runtimeBindings(root, spec, config.runtime.scenarios)
    findings.push(...bindingFindings.errors)
    const [checks, checkError] = await new CheckRunner().run(root, config.checks)
    if (checkError !== null || checks === null) return fail(checkError ?? "checks unavailable")
    for (const record of checks.records) {
      if (record.result === "failed") findings.push(`${record.title}: failed`)
    }
    findings.push(...checks.output.filter((line) => line.includes(": failed")))

    return ok({
      errors: findings.length,
      warnings: bindingFindings.warnings.length,
      findings,
      warningFindings: bindingFindings.warnings,
      output: checks.output,
      executions: checks.executions,
    })
  }

  private async runtimeBindings(
    root: string,
    spec: GeneratedSpec,
    scenarios: RuntimeScenarioConfig[],
  ) {
    const captureScenarios = new Map<string, RuntimeCaptureScenario>()
    for (const scenario of scenarios) {
      if (!("coverage" in scenario)) captureScenarios.set(scenario.id, scenario)
    }
    const current = {
      commit: spec.snapshot.commit,
      snapshot_id: spec.snapshot.id,
      analyzer_version: spec.snapshot.analyzer_version,
    }

    return new RuntimeBindingCheck(new RuntimeCaptureStore(root), captureScenarios, current).run()
  }
}
