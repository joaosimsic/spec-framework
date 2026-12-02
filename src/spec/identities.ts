import { createHash } from "node:crypto"

export class GeneratedSpecIdentity {
  static digest(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex")
  }

  static prefix(prefix: string, value: string): string {
    return `${prefix}${this.digest(value).slice(0, 16)}`
  }

  static system(project: string): string {
    return `SYS-${this.slug(project)}`
  }

  static subsystem(family: string): string {
    return this.prefix("SUB-", family)
  }

  static component(anchorKeys: string[]): string {
    return this.prefix("CMP-", [...anchorKeys].sort().join("\u0000"))
  }

  static interface(kind: string, key: string): string {
    return this.prefix("IFACE-", `${kind}\u0000${key}`)
  }

  static dataStore(channel: string, target: string): string {
    return this.prefix("DATA-", `${channel}\u0000${target}`)
  }

  static externalSystem(packageName: string): string {
    return this.prefix("EXT-", packageName)
  }

  static mapping(conceptualId: string, implementationId: string): string {
    return this.prefix("MAP-", `${conceptualId}\u0000${implementationId}`)
  }

  static hypothesis(conceptualId: string, provider: string, model: string, prompt: string): string {
    return this.prefix("HYP-", `${conceptualId}\u0000${provider}\u0000${model}\u0000${prompt}`)
  }

  static behavior(key: string): string {
    return this.prefix("REQ-", key)
  }

  static contract(key: string): string {
    return this.prefix("CON-", key)
  }

  static verification(key: string): string {
    return this.prefix("VER-", key)
  }

  static evidence(key: string): string {
    return this.prefix("EVD-", key)
  }

  static diagnosis(
    ruleId: string,
    affectedIds: string[],
    provider: string,
    model: string,
    promptVersion: string,
  ): string {
    return `FIND-${ruleId}-${this.digest(
      [provider, model, promptVersion, ...[...affectedIds].sort()].join("\u0000"),
    ).slice(0, 16)}`
  }

  static unknown(key: string): string {
    return this.prefix("UNK-", key)
  }

  static relationship(sourceId: string, type: string, targetId: string): string {
    return `REL-${sourceId}->${type}->${targetId}`
  }

  private static slug(value: string): string {
    const slug = value
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")

    return slug === "" ? "PROJECT" : slug
  }
}
