import { SecretRedactor } from "../ai/redaction"
import type { RuntimeCaptureAdapterKind } from "./capture-scenario"
import { RuntimeCaptureHash } from "./capture-hash"
import type { RuntimeObservationInput } from "./capture-types"

export class RuntimeCaptureRedactor {
  static input(
    adapter: RuntimeCaptureAdapterKind,
    summary: string,
    rawValue: string,
  ): RuntimeObservationInput {
    return {
      adapter,
      summary: this.summary(summary),
      hash: RuntimeCaptureHash.sha256(rawValue),
    }
  }

  static body(label: string, rawValue: string): string {
    return `${this.summary(label)}: redacted (${rawValue.length} chars, ${RuntimeCaptureHash.sha256(rawValue)})`
  }

  static headers(names: string[]): string {
    const unique = [...new Set(names.map((name) => this.summary(name)))].sort()
    return `${unique.length} header names redacted: ${unique.join(", ")}`
  }

  static environment(names: string[]): string[] {
    return [...new Set(names.map((name) => this.summary(name)))].sort()
  }

  static sinkPayload(rawValue: string): string {
    return `redacted sink payload (${rawValue.length} chars, ${RuntimeCaptureHash.sha256(rawValue)})`
  }

  static summary(value: string): string {
    return SecretRedactor.redact(value)
      .replace(/(\bBearer\s+)([^\s]+)/gi, "$1[REDACTED]")
      .replace(/(--?(?:token|password|secret|api[_-]?key)\s+)([^\s]+)/gi, "$1[REDACTED]")
  }
}
