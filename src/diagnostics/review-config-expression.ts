import type { IrBehaviorContract, IrDataAccess } from "../analysis"

export class ConfigurationExpression {
  static handlingFor(behavior: IrBehaviorContract, access: IrDataAccess): string | null {
    const matching = behavior.nodes.filter(
      (node) => node.text !== null && node.text.text.includes(access.source),
    )
    const sameLine = matching.filter((node) => node.anchor.startLine === access.line)
    const ordered = [
      ...sameLine,
      ...matching.filter((node) => node.anchor.startLine !== access.line),
    ]
    const node = [...ordered].sort((left, right) => this.compareNode(left, right))[0]
    if (node?.text === null || node?.text === undefined) return null
    const text = node.text.text
    const index = text.indexOf(access.source)
    if (index === -1) return null
    const suffix = this.trimTrailingDelimiters(text.slice(index + access.source.length).trim())
    if (suffix === "") return "direct"
    if (/^(?:\?\?|\|\|)\s/.test(suffix)) return suffix
    if (/^[)\]};,]/.test(suffix)) return "direct"
    return null
  }

  static label(handling: string): string {
    if (handling === "direct") return "direct read without fallback"
    return `fallback ${handling}`
  }

  private static compareNode(
    left: IrBehaviorContract["nodes"][number],
    right: IrBehaviorContract["nodes"][number],
  ): number {
    return (
      (left.text?.text.length ?? 0) - (right.text?.text.length ?? 0) ||
      left.id.localeCompare(right.id)
    )
  }

  private static trimTrailingDelimiters(value: string): string {
    let result = value.trim()
    while (
      result.endsWith(")") &&
      this.occurrenceCount(result, "(") < this.occurrenceCount(result, ")")
    ) {
      result = result.slice(0, -1).trimEnd()
    }
    while (
      result.endsWith("]") &&
      this.occurrenceCount(result, "[") < this.occurrenceCount(result, "]")
    ) {
      result = result.slice(0, -1).trimEnd()
    }
    return result
  }

  private static occurrenceCount(value: string, token: string): number {
    return value.split(token).length - 1
  }
}
