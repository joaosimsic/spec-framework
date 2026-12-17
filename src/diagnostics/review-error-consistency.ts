import type { IrBehaviorContract, IrFinding } from "../analysis"
import {
  ConsistencySignalEvidence,
  type ConsistencySignalInput,
} from "./review-consistency-evidence"
import { ConsistencyPeerGroups, type ConsistencyPeerGroup } from "./review-consistency-peers"

export type ErrorConsistencySignalInput = ConsistencySignalInput

interface ErrorProfile {
  throws: string[]
  catches: boolean
  label: string
}

interface ErrorProfileEntry {
  behavior: IrBehaviorContract
  profile: ErrorProfile
}

export class ErrorConsistencySignal {
  run(input: ErrorConsistencySignalInput): IrFinding[] {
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
    }))
    if (new Set(entries.map((entry) => entry.profile.label)).size < 2) return []
    if (entries.every((entry) => entry.profile.throws.length === 0 && !entry.profile.catches)) {
      return []
    }
    return [this.finding(group, entries, evidence)]
  }

  private profile(behavior: IrBehaviorContract): ErrorProfile {
    const expressions = behavior.throws.map((expression) => this.errorKind(expression.text))
    const hasThrowNode = behavior.nodes.some((node) => node.kind === "throw")
    const throws =
      expressions.length > 0 ? [...new Set(expressions)].sort() : hasThrowNode ? ["throw"] : []
    const catches = behavior.nodes.some((node) => node.kind === "catch")
    return { throws, catches, label: this.profileLabel(throws, catches) }
  }

  private errorKind(text: string): string {
    const trimmed = text.trim()
    const constructorMatch = /^new\s+([A-Za-z_$][\w.$]*)/.exec(trimmed)
    if (constructorMatch !== null) return constructorMatch[1] ?? "error"
    const callMatch = /^([A-Z][A-Za-z0-9_.$]*)\s*\(/.exec(trimmed)
    if (callMatch !== null) return callMatch[1] ?? "error"
    if (/^["'`\d]/.test(trimmed)) return "literal value"
    return "expression"
  }

  private profileLabel(throws: string[], catches: boolean): string {
    const throwText = throws.length === 0 ? "" : `throws ${throws.join(", ")}`
    if (catches && throwText !== "") return `${throwText} and catches errors`
    if (catches) return "catches errors without throwing"
    if (throwText !== "") return throwText
    return "no throws or catches"
  }

  private finding(
    group: ConsistencyPeerGroup,
    entries: ErrorProfileEntry[],
    evidence: ConsistencySignalEvidence,
  ): IrFinding {
    const ownerLabel = evidence.ownerLabel(group.ownerId)
    const summaries = entries
      .map((entry) => `${evidence.label(entry.behavior.symbolId)}: ${entry.profile.label}`)
      .sort()
    const items = entries.map((entry) => ({
      ref: entry.behavior.id,
      anchor: evidence.anchor(entry.behavior),
      note: `${evidence.label(entry.behavior.symbolId)} ${entry.profile.label}`,
    }))
    return evidence.finding({
      ruleId: "REV-016",
      title: "Inconsistent error handling",
      scope: evidence.scope(entries.map((entry) => entry.behavior.symbolId)),
      affected: entries.map((entry) => entry.behavior.id),
      evidence: items,
      explanation: `${ownerLabel} has inconsistent error handling across comparable callables with the same parameter contract: ${summaries.join("; ")}.`,
      recommendation:
        "Align error handling across comparable callables or make the different error contracts explicit.",
      unknowns: [
        "Comparable callables are inferred from shared owner and identical parameter contract; different error handling may be intentional.",
        "Static throw and catch records do not prove runtime error behavior.",
      ],
    })
  }
}
