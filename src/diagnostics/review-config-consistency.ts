import type { IrBehaviorContract, IrFinding } from "../analysis"
import {
  ConsistencySignalEvidence,
  type ConsistencySignalInput,
} from "./review-consistency-evidence"
import { ConfigurationExpression } from "./review-config-expression"

export type ConfigurationConsistencySignalInput = ConsistencySignalInput

interface ConfigurationEntry {
  behavior: IrBehaviorContract
  key: string
  line: number
  handling: string
  label: string
}

export class ConfigurationConsistencySignal {
  run(input: ConfigurationConsistencySignalInput): IrFinding[] {
    const evidence = new ConsistencySignalEvidence(input)
    const groups = new Map<string, ConfigurationEntry[]>()
    for (const behavior of input.behaviors ?? []) {
      if (behavior.tests.length > 0) continue
      if (behavior.nodes.some((node) => node.kind === "unknown")) continue
      for (const entry of this.entriesFor(behavior)) {
        const existing = groups.get(entry.key) ?? []
        existing.push(entry)
        groups.set(entry.key, existing)
      }
    }
    return [...groups.keys()].sort().flatMap((key) => {
      const finding = this.findingFor(key, groups.get(key) ?? [], evidence)
      return finding === null ? [] : [finding]
    })
  }

  private entriesFor(behavior: IrBehaviorContract): ConfigurationEntry[] {
    return behavior.dataAccess.flatMap((access) => {
      if (access.channel !== "environment") return []
      const key = access.target?.trim() ?? ""
      if (key === "") return []
      const handling = ConfigurationExpression.handlingFor(behavior, access)
      if (handling === null) return []
      return [
        {
          behavior,
          key,
          line: access.line,
          handling,
          label: ConfigurationExpression.label(handling),
        },
      ]
    })
  }

  private findingFor(
    key: string,
    entries: ConfigurationEntry[],
    evidence: ConsistencySignalEvidence,
  ): IrFinding | null {
    const behaviorIds = [...new Set(entries.map((entry) => entry.behavior.id))].sort()
    if (behaviorIds.length < 2) return null
    if (new Set(entries.map((entry) => entry.handling)).size < 2) return null
    const sorted = [...entries].sort((left, right) =>
      `${left.behavior.id}\u0000${String(left.line).padStart(8, "0")}\u0000${left.handling}\u0000${left.label}`.localeCompare(
        `${right.behavior.id}\u0000${String(right.line).padStart(8, "0")}\u0000${right.handling}\u0000${right.label}`,
      ),
    )
    const summaries = [
      ...new Set(
        sorted.map((entry) => `${evidence.label(entry.behavior.symbolId)}: ${entry.label}`),
      ),
    ].sort()
    const items = sorted.map((entry) => ({
      ref: entry.behavior.id,
      anchor: evidence.anchor(entry.behavior, entry.line),
      note: `configuration ${key} handled as ${entry.label}`,
    }))
    return evidence.finding({
      ruleId: "REV-019",
      title: "Inconsistent configuration handling",
      scope: evidence.scope(sorted.map((entry) => entry.behavior.symbolId)),
      affected: behaviorIds,
      evidence: items,
      explanation: `Configuration key ${key} is handled differently across callables: ${summaries.join("; ")}.`,
      recommendation:
        "Align missing-configuration handling for the shared key or isolate intentionally different configuration policies.",
      unknowns: [
        "Configuration handling is inferred from normalized static expressions for the same key; intended defaults may differ by environment or caller.",
        "Configuration accesses without a statically traceable expression were not compared.",
      ],
    })
  }
}
