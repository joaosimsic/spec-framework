import { fail, ok, type Result } from "../core/result"
import {
  RUNTIME_CAPTURE_ADAPTERS,
  RUNTIME_READINESS_KINDS,
  RUNTIME_SANDBOX_FILESYSTEMS,
  RUNTIME_STOP_SIGNALS,
  type RuntimeCaptureScenario,
  type RuntimeReadinessKind,
} from "./capture-scenario"
import { RuntimeNetworkTarget } from "./sandbox-network-target"

const SCENARIO_ID = /^SCN-[A-Za-z0-9._-]+$/
const ENVIRONMENT_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
const FORBIDDEN_ENVIRONMENT_PREFIXES = ["LD_", "DYLD_"]
const FORBIDDEN_ENVIRONMENT_NAMES = ["GCONV_PATH"]
const SCENARIO_KEYS = [
  "id",
  "name",
  "kind",
  "command",
  "args",
  "cwd",
  "env_allowlist",
  "readiness",
  "stop",
  "adapters",
  "sandbox",
]
const READINESS_KEYS = ["kind", "target", "timeout_ms"]
const STOP_KEYS = ["signal", "timeout_ms"]
const SANDBOX_KEYS = ["filesystem", "network_allowlist", "limits"]
const LIMIT_KEYS = ["cpu", "memory_mb", "timeout_ms"]

export class RuntimeCaptureScenarioValidator {
  structure(value: unknown): Result<RuntimeCaptureScenario, string> {
    if (!this.isRecord(value)) return fail("runtime scenario must be an object")
    const keyError = this.exactKeys(value, SCENARIO_KEYS)
    if (keyError !== null) return fail(`runtime scenario ${keyError}`)
    const error =
      this.identityError(value) ??
      this.commandError(value) ??
      this.readinessError(value["readiness"]) ??
      this.stopError(value["stop"]) ??
      this.adaptersError(value["adapters"]) ??
      this.sandboxError(value["sandbox"])
    if (error !== null) return fail(error)

    return ok(value as unknown as RuntimeCaptureScenario)
  }

  static validScenarioId(value: string): boolean {
    return SCENARIO_ID.test(value)
  }

  private identityError(value: Record<string, unknown>): string | null {
    if (typeof value["id"] !== "string" || !SCENARIO_ID.test(value["id"])) {
      return "runtime scenario has invalid id"
    }
    if (!this.nonEmptyString(value["name"])) return "runtime scenario has no name"
    if (value["kind"] === "attach") return "runtime scenario attach is not supported"
    if (value["kind"] !== "start") return "runtime scenario kind must be start"

    return null
  }

  private commandError(value: Record<string, unknown>): string | null {
    if (!this.nonEmptyString(value["command"])) return "runtime scenario has no command"
    if (value["command"].startsWith("/") || value["command"].includes("\\")) {
      return "runtime scenario command must not be an absolute path"
    }
    if (value["command"].split("/").includes("..")) {
      return "runtime scenario command must not escape the repository"
    }
    if (!this.stringArray(value["args"])) return "runtime scenario has invalid args"
    if (typeof value["cwd"] !== "string" || !this.safeRelativePath(value["cwd"])) {
      return "runtime scenario cwd must be a safe relative path"
    }
    if (!this.stringArray(value["env_allowlist"])) {
      return "runtime scenario has invalid env_allowlist"
    }
    const invalidEnvironment = value["env_allowlist"].find((name) => !ENVIRONMENT_NAME.test(name))
    if (invalidEnvironment !== undefined) {
      return "runtime scenario env_allowlist entries must be environment variable names"
    }
    const unsafeEnvironment = value["env_allowlist"].find(
      (name) =>
        FORBIDDEN_ENVIRONMENT_NAMES.includes(name) ||
        FORBIDDEN_ENVIRONMENT_PREFIXES.some((prefix) => name.startsWith(prefix)),
    )
    if (unsafeEnvironment !== undefined) {
      return "runtime scenario env_allowlist cannot pass dynamic loader variables"
    }

    return null
  }

