import type { IrBehaviorContract, IrFinding } from "../analysis"
import {
  ConsistencySignalEvidence,
  type ConsistencySignalInput,
} from "./review-consistency-evidence"
import { ConsistencyPeerGroups, type ConsistencyPeerGroup } from "./review-consistency-peers"

export type DataConsistencySignalInput = ConsistencySignalInput

interface DataProfile {
  accesses: string[]
  key: string
  label: string
}

interface DataProfileEntry {
  behavior: IrBehaviorContract
  profile: DataProfile
  line?: number
}

export class DataConsistencySignal {
  run(input: DataConsistencySignalInput): IrFinding[] {
    const evidence = new ConsistencySignalEvidence(input)
    return ConsistencyPeerGroups.peerGroups(input.behaviors)
      .flatMap((group) => this.findingsFor(group, evidence))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private findingsFor(
    group: ConsistencyPeerGroup,
    evidence: ConsistencySignalEvidence,
  ): IrFinding[] {
    const entries = group.members.map((behavior) => ({
      behavior,
      profile: this.profile(behavior),
      line: behavior.dataAccess[0]?.line,
    }))
    if (new Set(entries.map((entry) => entry.profile.key)).size < 2) return []
    return [this.finding(group, entries, evidence)]
  }

  private profile(behavior: IrBehaviorContract): DataProfile {
    const accesses = [
      ...new Set(behavior.dataAccess.map((access) => `${access.kind} ${access.channel}`)),
    ].sort()
    if (accesses.length === 0) {
      return { accesses, key: "none", label: "no static data access" }
    }
    return { accesses, key: accesses.join("\u0000"), label: accesses.join(", ") }
  }

  private finding(
    group: ConsistencyPeerGroup,
    entries: DataProfileEntry[],
    evidence: ConsistencySignalEvidence,
  ): IrFinding {
    const ownerLabel = evidence.ownerLabel(group.ownerId)
    const summaries = entries
      .map((entry) => `${evidence.label(entry.behavior.symbolId)}: ${entry.profile.label}`)
      .sort()
    const items = entries.map((entry) => ({
      ref: entry.behavior.id,
      anchor: evidence.anchor(entry.behavior, entry.line),
      note: `${evidence.label(entry.behavior.symbolId)} ${entry.profile.label}`,
    }))
    return evidence.finding({
      ruleId: "REV-020",
      title: "Inconsistent data handling",
      scope: evidence.scope(entries.map((entry) => entry.behavior.symbolId)),
      affected: entries.map((entry) => entry.behavior.id),
      evidence: items,
      explanation: `${ownerLabel} has inconsistent data access handling across comparable callables with the same parameter contract: ${summaries.join("; ")}.`,
      recommendation:
        "Align data access handling across comparable callables or clarify why the operations use different data channels.",
      unknowns: [
        "Comparable callables are inferred from shared owner and identical parameter contract; different data access channels may be intentional.",
        "Static data-access records do not prove runtime data behavior.",
      ],
    })
  }
}
