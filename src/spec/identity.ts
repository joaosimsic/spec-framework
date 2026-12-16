import { createHash } from "node:crypto"

const SHORT_HASH_LENGTH = 16
const TOKEN_LENGTH = 48

export class GeneratedSpecIdentity {
  static system(projectName: string): string {
    return `SYS-${this.token(projectName)}`
  }

  static subsystem(family: string): string {
    return `SUB-${this.token(family)}`
  }

  static component(keys: string[]): string {
    return `CMP-${this.hash(keys.join("|"))}`
  }

  static interface(kind: string, key: string): string {
    return `IFACE-${this.token(kind)}-${this.hash(key)}`
  }

  static dataStore(channel: string, target: string): string {
    return `DATA-${this.token(channel)}-${this.hash(target)}`
  }

  static externalSystem(packageName: string): string {
    return `EXT-${this.hash(packageName)}`
  }

  static mapping(conceptualId: string, implementationId: string): string {
    return `MAP-${this.hash(`${conceptualId}\u0000${implementationId}`)}`
  }

  static relationship(sourceId: string, type: string, targetId: string): string {
    return `REL-${this.hash(`${sourceId}\u0000${type}\u0000${targetId}`)}`
  }

  static behavior(entryId: string): string {
    return `REQ-${this.hash(entryId)}`
  }

  static behaviorContract(key: string): string {
    return `BEH-${this.hash(key)}`
  }

  static contract(key: string): string {
    return `CON-${this.hash(key)}`
  }

  static verification(key: string): string {
    return `VER-${this.hash(key)}`
  }

  static evidence(key: string): string {
    return `EVD-${this.hash(key)}`
  }

  static hypothesis(
    conceptualId: string,
    provider: string,
    model: string,
    promptVersion: string,
  ): string {
    return `HYP-${this.hash(`${conceptualId}\u0000${provider}\u0000${model}\u0000${promptVersion}`)}`
  }

  static finding(
    ruleId: string,
    category: string,
    scope: {
      entry_point_id: string | null
      component_id: string | null
      symbol_id: string | null
      lineage_path_id: string | null
      scenario_id: string | null
      session_id: string | null
    },
    affectedIds: string[],
  ): string {
    const material = [
      ruleId,
      category,
      scope.entry_point_id ?? "",
      scope.component_id ?? "",
      scope.symbol_id ?? "",
      scope.lineage_path_id ?? "",
      scope.scenario_id ?? "",
      scope.session_id ?? "",
      ...[...new Set(affectedIds)].sort(),
    ].join("\u0000")

    return `FIND-${ruleId}-${this.hash(material)}`
  }

  static reviewHypothesis(
    ruleId: string,
    category: string,
    scope: {
      entry_point_id: string | null
      component_id: string | null
      symbol_id: string | null
      lineage_path_id: string | null
      scenario_id: string | null
      session_id: string | null
    },
    affectedIds: string[],
    provider: string,
    model: string,
    promptVersion: string,
  ): string {
    const material = [
      "review",
      ruleId,
      category,
      scope.entry_point_id ?? "",
      scope.component_id ?? "",
      scope.symbol_id ?? "",
      scope.lineage_path_id ?? "",
      scope.scenario_id ?? "",
      scope.session_id ?? "",
      ...[...new Set(affectedIds)].sort(),
      provider,
      model,
      promptVersion,
    ].join("\u0000")

    return `HYP-${this.hash(material)}`
  }

  static unknown(key: string): string {
    return `UNK-${this.hash(key)}`
  }

  static boundaryEndpoint(
    kind: string,
    channel: string,
    target: { status: string; identity: string | null; reason: string | null },
    fingerprint: string | null,
  ): string {
    const material =
      target.status === "resolved" && target.identity !== null
        ? [kind, channel, target.status, target.identity]
        : [kind, channel, target.status, target.reason ?? "unknown-source", fingerprint ?? ""]

    return `BND-${this.hash(material.join("\u0000"))}`
  }

  static boundaryCrossing(
    endpointId: string,
    role: string,
    componentId: string | null,
    symbolId: string | null,
    operation: string,
    fingerprint: string,
  ): string {
    return `CROSS-${this.hash(
      [endpointId, role, componentId ?? "", symbolId ?? "", operation, fingerprint].join("\u0000"),
    )}`
  }

  static lineageNode(kind: string, ref: string | null, label: string): string {
    const material = [kind, ref ?? "", ref === null ? label : ""].join("\u0000")
    return `LN-${this.hash(material)}`
  }

  static lineagePath(
    entryPointId: string,
    sourceCrossingId: string,
    sinkCrossingId: string | null,
    nodeRefs: string[],
  ): string {
    return `LIN-${this.hash(
      [entryPointId, sourceCrossingId, sinkCrossingId ?? "", ...nodeRefs].join("\u0000"),
    )}`
  }

  static digest(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex")
  }

  private static hash(value: string): string {
    return this.digest(value).slice(0, SHORT_HASH_LENGTH)
  }

  private static token(value: string): string {
    const token = value
      .trim()
      .replaceAll(/[^A-Za-z0-9]+/g, "-")
      .replaceAll(/^-+|-+$/g, "")
      .slice(0, TOKEN_LENGTH)
      .toUpperCase()

    return token === "" ? this.hash(value) : token
  }
}
