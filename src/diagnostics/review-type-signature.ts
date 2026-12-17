import type { IrBehaviorContract } from "../analysis"

export class TypeStructureSignature {
  static of(behavior: IrBehaviorContract): string {
    const parameterNames = behavior.parameters.map((parameter) => parameter.name)
    const normalize = (text: string | null | undefined): string | null =>
      text === undefined || text === null ? null : this.normalizeText(text, parameterNames)
    const nodeIndex = new Map(behavior.nodes.map((node, index) => [node.id, String(index)]))
    const signature = {
      parameterCount: behavior.parameters.length,
      nodes: behavior.nodes.map((node) => ({
        kind: node.kind,
        text: normalize(node.text?.text),
        calleeId: node.calleeId ?? null,
      })),
      edges: behavior.edges
        .map((edge) => ({
          source: nodeIndex.get(edge.sourceId) ?? edge.sourceId,
          target: nodeIndex.get(edge.targetId) ?? edge.targetId,
          label: edge.label,
        }))
        .sort((left, right) =>
          `${left.source}\u0000${left.target}\u0000${left.label ?? ""}`.localeCompare(
            `${right.source}\u0000${right.target}\u0000${right.label ?? ""}`,
          ),
        ),
      returns: behavior.returns.map((expression) => normalize(expression.text)),
      throws: behavior.throws.map((expression) => normalize(expression.text)),
      sideEffects: behavior.sideEffects.map((expression) => normalize(expression.text)),
      dataAccess: behavior.dataAccess
        .map((access) => ({
          kind: access.kind,
          channel: access.channel,
          source: normalize(access.source),
          target: normalize(access.target),
        }))
        .sort((left, right) =>
          `${left.kind}\u0000${left.channel}\u0000${left.source ?? ""}\u0000${left.target ?? ""}`.localeCompare(
            `${right.kind}\u0000${right.channel}\u0000${right.source ?? ""}\u0000${right.target ?? ""}`,
          ),
        ),
      externalCalls: [...behavior.externalCalls].sort(),
    }
    return JSON.stringify(signature)
  }

  private static normalizeText(text: string, parameterNames: string[]): string {
    let normalized = text
    const ordered = [...new Set(parameterNames)]
      .filter((name) => name.trim() !== "")
      .sort((left, right) => right.length - left.length)
    for (const [index, name] of ordered.entries()) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      normalized = normalized.replace(new RegExp(`\\b${escaped}\\b`, "g"), `$p${index}`)
    }
    return normalized
  }
}
