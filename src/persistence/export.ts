import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"
import type {
  IrBehaviorContract,
  IrBoundaries,
  IrCallable,
  IrElement,
  IrFinding,
  IrFlow,
  IrLineage,
  IrRelationship,
} from "../analysis"
import { CanonicalJson } from "../core/canonical-json"
import { attemptAsync, type Result, ok, fail } from "../core/result"
import { AnalysisExportOrder } from "./analysis-export-order"
import type { AnnotationRecord } from "./repositories/annotation-repository"
import type { CodeArtifactRecord, SnapshotRecord } from "./types"

export interface AnalysisExportInput {
  snapshot: SnapshotRecord
  artifacts: CodeArtifactRecord[]
  nodes: IrElement[]
  edges: IrRelationship[]
  flows: IrFlow[]
  callables: IrCallable[]
  behaviors: IrBehaviorContract[]
  findings: IrFinding[]
  boundaries: IrBoundaries
  lineage: IrLineage
  annotations?: AnnotationRecord[]
}

export const ANALYSIS_EXPORT_VERSION = 6

export class AnalysisArtifactExporter {
  static async write(target: string, input: AnalysisExportInput): Promise<Result<string, string>> {
    const path = join(target, "spec", "generated", "analysis.gen.json")
    const payload = {
      version: ANALYSIS_EXPORT_VERSION,
      snapshot: {
        id: input.snapshot.id,
        commit: input.snapshot.commit,
        dirty: input.snapshot.dirty,
        analyzer: input.snapshot.analyzer,
        analyzer_version: input.snapshot.analyzerVersion,
        schema_version: input.snapshot.schemaVersion,
      },
      artifacts: input.artifacts
        .map((artifact) => ({
          path: artifact.path,
          language: artifact.language,
          hash: artifact.hash,
          size: artifact.size,
          line_count: artifact.lineCount,
        }))
        .sort((left, right) => left.path.localeCompare(right.path)),
      nodes: AnalysisExportOrder.elements(input.nodes),
      edges: AnalysisExportOrder.edges(input.edges),
      flows: AnalysisExportOrder.flows(input.flows),
      behaviors: AnalysisExportOrder.behaviors(input.behaviors),
      callables: AnalysisExportOrder.callables(input.callables),
      findings: AnalysisExportOrder.findings(input.findings),
      boundaries: AnalysisExportOrder.boundaries(input.boundaries),
      lineage: AnalysisExportOrder.lineage(input.lineage),
      annotations: AnalysisExportOrder.annotations(input.annotations ?? []),
      coverage: AnalysisExportOrder.coverage(input.snapshot.coverage),
    }
    const [written, writeError] = await attemptAsync(async () => {
      await mkdir(dirname(path), { recursive: true })
      await Bun.write(path, CanonicalJson.document(payload))
      return path
    })
    if (writeError !== null || written === null) {
      return fail(writeError ?? "analysis export was not written")
    }

    return ok(written)
  }
}
