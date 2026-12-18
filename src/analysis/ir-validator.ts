import { fail, ok, type Result } from "../core/result"
import { IR_FINDING_CATEGORIES, IR_FINDING_FAMILIES } from "./finding-types"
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
    const behaviorCountBySymbol = new Map<string, number>()
    for (const behavior of snapshot.behaviors) {
      if (behavior.id === "") return fail("IR behavior id is empty")
      if (behaviorIds.has(behavior.id)) return fail(`duplicate IR behavior '${behavior.id}'`)
      behaviorIds.add(behavior.id)
      behaviorCountBySymbol.set(
        behavior.symbolId,
        (behaviorCountBySymbol.get(behavior.symbolId) ?? 0) + 1,
      )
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
      for (const node of behavior.nodes) {
        if (
          node.calleeId !== undefined &&
          node.calleeId !== null &&
          !elementIds.has(node.calleeId) &&
          !callableIds.has(node.calleeId)
        ) {
          return fail(`IR behavior callee does not exist: ${node.calleeId}`)
        }
      }
      for (const edge of behavior.edges) {
        if (!nodeIds.has(edge.sourceId) || !nodeIds.has(edge.targetId)) {
          return fail(`IR behavior edge references a missing node in ${behavior.id}`)
        }
      }
    }

    for (const callable of snapshot.callables) {
      const expectedSymbolId = callable.symbolId ?? callable.id
      const behaviorCount = behaviorCountBySymbol.get(expectedSymbolId) ?? 0
      if (behaviorCount !== 1) {
        return fail(
          `IR callable behavior parity: ${callable.id} has ${behaviorCount} behavior contracts`,
        )
      }
    }

    const boundaries = snapshot.boundaries
    if (boundaries === undefined || !Array.isArray(boundaries.endpoints)) {
      return fail("IR boundaries are missing")
    }
    if (!Array.isArray(boundaries.crossings)) {
      return fail("IR boundary crossings are missing")
    }
    const boundaryEndpointIds = new Set<string>()
    for (const endpoint of boundaries.endpoints) {
      if (endpoint.id === "") return fail("IR boundary endpoint id is empty")
      if (boundaryEndpointIds.has(endpoint.id)) {
        return fail(`duplicate IR boundary endpoint '${endpoint.id}'`)
      }
      boundaryEndpointIds.add(endpoint.id)
    }
    const crossingIds = new Set<string>()
    for (const crossing of boundaries.crossings) {
      if (crossing.id === "") return fail("IR boundary crossing id is empty")
      if (crossingIds.has(crossing.id)) {
        return fail(`duplicate IR boundary crossing '${crossing.id}'`)
      }
      crossingIds.add(crossing.id)
      if (!boundaryEndpointIds.has(crossing.endpointId)) {
        return fail(`IR boundary crossing endpoint does not exist: ${crossing.endpointId}`)
      }
      if (!elementIds.has(crossing.owner.implementationId)) {
        return fail(`IR boundary crossing owner does not exist: ${crossing.owner.implementationId}`)
      }
      if (
        (crossing.role === "source" && crossing.direction !== "in") ||
        (crossing.role === "sink" && crossing.direction !== "out")
      ) {
        return fail(`IR boundary crossing direction does not match role: ${crossing.id}`)
      }
    }

    const lineage = snapshot.lineage
    if (lineage === undefined || !Array.isArray(lineage.nodes) || !Array.isArray(lineage.paths)) {
      return fail("IR lineage is missing")
    }
    const lineageNodes = new Set<string>()
    for (const node of lineage.nodes) {
      if (node.id === "") return fail("IR lineage node id is empty")
      if (lineageNodes.has(node.id)) return fail(`duplicate IR lineage node '${node.id}'`)
      lineageNodes.add(node.id)
    }
    const lineageEntryPointIds = new Set(snapshot.entryPoints.map((entry) => entry.id))
    const pathIds = new Set<string>()
    for (const path of lineage.paths) {
      if (path.id === "") return fail("IR lineage path id is empty")
      if (pathIds.has(path.id)) return fail(`duplicate IR lineage path '${path.id}'`)
      pathIds.add(path.id)
      if (!lineageEntryPointIds.has(path.entry_point_id)) {
        return fail(`IR lineage path entry point does not exist: ${path.entry_point_id}`)
      }
      if (!crossingIds.has(path.source_crossing_id)) {
        return fail(`IR lineage path source crossing does not exist: ${path.source_crossing_id}`)
      }
      if (path.sink_crossing_id !== null && !crossingIds.has(path.sink_crossing_id)) {
        return fail(`IR lineage path sink crossing does not exist: ${path.sink_crossing_id}`)
      }
      for (const step of path.steps) {
        if (!lineageNodes.has(step.node_id)) {
          return fail(`IR lineage path step references a missing node: ${step.node_id}`)
        }
      }
      if (
        path.status === "complete" &&
        (path.sink_crossing_id === null || path.unknowns.length > 0)
      ) {
        return fail(`IR lineage path claims complete with unresolved evidence: ${path.id}`)
      }
      if (path.sink_crossing_id === null && path.unknowns.length === 0) {
        return fail(`IR lineage path without sink has no explicit unknown: ${path.id}`)
      }
    }

    const findingIds = new Set<string>()
    const categories = new Set<string>(IR_FINDING_CATEGORIES)
    const families = new Set<string>(IR_FINDING_FAMILIES)
    const confidence = new Set(["observed", "inferred", "ambiguous", "unknown"])
    for (const finding of snapshot.findings) {
      if (finding.id === "") return fail("IR finding id is empty")
      if (findingIds.has(finding.id)) return fail(`duplicate IR finding '${finding.id}'`)
      findingIds.add(finding.id)
      if (!categories.has(finding.category)) {
        return fail(`IR finding has invalid category: ${finding.id}`)
      }
      if (!families.has(finding.family)) return fail(`IR finding has invalid family: ${finding.id}`)
      if (!confidence.has(finding.confidence)) {
        return fail(`IR finding has invalid confidence: ${finding.id}`)
      }
      if (finding.evidence.length === 0) return fail(`IR finding has no evidence: ${finding.id}`)
      for (const item of finding.evidence) {
        if (item.ref === null && item.anchor === null) {
          return fail(`IR finding evidence has no reference: ${finding.id}`)
        }
      }
    }

    return ok(snapshot)
  }
}
