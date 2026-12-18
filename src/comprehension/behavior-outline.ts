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
            .map((parameter) => {
              const rest = parameter.rest ? "..." : ""
              const optional = parameter.optional ? "?" : ""
              const defaultValue =
                parameter.default_value === null ? "" : ` = ${parameter.default_value}`
              return `${rest}${parameter.name}${optional}: ${parameter.type}${defaultValue}`
            })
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
        return `- [${node.id}] ${node.kind}${text}${callee}`
      })
  }

  private static edgeLines(behavior: GeneratedBehaviorContract): string[] {
    const nodes = new Map(behavior.nodes.map((node) => [node.id, node] as const))
    return behavior.edges.map((edge) => {
      const source = BehaviorOutline.nodeLabel(nodes.get(edge.source_id), edge.source_id)
      const target = BehaviorOutline.nodeLabel(nodes.get(edge.target_id), edge.target_id)
      const label = edge.label === null ? "next" : edge.label
      return `- when ${label}: ${source} -> ${target}`
    })
  }

  private static nodeLabel(
    node: GeneratedBehaviorContract["nodes"][number] | undefined,
    fallback: string,
  ): string {
    if (node === undefined) return fallback
    const text = node.text === null ? "" : ` "${node.text.text}"`
    return `[${node.id}] ${node.kind}${text}`
  }

  private static effectLines(behavior: GeneratedBehaviorContract): string[] {
    const lines: string[] = []
    for (const item of behavior.returns) {
      lines.push(`- returns: ${item.text}${item.redacted ? " [redacted]" : ""}`)
    }
    for (const item of behavior.throws) {
      lines.push(`- throws: ${item.text}${item.redacted ? " [redacted]" : ""}`)
    }
    for (const item of behavior.side_effects) {
      lines.push(`- changes state: ${item.text}${item.redacted ? " [redacted]" : ""}`)
    }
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
