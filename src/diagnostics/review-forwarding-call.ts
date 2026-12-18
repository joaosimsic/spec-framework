import type { IrBehaviorContract, IrBehaviorNode } from "../analysis"

const BOUNDARY_NODE_KINDS = new Set(["entry", "exit"])
const CALL_EXPRESSION_PATTERN = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\(([^()]*)\)$/

export interface ForwardingCall {
  callee: string
  node: IrBehaviorNode
}

export class ForwardingCallDetector {
  static detect(behavior: IrBehaviorContract): ForwardingCall | null {
    const body = behavior.nodes.filter((node) => !BOUNDARY_NODE_KINDS.has(node.kind))
    if (body.length === 1) return this.singleNodeForwarding(behavior, body[0])
    if (body.length === 2) {
      return this.callReturnForwarding(behavior, body) ?? this.declarationForwarding(behavior, body)
    }
    if (body.length === 3) {
      const callNode = body[0]
      const declarationForwarding = this.declarationForwarding(behavior, [body[1], body[2]])
      if (callNode === undefined || declarationForwarding === null) return null
      if (callNode.kind !== "call" || callNode.text === null) return null
      if (!this.isConnected(behavior, callNode.id, declarationForwarding.node.id)) return null
      return callNode.text.text.trim() === this.declarationCallText(declarationForwarding.node)
        ? declarationForwarding
        : null
    }
    return null
  }

  private static declarationCallText(node: IrBehaviorNode): string {
    if (node.text === null) return ""
    const text = node.text.text
    const separator = text.indexOf(" = ")
    return separator === -1 ? "" : text.slice(separator + 3).trim()
  }

  private static callReturnForwarding(
    behavior: IrBehaviorContract,
    body: IrBehaviorNode[],
  ): ForwardingCall | null {
    const callNode = body[0]
    const returnNode = body[1]
    if (callNode === undefined || returnNode === undefined) return null
    if (callNode.kind !== "call" || returnNode.kind !== "return") return null
    if (callNode.text === null || returnNode.text === null) return null
    if (callNode.text.text.trim() !== returnNode.text.text.trim()) return null
    if (!this.isConnected(behavior, callNode.id, returnNode.id)) return null
    return this.directCall(behavior, callNode.text.text, callNode)
  }

  private static singleNodeForwarding(
    behavior: IrBehaviorContract,
    node: IrBehaviorNode | undefined,
  ): ForwardingCall | null {
    if (node === undefined) return null
    if (node.kind !== "call" && node.kind !== "return") return null
    if (node.text === null) return null
    return this.directCall(behavior, node.text.text, node)
  }

  private static declarationForwarding(
    behavior: IrBehaviorContract,
    body: IrBehaviorNode[],
  ): ForwardingCall | null {
    const declaration = body[0]
    const returnNode = body[1]
    if (declaration === undefined || returnNode === undefined) return null
    if (declaration.kind !== "declaration" || returnNode.kind !== "return") return null
    if (declaration.text === null || returnNode.text === null) return null
    const text = declaration.text.text
    const separator = text.indexOf(" = ")
    if (separator === -1) return null
    const left = text.slice(0, separator)
    const colon = left.indexOf(":")
    const variable = (colon === -1 ? left : left.slice(0, colon)).trim()
    if (variable === "" || returnNode.text.text.trim() !== variable) return null
    if (!this.isConnected(behavior, declaration.id, returnNode.id)) return null
    return this.directCall(behavior, text.slice(separator + 3), declaration)
  }

  private static isConnected(
    behavior: IrBehaviorContract,
    sourceId: string,
    targetId: string,
  ): boolean {
    return behavior.edges.some((edge) => edge.sourceId === sourceId && edge.targetId === targetId)
  }

  private static directCall(
    behavior: IrBehaviorContract,
    expression: string,
    node: IrBehaviorNode,
  ): ForwardingCall | null {
    const match = CALL_EXPRESSION_PATTERN.exec(expression.trim())
    if (match === null) return null
    const callee = match[1]
    const argumentText = match[2]
    if (callee === undefined || argumentText === undefined) return null
    const trimmedArguments = argumentText.trim()
    const actualArguments =
      trimmedArguments === ""
        ? []
        : trimmedArguments.split(",").map((argument) => argument.replace(/\s+/g, ""))
    const expectedArguments = behavior.parameters.map(
      (parameter) => `${parameter.rest ? "..." : ""}${parameter.name.replace(/\s+/g, "")}`,
    )
    if (actualArguments.length !== expectedArguments.length) return null
    if (actualArguments.some((argument, index) => argument !== expectedArguments[index])) {
      return null
    }
    return { callee, node }
  }
}
