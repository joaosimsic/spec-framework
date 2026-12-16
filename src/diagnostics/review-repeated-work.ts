import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrDataAccess,
  type IrElement,
  type IrFinding,
  type IrFindingEvidence,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"

export interface RepeatedWorkSignalInput {
  elements?: IrElement[]
  behaviors?: IrBehaviorContract[]
}

interface RepeatedAccessGroup {
  behavior: IrBehaviorContract
  kind: IrDataAccess["kind"]
  channel: IrDataAccess["channel"]
  source: string
  target: string | null
  accesses: IrDataAccess[]
}

export class RepeatedWorkSignal {
  run(input: RepeatedWorkSignalInput): IrFinding[] {
    const elements = new Map(
      (input.elements ?? []).map((element) => [element.id, element] as const),
    )
    const findings: IrFinding[] = []
    for (const behavior of input.behaviors ?? []) {
      if (behavior.tests.length > 0) continue
      const groups = new Map<string, RepeatedAccessGroup>()
      for (const access of behavior.dataAccess) {
        const key = this.accessKey(behavior, access)
        const existing = groups.get(key) ?? {
          behavior,
          kind: access.kind,
          channel: access.channel,
          source: access.source,
          target: access.target ?? null,
          accesses: [],
        }
        existing.accesses.push(access)
        groups.set(key, existing)
      }
      const repeated = [...groups.values()]
        .filter((group) => group.accesses.length >= 2)
        .sort((left, right) => this.groupKey(left).localeCompare(this.groupKey(right)))
      if (repeated.length === 0) continue
      findings.push(this.finding(behavior, repeated, elements))
    }
    return findings.sort((left, right) => left.id.localeCompare(right.id))
  }

  private finding(
    behavior: IrBehaviorContract,
    groups: RepeatedAccessGroup[],
    elements: Map<string, IrElement>,
  ): IrFinding {
    const element = elements.get(behavior.symbolId)
    const label = element?.name ?? element?.qualifiedName ?? behavior.symbolId
    const scope = FindingScopeFactory.empty({ symbol_id: behavior.symbolId })
    const evidence: IrFindingEvidence[] = groups.flatMap((group) =>
      group.accesses.map((access) => ({
        ref: behavior.id,
        anchor: {
          file: element?.filePath ?? behavior.evidence[0]?.filePath ?? "unknown",
          line: access.line,
        },
        note: `repeated ${access.kind} ${access.channel}: ${access.source}${access.target === undefined ? "" : ` -> ${access.target}`}`,
      })),
    )
    const totalAccesses = groups.reduce((total, group) => total + group.accesses.length, 0)
    const channels = [...new Set(groups.map((group) => group.channel))].sort()
    return {
      id: IrIdentity.finding("REV-008", "logic_inefficiency", scope, [behavior.id]),
      rule_id: "REV-008",
      category: "logic_inefficiency",
      family: "deterministic",
      title: "Repeated boundary work",
      severity: "warning",
      scope,
      affected_ids: [behavior.id],
      evidence,
      explanation: `${label} has ${groups.length} repeated boundary access pattern${groups.length === 1 ? "" : "s"} across ${totalAccesses} static accesses on ${channels.join(", ")}.`,
      recommendation:
        "Reuse the earlier result or extract one helper if the repeated access is not required for retries, freshness, or distinct branches.",
      confidence: "inferred",
      unknowns: [
        "Repeated static access does not prove redundant runtime work; branches, retries, or intentional freshness may justify it.",
      ],
      comparative: null,
    }
  }

  private accessKey(behavior: IrBehaviorContract, access: IrDataAccess): string {
    return `${access.kind}\u0000${access.channel}\u0000${access.source}\u0000${access.target ?? ""}\u0000${this.expressionSignature(behavior, access)}`
  }

  private groupKey(group: RepeatedAccessGroup): string {
    return `${group.kind}\u0000${group.channel}\u0000${group.source}\u0000${group.target ?? ""}`
  }

  private expressionSignature(behavior: IrBehaviorContract, access: IrDataAccess): string {
    const parameterNames = [...new Set(behavior.parameters.map((parameter) => parameter.name))]
      .filter((name) => name.trim() !== "")
      .sort((left, right) => right.length - left.length)
    const normalize = (text: string): string => {
      let value = text
      parameterNames.forEach((name, index) => {
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        value = value.replace(new RegExp(`\\b${escaped}\\b`, "g"), `$p${index}`)
      })
      return value
    }
    const expressions = behavior.nodes
      .filter((node) => node.anchor.startLine === access.line && node.text !== null)
      .map((node) => normalize(this.assignmentValue(node.text?.text ?? "")))
    return [...new Set(expressions)].sort().join("|")
  }

  private assignmentValue(text: string): string {
    const separator = text.indexOf(" = ")
    return separator === -1 ? text : text.slice(separator + 3)
  }
}
