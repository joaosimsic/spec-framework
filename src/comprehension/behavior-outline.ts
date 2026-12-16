import type { GeneratedBehaviorContract } from "../spec"

export class BehaviorOutline {
  static lines(behavior: GeneratedBehaviorContract): string[] {
    const lines: string[] = [BehaviorOutline.signature(behavior)]
    for (const line of BehaviorOutline.nodeLines(behavior)) lines.push(line)
    for (const line of BehaviorOutline.edgeLines(behavior)) lines.push(line)
    for (const line of BehaviorOutline.effectLines(behavior)) lines.push(line)
    return lines
  }

  static text(behavior: GeneratedBehaviorContract): string {
    return BehaviorOutline.lines(behavior).join("\n")
  }

  private static signature(behavior: GeneratedBehaviorContract): string {
    const parameters =
      behavior.parameters.length === 0
        ? ""
        : behavior.parameters
            .map(
              (parameter) => `${parameter.name}${parameter.optional ? "?" : ""}: ${parameter.type}`,
            )
            .join(", ")
    return `${behavior.symbol_id}(${parameters})`
  }

  private static nodeLines(behavior: GeneratedBehaviorContract): string[] {
    return behavior.nodes
      .filter((node) => node.kind !== "entry" && node.kind !== "exit")
      .map((node) => {
        const text =
          node.text === null ? "" : `: ${node.text.text}${node.text.redacted ? " [redacted]" : ""}`
        const callee =
          node.callee_id === undefined || node.callee_id === null ? "" : ` -> ${node.callee_id}`
        return `- ${node.kind}${text}${callee}`
      })
  }

  private static edgeLines(behavior: GeneratedBehaviorContract): string[] {
    const nodes = new Map(behavior.nodes.map((node) => [node.id, node] as const))
    return behavior.edges.map((edge) => {
      const source = nodes.get(edge.source_id)
      const target = nodes.get(edge.target_id)
      const sourceText = source === undefined ? edge.source_id : source.kind
      const targetText = target === undefined ? edge.target_id : target.kind
      const label = edge.label === null ? "next" : edge.label
      return `- when ${label}: ${sourceText} -> ${targetText}`
    })
  }

  private static effectLines(behavior: GeneratedBehaviorContract): string[] {
    const lines: string[] = []
    for (const item of behavior.returns) lines.push(`- returns: ${item.text}`)
    for (const item of behavior.throws) lines.push(`- throws: ${item.text}`)
    for (const item of behavior.side_effects) lines.push(`- changes state: ${item.text}`)
    for (const access of behavior.data_access) {
      lines.push(
        `- ${access.kind === "read" ? "reads" : "writes"} ${access.channel}: ${access.target}`,
      )
    }
    for (const external of behavior.external_calls) lines.push(`- external: ${external}`)
    for (const unknown of behavior.unknowns) lines.push(`- unknown: ${unknown}`)
    return lines
  }
}
