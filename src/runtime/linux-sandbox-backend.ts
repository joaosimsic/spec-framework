import { attempt, fail, ok, type Result } from "../core/result"
import { RuntimeCaptureScenarioValidator } from "./capture-scenario-validator"
import { LinuxSandboxCommandFactory } from "./linux-sandbox-command"
import { LinuxSandboxNetworkPlan } from "./linux-sandbox-network"
import { LinuxSandboxProcess } from "./linux-sandbox-process"
import { LinuxSandboxToolchainLoader } from "./linux-sandbox-toolchain"
import { LinuxSandboxWorkspace } from "./linux-sandbox-workspace"
import { RuntimeSandboxPolicyChecker } from "./sandbox-policy"
import {
  RuntimeSandboxFailureFactory,
  type RuntimeSandboxBackend,
  type RuntimeSandboxCapabilities,
  type RuntimeSandboxFailure,
  type RuntimeSandboxLaunchRequest,
  type RuntimeSandboxProcess,
} from "./sandbox-types"

export class LinuxBubblewrapSandboxBackend implements RuntimeSandboxBackend {
  private readonly scenarios = new RuntimeCaptureScenarioValidator()

  constructor(private readonly toolchain = new LinuxSandboxToolchainLoader()) {}

  async probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>> {
    const loaded = await this.toolchain.load()
    if (loaded[1] !== null) return fail(loaded[1])
    const network = loaded[0].network !== null
    return ok({
      backend: "linux-bubblewrap",
      platform: "linux",
      filesystems: ["read-only", "copy"],
      network_allowlist: network,
      readiness: network ? ["log", "tcp", "http"] : ["log"],
      limits: { cpu: true, memory: true, wall_clock: true },
    })
  }

  async start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>> {
    const scenario = this.scenarios.structure(request.scenario)
    if (scenario[1] !== null) {
      return fail(RuntimeSandboxFailureFactory.invalid(scenario[1]))
    }
    const loaded = await this.toolchain.load()
    if (loaded[1] !== null) return fail(loaded[1])
    const needsNetwork =
      scenario[0].sandbox.network_allowlist.length > 0 || scenario[0].readiness.kind !== "log"
    const networkTools = loaded[0].network
    if (needsNetwork && networkTools === null) {
      return fail(
        RuntimeSandboxFailureFactory.unsupported(
          "sandbox backend cannot enforce network policy or network readiness",
        ),
      )
    }
    let networkPlan: LinuxSandboxNetworkPlan | null = null
    if (needsNetwork && networkTools !== null) {
      const prepared = await LinuxSandboxNetworkPlan.prepare(scenario[0], networkTools)
      if (prepared[1] !== null) return fail(prepared[1])
      networkPlan = prepared[0]
    }
    const workspace = await LinuxSandboxWorkspace.create(
      request.repositoryRoot,
      scenario[0].sandbox.filesystem,
    )
    if (workspace[1] !== null) {
      if (networkPlan !== null) await networkPlan.cleanup()
      return fail(workspace[1])
    }
    const factory = new LinuxSandboxCommandFactory(loaded[0], request.repositoryRoot)
    const environment = RuntimeSandboxPolicyChecker.environment(
      scenario[0].env_allowlist,
      request.environment,
    )
    const built = await factory.build(scenario[0], workspace[0].path, environment, networkPlan)
    if (built[1] !== null) {
      await workspace[0].cleanup()
      if (networkPlan !== null) await networkPlan.cleanup()
      return fail(built[1])
    }
    const spawned = attempt(() =>
      Bun.spawn(built[0].command, {
        cwd: request.repositoryRoot,
        env: built[0].environment,
        stdin:
          scenario[0].adapters.includes("cli") || scenario[0].adapters.includes("queue")
            ? "pipe"
            : "ignore",
        stdout: "pipe",
        stderr: "pipe",
      }),
    )
    if (spawned[1] !== null || spawned[0] === null) {
      await workspace[0].cleanup()
      if (networkPlan !== null) await networkPlan.cleanup()
      return fail(
        RuntimeSandboxFailureFactory.launch(spawned[1] ?? "sandbox process did not start"),
      )
    }

    return ok(new LinuxSandboxProcess(spawned[0], workspace[0], networkPlan))
  }
}
