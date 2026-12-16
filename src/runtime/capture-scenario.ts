export const RUNTIME_CAPTURE_SCENARIO_KINDS = ["start"] as const
export type RuntimeCaptureScenarioKind = (typeof RUNTIME_CAPTURE_SCENARIO_KINDS)[number]

export const RUNTIME_CAPTURE_ADAPTERS = ["http", "cli", "queue"] as const
export type RuntimeCaptureAdapterKind = (typeof RUNTIME_CAPTURE_ADAPTERS)[number]

export const RUNTIME_READINESS_KINDS = ["tcp", "http", "log"] as const
export type RuntimeReadinessKind = (typeof RUNTIME_READINESS_KINDS)[number]

export const RUNTIME_SANDBOX_FILESYSTEMS = ["read-only", "copy"] as const
export type RuntimeSandboxFilesystem = (typeof RUNTIME_SANDBOX_FILESYSTEMS)[number]

export const RUNTIME_STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGKILL"] as const
export type RuntimeStopSignal = (typeof RUNTIME_STOP_SIGNALS)[number]

export interface RuntimeReadinessConfig {
  kind: RuntimeReadinessKind
  target: string
  timeout_ms: number
}

export interface RuntimeStopConfig {
  signal: RuntimeStopSignal
  timeout_ms: number
}

export interface RuntimeSandboxLimits {
  cpu: number
  memory_mb: number
  timeout_ms: number
}

export interface RuntimeSandboxPolicy {
  filesystem: RuntimeSandboxFilesystem
  network_allowlist: string[]
  limits: RuntimeSandboxLimits
}

export interface RuntimeCaptureScenario {
  id: string
  name: string
  kind: RuntimeCaptureScenarioKind
  command: string
  args: string[]
  cwd: string
  env_allowlist: string[]
  readiness: RuntimeReadinessConfig
  stop: RuntimeStopConfig
  adapters: RuntimeCaptureAdapterKind[]
  sandbox: RuntimeSandboxPolicy
}
