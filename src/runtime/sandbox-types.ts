import type { Result } from "../core/result"
import type {
  RuntimeCaptureScenario,
  RuntimeReadinessKind,
  RuntimeSandboxFilesystem,
} from "./capture-scenario"

export type RuntimeSandboxFailureCode =
  "unavailable" | "unsupported" | "invalid" | "launch" | "readiness"

export interface RuntimeSandboxFailure {
  code: RuntimeSandboxFailureCode
  message: string
}

export class RuntimeSandboxFailureFactory {
  static unavailable(message: string): RuntimeSandboxFailure {
    return { code: "unavailable", message }
  }

  static unsupported(message: string): RuntimeSandboxFailure {
    return { code: "unsupported", message }
  }

  static invalid(message: string): RuntimeSandboxFailure {
    return { code: "invalid", message }
  }

  static launch(message: string): RuntimeSandboxFailure {
    return { code: "launch", message }
  }

  static readiness(message: string): RuntimeSandboxFailure {
    return { code: "readiness", message }
  }
}

export interface RuntimeSandboxLimitSupport {
  cpu: boolean
  memory: boolean
  wall_clock: boolean
}

export interface RuntimeSandboxCapabilities {
  backend: string
  platform: string
  filesystems: RuntimeSandboxFilesystem[]
  network_allowlist: boolean
  readiness: RuntimeReadinessKind[]
  limits: RuntimeSandboxLimitSupport
}

export interface RuntimeSandboxLaunchRequest {
  scenario: RuntimeCaptureScenario
  repositoryRoot: string
  environment: Record<string, string | undefined>
}

export interface RuntimeSandboxExit {
  exitCode: number
}

export interface RuntimeSandboxProcess {
  pid: number
  stdout: ReadableStream<Uint8Array> | null
  stderr: ReadableStream<Uint8Array> | null
  exited: Promise<number>
  stop(signal: string): Promise<Result<true, RuntimeSandboxFailure>>
  cleanup(): Promise<Result<true, RuntimeSandboxFailure>>
}

export interface RuntimeSandboxBackend {
  probe(): Promise<Result<RuntimeSandboxCapabilities, RuntimeSandboxFailure>>
  start(
    request: RuntimeSandboxLaunchRequest,
  ): Promise<Result<RuntimeSandboxProcess, RuntimeSandboxFailure>>
}

export interface RuntimeSandboxExecution {
  scenarioId: string
  backend: string
  pid: number
  stop(): Promise<Result<true, RuntimeSandboxFailure>>
  wait(): Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>>
}
