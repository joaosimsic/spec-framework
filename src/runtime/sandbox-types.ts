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

export interface RuntimeSandboxEndpoint {
  host: string
  port: number
}

export interface RuntimeSandboxLaunchRequest {
  scenario: RuntimeCaptureScenario
  repositoryRoot: string
  environment: Record<string, string | undefined>
}

export interface RuntimeSandboxExit {
  exitCode: number
}

export type RuntimeSandboxTextWait = "matched" | "ended" | "timeout"

export interface RuntimeSandboxOutputSlice {
  cursor: number
  stdoutCharacters: number
  stderrCharacters: number
  truncated: boolean
  sinkPayloadSummary: string | null
}

export interface RuntimeSandboxOutput {
  mark(): number
  since(cursor: number): RuntimeSandboxOutputSlice
  waitForText(target: string, timeoutMs: number): Promise<RuntimeSandboxTextWait>
  waitForOutput(cursor: number, timeoutMs: number): Promise<RuntimeSandboxOutputSlice>
}

export interface RuntimeSandboxProcess {
  pid: number
  output: RuntimeSandboxOutput
  exited: Promise<number>
  resolveEndpoint(host: string, port: number): RuntimeSandboxEndpoint
  writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>>
  closeInput(): Promise<Result<true, RuntimeSandboxFailure>>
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
  output: RuntimeSandboxOutput
  resolveEndpoint(host: string, port: number): RuntimeSandboxEndpoint
  writeInput(value: string): Promise<Result<true, RuntimeSandboxFailure>>
  closeInput(): Promise<Result<true, RuntimeSandboxFailure>>
  stop(): Promise<Result<true, RuntimeSandboxFailure>>
  wait(): Promise<Result<RuntimeSandboxExit, RuntimeSandboxFailure>>
}