  private readinessError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime scenario has no readiness"
    const keyError = this.exactKeys(value, READINESS_KEYS)
    if (keyError !== null) return `runtime scenario readiness ${keyError}`
    if (!(RUNTIME_READINESS_KINDS as readonly unknown[]).includes(value["kind"])) {
      return "runtime scenario readiness kind is invalid"
    }
    if (!this.nonEmptyString(value["target"])) {
      return "runtime scenario readiness has no target"
    }
    const kind = value["kind"] as RuntimeReadinessKind
    const targetError = this.readinessTargetError(kind, value["target"])
    if (targetError !== null) return targetError
    if (!this.positiveInteger(value["timeout_ms"])) {
      return "runtime scenario readiness timeout_ms is invalid"
    }

    return null
  }

  private readinessTargetError(kind: RuntimeReadinessKind, target: string): string | null {
    switch (kind) {
      case "log":
        return null
      case "tcp": {
        const parsed = RuntimeNetworkTarget.parseEndpoint(target)
        return parsed[1] === null ? null : "runtime scenario readiness target is invalid"
      }
      case "http": {
        const parsed = RuntimeNetworkTarget.parseHttpUrl(target)
        return parsed[1] === null ? null : "runtime scenario readiness target is invalid"
      }
      default: {
        const exhaustive: never = kind
        return `runtime scenario readiness kind is invalid: ${exhaustive}`
      }
    }
  }

  private stopError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime scenario has no stop policy"
    const keyError = this.exactKeys(value, STOP_KEYS)
    if (keyError !== null) return `runtime scenario stop ${keyError}`
    if (!(RUNTIME_STOP_SIGNALS as readonly unknown[]).includes(value["signal"])) {
      return "runtime scenario stop signal is invalid"
    }
    if (!this.positiveInteger(value["timeout_ms"])) {
      return "runtime scenario stop timeout_ms is invalid"
    }

    return null
  }

  private adaptersError(value: unknown): string | null {
    if (!Array.isArray(value) || value.length === 0) {
      return "runtime scenario has no adapters"
    }
    if (!value.every((item) => (RUNTIME_CAPTURE_ADAPTERS as readonly unknown[]).includes(item))) {
      return "runtime scenario has invalid adapter"
    }
    if (new Set(value).size !== value.length) return "runtime scenario has duplicate adapters"

    return null
  }

  private sandboxError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime scenario has no sandbox policy"
    const keyError = this.exactKeys(value, SANDBOX_KEYS)
    if (keyError !== null) return `runtime scenario sandbox ${keyError}`
    if (!(RUNTIME_SANDBOX_FILESYSTEMS as readonly unknown[]).includes(value["filesystem"])) {
      return "runtime scenario sandbox filesystem is invalid"
    }
    if (!this.stringArray(value["network_allowlist"])) {
      return "runtime scenario sandbox network_allowlist is invalid"
    }
    for (const entry of value["network_allowlist"]) {
      if (entry.trim() === "") {
        return "runtime scenario sandbox network_allowlist entries must be non-empty"
      }
      const parsed = RuntimeNetworkTarget.parseEndpoint(entry)
      if (parsed[1] !== null) {
        return "runtime scenario sandbox network_allowlist entries must be host:port"
      }
    }

    return this.limitsError(value["limits"])
  }

  private limitsError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime scenario sandbox has no limits"
    const keyError = this.exactKeys(value, LIMIT_KEYS)
    if (keyError !== null) return `runtime scenario sandbox limits ${keyError}`
    if (!this.positiveNumber(value["cpu"])) return "runtime scenario sandbox cpu limit is invalid"
    if (!this.positiveInteger(value["memory_mb"])) {
      return "runtime scenario sandbox memory_mb limit is invalid"
    }
    if (!this.positiveInteger(value["timeout_ms"])) {
      return "runtime scenario sandbox timeout_ms limit is invalid"
    }

    return null
  }

  private safeRelativePath(value: string): boolean {
    if (value.trim() === "" || value.startsWith("/") || value.includes("\\")) return false
    return !value.split("/").includes("..")
  }

  private positiveInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0
  }

  private positiveNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > 0
  }

  private exactKeys(value: Record<string, unknown>, allowed: string[]): string | null {
    const extra = Object.keys(value).find((key) => !allowed.includes(key))
    if (extra !== undefined) return `has unknown field ${extra}`
    const missing = allowed.find((key) => !(key in value))
    if (missing !== undefined) return `is missing ${missing}`
    return null
  }

  private stringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string")
  }

  private nonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== ""
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
