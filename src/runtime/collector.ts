import { createHash } from "node:crypto"
import type { IrBehaviorNode, IrCallable, IrCallableScope } from "../analysis/ir"
import type { EquivalenceSource } from "../equivalence/source"
import type {
  RuntimeCallableObservation,
  RuntimeEvidence,
  RuntimeBehaviorNodeObservation,
  RuntimeCoverageFile,
} from "./types"

export class RuntimeCollector {
  static collect(
    source: EquivalenceSource,
    files: RuntimeCoverageFile[],
    scenarioId: string,
    coverageText: string,
  ): RuntimeEvidence {
    const hitByFile = new Map(files.map((file) => [file.path, new Set(file.hit_lines)]))
    const callables = source.callables.filter((callable) => callable.scope === "production")
    const callableObservations = callables.map((callable) =>
      this.callableObservation(callable, hitByFile),
    )
    const callableScope = new Map(
      source.callables.map((callable) => [callable.symbolId ?? callable.id, callable.scope]),
    )
    const behaviorNodes = source.behaviors.flatMap((behavior) => {
      const scope = callableScope.get(behavior.symbolId) ?? "production"
      if (scope !== "production") return []
      return behavior.nodes.map((node) =>
        this.behaviorNodeObservation(behavior.id, behavior.ownerId, scope, node, hitByFile),
      )
    })
    const callablesObserved = callableObservations.filter((callable) => callable.observed).length
    const nodesObserved = behaviorNodes.filter((node) => node.observed).length

    return {
      version: 1,
      snapshot_id: source.snapshot_id,
      source_hash: source.hash,
      inventory_hash: source.inventory_hash,
      scenario: {
        id: scenarioId,
        coverage_hash: this.hash(coverageText),
        hit_files: files.length,
        hit_lines: files.reduce((total, file) => total + file.hit_lines.length, 0),
      },
      files,
      callables: callableObservations,
      behavior_nodes: behaviorNodes,
      metrics: {
        callables_total: callableObservations.length,
        callables_observed: callablesObserved,
        callables_unobserved: callableObservations.length - callablesObserved,
        behavior_nodes_total: behaviorNodes.length,
        behavior_nodes_observed: nodesObserved,
        behavior_nodes_unobserved: behaviorNodes.length - nodesObserved,
      },
    }
  }

  private static callableObservation(
    callable: IrCallable,
    hitByFile: Map<string, Set<number>>,
  ): RuntimeCallableObservation {
    return {
      id: callable.id,
      symbol_id: callable.symbolId,
      owner_id: callable.ownerId,
      scope: callable.scope,
      observed: this.observed(hitByFile, callable.filePath, callable.startLine, callable.endLine),
    }
  }

  private static behaviorNodeObservation(
    behaviorId: string,
    ownerId: string | null,
    scope: IrCallableScope,
    node: IrBehaviorNode,
    hitByFile: Map<string, Set<number>>,
  ): RuntimeBehaviorNodeObservation {
    return {
      id: `${behaviorId}#${node.id}`,
      behavior_id: behaviorId,
      owner_id: ownerId,
      scope,
      kind: node.kind,
      observed: this.observed(
        hitByFile,
        node.anchor.filePath,
        node.anchor.startLine,
        node.anchor.endLine,
      ),
    }
  }

  private static observed(
    hitByFile: Map<string, Set<number>>,
    path: string,
    startLine: number,
    endLine: number,
  ): boolean {
    const lines = hitByFile.get(path)
    if (lines === undefined) return false
    for (let line = startLine; line <= endLine; line += 1) {
      if (lines.has(line)) return true
    }

    return false
  }

  private static hash(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex")
  }
}
