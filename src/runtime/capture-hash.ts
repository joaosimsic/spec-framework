import { createHash } from "node:crypto"

const SHORT_HASH_LENGTH = 16

export class RuntimeCaptureHash {
  static sha256(value: string): string {
    return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`
  }

  static canonicalJson(value: unknown): string {
    return JSON.stringify(this.canonical(value))
  }

  static objectHash(value: unknown): string {
    return this.sha256(this.canonicalJson(value))
  }

  static isSha256(value: string): boolean {
    return /^sha256:[a-f0-9]{64}$/.test(value)
  }

  private static canonical(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.canonical(item))
    if (typeof value !== "object" || value === null) return value
    const record = value as Record<string, unknown>
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, this.canonical(record[key])]),
    )
  }
}

export class RuntimeCaptureIdentity {
  static session(scenarioId: string, sessionSeed: string): string {
    return `CAP-${this.shortHash(["session", scenarioId, sessionSeed].join("\u0000"))}`
  }

  static observation(
    scenarioId: string,
    sessionId: string,
    sequence: number,
    inputHash: string,
  ): string {
    return `OBS-${this.shortHash(
      ["observation", scenarioId, sessionId, String(sequence), inputHash].join("\u0000"),
    )}`
  }

  static isSession(value: string): boolean {
    return /^CAP-[a-f0-9]{16}$/.test(value)
  }

  static isObservation(value: string): boolean {
    return /^OBS-[a-f0-9]{16}$/.test(value)
  }

  private static shortHash(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex").slice(0, SHORT_HASH_LENGTH)
  }
}
