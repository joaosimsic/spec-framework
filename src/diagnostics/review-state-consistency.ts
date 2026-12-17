import type { IrBehaviorContract, IrFinding } from "../analysis"
import {
  ConsistencySignalEvidence,
  type ConsistencySignalInput,
} from "./review-consistency-evidence"
import { ConsistencyPeerGroups, type ConsistencyPeerGroup } from "./review-consistency-peers"

export type StateConsistencySignalInput = ConsistencySignalInput

interface StateProfile {
  targets: string[]
  key: string
  label: string
}

interface StateProfileEntry {
  behavior: IrBehaviorContract
  profile: StateProfile
  line?: number
}

export class StateConsistencySignal {
  run(input: StateConsistencySignalInput): IrFinding[] {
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
      line: behavior.sideEffects[0]?.anchor.startLine,
    }))
    if (new Set(entries.map((entry) => entry.profile.key)).size < 2) return []
    if (entries.every((entry) => entry.profile.targets.length === 0)) return []
    return [this.finding(group, entries, evidence)]
  }

  private profile(behavior: IrBehaviorContract): StateProfile {
    const locals = this.localNames(behavior)
    const targets = [
      ...new Set(
        behavior.sideEffects.flatMap((expression) => {
          const target = this.assignmentTarget(expression.text)
          if (target === null) return []
          if (this.isLocalTarget(target, locals)) return []
          return [target]
        }),
      ),
    ].sort()
    if (targets.length === 0) {
      return { targets, key: "none", label: "no shared state mutation" }
    }
    return { targets, key: "mutates", label: `mutates ${targets.join(", ")}` }
  }

  private localNames(behavior: IrBehaviorContract): Set<string> {
    return new Set(
      behavior.nodes
        .filter((node) => node.kind === "declaration")
        .flatMap((node) => {
          const text = node.text?.text.trim() ?? ""
          const match = /^([A-Za-z_$][\w$]*)\s*(?::|=|$)/.exec(text)
          return match === null ? [] : [match[1] ?? ""]
        })
        .filter((name) => name !== ""),
    )
  }

  private assignmentTarget(text: string): string | null {
    const trimmed = text.trim()
    if (trimmed === "") return null
    const incrementMatch = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)(?:\+\+|--)$/.exec(trimmed)
    if (incrementMatch !== null) return incrementMatch[1] ?? null
    const assignmentMatch =
      /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*(?:<<=|>>=|\*\*=|&&=|\|\|=|\?\?=|[+\-*/%&|^]?=)/.exec(
        trimmed,
      )
    if (assignmentMatch !== null) return assignmentMatch[1] ?? null
    return null
  }

  private isLocalTarget(target: string, locals: Set<string>): boolean {
    if (target.includes(".")) return false
    return locals.has(target)
  }

  private finding(
    group: ConsistencyPeerGroup,
    entries: StateProfileEntry[],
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
      ruleId: "REV-017",
      title: "Inconsistent state handling",
      scope: evidence.scope(entries.map((entry) => entry.behavior.symbolId)),
      affected: entries.map((entry) => entry.behavior.id),
      evidence: items,
      explanation: `${ownerLabel} has inconsistent shared state mutation across comparable callables with the same parameter contract: ${summaries.join("; ")}.`,
      recommendation:
        "Align state mutation behavior across comparable callables or separate command and query responsibilities explicitly.",
      unknowns: [
        "Comparable callables are inferred from shared owner and identical parameter contract; differing state mutation may be intentional between commands and queries.",
        "Static side-effect expressions exclude simple local variable assignments but non-local targets may include parameters or module state.",
      ],
    })
  }
}
