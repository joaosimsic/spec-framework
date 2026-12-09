import { createHash } from "node:crypto"
import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type {
  IrBehaviorContract,
  IrCallable,
  IrElement,
  IrFlow,
  IrRelationship,
} from "../analysis/ir"

export interface AnalysisSourceArtifact {
  version: number
  snapshot: {
    id?: string
    commit?: string
    dirty?: boolean
  }
  nodes: IrElement[]
  edges: IrRelationship[]
  flows: IrFlow[]
  callables: IrCallable[]
  behaviors: IrBehaviorContract[]
}

export interface EquivalenceSource {
  hash: string
  inventory_hash: string
  snapshot_id: string
  commit: string
  nodes: IrElement[]
  edges: IrRelationship[]
  flows: IrFlow[]
  callables: IrCallable[]
  behaviors: IrBehaviorContract[]
}

export class EquivalenceSourceReader {
  static async read(root: string): Promise<Result<EquivalenceSource, string>> {
    const path = join(root, "spec", "generated", "analysis.gen.json")
    const [text, readError] = await attemptAsync(() => Bun.file(path).text())
    if (readError !== null || text === null) {
      return fail(`analysis export is unavailable; run spec analyze: ${readError ?? path}`)
    }
    return this.parse(text)
  }

  static parse(text: string): Result<EquivalenceSource, string> {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      return fail("analysis export is invalid JSON")
    }
    if (value === null || typeof value !== "object") {
      return fail("analysis export is not an object")
    }
    const artifact = value as Partial<AnalysisSourceArtifact>
    for (const key of ["nodes", "edges", "flows", "callables", "behaviors"] as const) {
      if (!Array.isArray(artifact[key])) {
        return fail(`analysis export is missing ${key}`)
      }
    }
    if (artifact.snapshot === undefined || typeof artifact.snapshot !== "object") {
      return fail("analysis export is missing snapshot")
    }

    return ok({
      hash: this.hash(text),
      inventory_hash: this.hash(JSON.stringify(artifact.callables)),
      snapshot_id: artifact.snapshot.id ?? "",
      commit: artifact.snapshot.commit ?? "",
      nodes: artifact.nodes ?? [],
      edges: artifact.edges ?? [],
      flows: artifact.flows ?? [],
      callables: artifact.callables ?? [],
      behaviors: artifact.behaviors ?? [],
    })
  }

  private static hash(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex")
  }
}
