import type { RuntimeCaptureSnapshotRef } from "../runtime"
import { RuntimeCaptureStaticIndex } from "../runtime"
import { GENERATED_SPEC_VERSION } from "../spec"
import type { AnalysisRuntime } from "./analysis-runtime"

export class RuntimeCaptureStaticIndexFactory {
  constructor(private readonly analysis: AnalysisRuntime) {}

  build(snapshot: RuntimeCaptureSnapshotRef): RuntimeCaptureStaticIndex | null {
    const spec = this.analysis.generatedSpecs.find(snapshot.snapshot_id)
    if (
      spec === null ||
      spec.snapshot.id !== snapshot.snapshot_id ||
      spec.version !== GENERATED_SPEC_VERSION
    ) {
      return null
    }
    return RuntimeCaptureStaticIndex.build({
      snapshot_id: snapshot.snapshot_id,
      entry_points: this.analysis.entryPoints.list(snapshot.snapshot_id),
      spec,
    })
  }
}
