import { RuntimeCaptureHash } from "./capture-hash"
import type {
  RuntimeCaptureManifest,
  RuntimeCaptureSession,
  RuntimeObservation,
} from "./capture-types"

export class RuntimeCaptureArtifactOrder {
  static observations(values: RuntimeObservation[]): RuntimeObservation[] {
    return [...values].sort((left, right) => left.sequence - right.sequence)
  }

  static session(
    session: RuntimeCaptureSession,
    observations: RuntimeObservation[],
  ): RuntimeCaptureSession {
    return {
      id: session.id,
      scenario_id: session.scenario_id,
      binding: {
        commit: session.binding.commit,
        snapshot_id: session.binding.snapshot_id,
        analyzer_version: session.binding.analyzer_version,
        scenario_hash: session.binding.scenario_hash,
        session_hash: session.binding.session_hash,
      },
      status: session.status,
      observations: observations.map((observation) => observation.id),
    }
  }

  static manifest(
    manifest: RuntimeCaptureManifest,
    artifacts: Record<string, string>,
  ): RuntimeCaptureManifest {
    return {
      version: manifest.version,
      schema_version: manifest.schema_version,
      commit: manifest.commit,
      snapshot_id: manifest.snapshot_id,
      analyzer_version: manifest.analyzer_version,
      scenario_id: manifest.scenario_id,
      session_id: manifest.session_id,
      scenario_hash: manifest.scenario_hash,
      session_hash: manifest.session_hash,
      artifacts: Object.fromEntries(
        Object.entries(artifacts).sort(([left], [right]) => this.compare(left, right)),
      ),
      hash_chain: [...manifest.hash_chain]
        .sort((left, right) => left.sequence - right.sequence)
        .map((entry) => ({ ...entry })),
    }
  }

  static observationsContent(observations: RuntimeObservation[]): string {
    return observations
      .map((observation) => `${RuntimeCaptureHash.canonicalJson(observation)}\n`)
      .join("")
  }

  private static compare(left: string, right: string): number {
    if (left < right) return -1
    if (left > right) return 1

    return 0
  }
}
