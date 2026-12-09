import { fail, ok, type Result } from "../core/result"
import { IR_BEHAVIOR_NODE_KINDS, IR_VERSION, type IrSnapshot } from "./ir"

const ELEMENT_TYPES = new Set([
  "module",
  "class",
  "interface",
  "function",
  "method",
  "property",
  "constant",
  "type_alias",
  "enum",
])

export class IrValidator {
  static validate(snapshot: IrSnapshot): Result<IrSnapshot, string> {
    if (snapshot.version !== IR_VERSION) return fail("unsupported IR version")
    const elementIds = new Set<string>()

    for (const element of snapshot.elements) {
      if (element.id === "") return fail("IR element id is empty")
      if (elementIds.has(element.id)) return fail(`duplicate IR element '${element.id}'`)
      if (!ELEMENT_TYPES.has(element.type)) return fail(`unknown IR element type '${element.type}'`)
      if (
        element.parentId !== null &&
        !snapshot.elements.some((item) => item.id === element.parentId)
      ) {
        return fail(`IR parent does not exist: ${element.parentId}`)
      }
      elementIds.add(element.id)
    }

    for (const relationship of snapshot.relationships) {
      if (!elementIds.has(relationship.sourceId)) {
        return fail(`relationship source does not exist: ${relationship.sourceId}`)
      }
      if (!elementIds.has(relationship.targetId)) {
        return fail(`relationship target does not exist: ${relationship.targetId}`)
      }
    }

    const entryPointIds = new Set<string>()
    for (const entryPoint of snapshot.entryPoints) {
      if (!elementIds.has(entryPoint.nodeId)) {
        return fail(`entry point node does not exist: ${entryPoint.nodeId}`)
      }
      entryPointIds.add(entryPoint.id)
    }

    const callableIds = new Set<string>()
    for (const callable of snapshot.callables) {
      if (callable.id === "") return fail("IR callable id is empty")
      if (callableIds.has(callable.id)) return fail(`duplicate IR callable '${callable.id}'`)
      if (callable.symbolId !== null && !elementIds.has(callable.symbolId)) {
        return fail(`IR callable symbol does not exist: ${callable.symbolId}`)
      }
      callableIds.add(callable.id)
    }

    const behaviorIds = new Set<string>()
    for (const behavior of snapshot.behaviors) {
      if (behavior.id === "") return fail("IR behavior id is empty")
      if (behaviorIds.has(behavior.id)) return fail(`duplicate IR behavior '${behavior.id}'`)
      behaviorIds.add(behavior.id)
      if (!elementIds.has(behavior.symbolId) && !callableIds.has(behavior.symbolId)) {
        return fail(`IR behavior symbol does not exist: ${behavior.symbolId}`)
      }
      for (const entryPointId of behavior.entryPointIds) {
        if (!entryPointIds.has(entryPointId)) {
          return fail(`IR behavior entry point does not exist: ${entryPointId}`)
        }
      }
      const nodeIds = new Set<string>()
      for (const node of behavior.nodes) {
        if (node.id === "") return fail(`IR behavior node is empty in ${behavior.id}`)
        if (nodeIds.has(node.id)) return fail(`duplicate IR behavior node '${node.id}'`)
        if (!IR_BEHAVIOR_NODE_KINDS.includes(node.kind)) {
          return fail(`unknown IR behavior node kind '${node.kind}'`)
        }
        nodeIds.add(node.id)
      }
      for (const edge of behavior.edges) {
        if (!nodeIds.has(edge.sourceId) || !nodeIds.has(edge.targetId)) {
          return fail(`IR behavior edge references a missing node in ${behavior.id}`)
        }
      }
    }

    return ok(snapshot)
  }
}
