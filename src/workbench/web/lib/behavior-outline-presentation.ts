import { BehaviorOutline } from "../../../comprehension"
import type { WorkbenchBehavior } from "../../types"
import { HumanLabel } from "./human-label"

export interface BehaviorTechnicalDetail {
  label: string
  value: string
}

export class BehaviorOutlinePresentation {
  static label(behavior: WorkbenchBehavior): string {
    return HumanLabel.fromId(behavior.symbol_id, "Behavior")
  }

  static outline(behavior: WorkbenchBehavior): string {
    const lines: string[] = [BehaviorOutlinePresentation.signature(behavior)]
    for (const line of BehaviorOutlinePresentation.nodeLines(behavior)) lines.push(line)
    for (const line of BehaviorOutlinePresentation.edgeLines(behavior)) lines.push(line)
    for (const line of BehaviorOutlinePresentation.effectLines(behavior)) lines.push(line)

    return lines.join("\n")
  }

  static rawOutline(behavior: WorkbenchBehavior): string {
    return BehaviorOutline.text(behavior)
  }

  static technicalDetails(behavior: WorkbenchBehavior): BehaviorTechnicalDetail[] {
    return [
      { label: "Behavior", value: behavior.id },
      { label: "Symbol", value: behavior.symbol_id },
      { label: "Owner", value: behavior.owner ?? "Unknown owner" },
      { label: "Confidence", value: behavior.confidence },
    ]
  }

  private static signature(behavior: WorkbenchBehavior): string {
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

    return `${BehaviorOutlinePresentation.label(behavior)}(${parameters})`
  }

  private static nodeLines(behavior: WorkbenchBehavior): string[] {
    return behavior.nodes
      .filter((node) => node.kind !== "entry" && node.kind !== "exit")
      .map((node) => {
        const text =
          node.text === null ? "" : `: ${node.text.text}${node.text.redacted ? " [redacted]" : ""}`
        const calleeLabel =
          node.callee_id === undefined || node.callee_id === null
            ? ""
            : ` -> ${HumanLabel.fromId(node.callee_id, "Unknown callee")}`

        return `- ${node.kind.replaceAll("_", " ")}${text}${calleeLabel}`
      })
  }

  private static edgeLines(behavior: WorkbenchBehavior): string[] {
    const nodes = new Map(behavior.nodes.map((node) => [node.id, node] as const))

    return behavior.edges.map((edge) => {
      const source = BehaviorOutlinePresentation.nodeDisplay(nodes.get(edge.source_id))
      const target = BehaviorOutlinePresentation.nodeDisplay(nodes.get(edge.target_id))
      const label = edge.label === null ? "next" : edge.label

      return `- when ${label}: ${source} -> ${target}`
    })
  }

  private static nodeDisplay(node: WorkbenchBehavior["nodes"][number] | undefined): string {
    if (node === undefined) return "Unknown step"
    const kindLabel = node.kind.replaceAll("_", " ")
    if (node.text === null) return kindLabel

    return `${kindLabel} "${node.text.text}"${node.text.redacted ? " [redacted]" : ""}`
  }

  private static effectLines(behavior: WorkbenchBehavior): string[] {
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
    for (const externalCall of behavior.external_calls) lines.push(`- external: ${externalCall}`)
    for (const unknown of behavior.unknowns) {
      lines.push(`- unknown: ${HumanLabel.unknown(unknown)}`)
    }

    return lines
  }
}
