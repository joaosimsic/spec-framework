import { CanonicalJson } from "../core/canonical-json"
import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureArtifactOrder } from "./capture-artifact-order"
import { RuntimeCaptureArtifactValidator } from "./capture-artifact-validator"
import { RuntimeCaptureChain } from "./capture-chain"
import { RuntimeCaptureHash, RuntimeCaptureIdentity } from "./capture-hash"
import { RuntimeCaptureRedactor } from "./capture-redactor"
import { RuntimeCaptureScenarioValidator } from "./capture-scenario-validator"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import {
  RUNTIME_CAPTURE_SCHEMA_VERSION,
  RUNTIME_SESSION_STATUSES,
  type RuntimeCaptureBundle,
  type RuntimeCaptureManifest,
  type RuntimeCaptureSession,
  type RuntimeCaptureSessionDraft,
  type RuntimeObservation,
} from "./capture-types"

export interface RuntimeCaptureFiles {
  files: Record<string, string>
  manifest: RuntimeCaptureManifest
}

export class RuntimeCaptureArtifacts {
  private static readonly scenarios = new RuntimeCaptureScenarioValidator()
  private static readonly validator = new RuntimeCaptureArtifactValidator()

  static scenarioHash(scenario: RuntimeCaptureScenario): string {
    return RuntimeCaptureHash.objectHash(scenario)
  }

  static buildSession(draft: RuntimeCaptureSessionDraft): Result<RuntimeCaptureBundle, string> {
    const scenario = this.scenarios.structure(draft.scenario)
    if (scenario[1] !== null) return fail(scenario[1])
    if (!RuntimeCaptureIdentity.isSession(draft.session_id)) {
      return fail("runtime capture session id is invalid")
    }
    if (!(RUNTIME_SESSION_STATUSES as readonly unknown[]).includes(draft.status)) {
      return fail("runtime capture session status is invalid")
    }
    const observations = this.observations(draft.observations)
    if (observations[1] !== null) return fail(observations[1])
    const ordered = this.withEnvironmentRedaction(
      scenario[0],
      RuntimeCaptureArtifactOrder.observations(observations[0]),
    )
    const scenarioHash = this.scenarioHash(scenario[0])
    const chain = RuntimeCaptureChain.build(scenario[0].id, scenarioHash, draft.session_id, ordered)
    const session: RuntimeCaptureSession = {
      id: draft.session_id,
      scenario_id: scenario[0].id,
      binding: {
        commit: draft.snapshot.commit,
        snapshot_id: draft.snapshot.snapshot_id,
        analyzer_version: draft.snapshot.analyzer_version,
        scenario_hash: scenarioHash,
        session_hash: chain.sessionHash,
      },
      status: draft.status,
      observations: ordered.map((observation) => observation.id),
    }
    const dataset = this.validator.dataset({
      version: RUNTIME_CAPTURE_SCHEMA_VERSION,
      sessions: [session],
      observations: ordered,
    })
    if (dataset[1] !== null) return fail(dataset[1])
    const manifest: RuntimeCaptureManifest = {
      version: RUNTIME_CAPTURE_SCHEMA_VERSION,
      schema_version: RUNTIME_CAPTURE_SCHEMA_VERSION,
      commit: session.binding.commit,
      snapshot_id: session.binding.snapshot_id,
      analyzer_version: session.binding.analyzer_version,
      scenario_id: session.scenario_id,
      session_id: session.id,
      scenario_hash: session.binding.scenario_hash,
      session_hash: session.binding.session_hash,
      artifacts: {},
      hash_chain: chain.entries,
    }

    return ok({ session, observations: ordered, manifest })
  }

  static serializeLocal(bundle: RuntimeCaptureBundle): RuntimeCaptureFiles {
    const observations = RuntimeCaptureArtifactOrder.observations(bundle.observations)
    const session = RuntimeCaptureArtifactOrder.session(bundle.session, observations)
    const sessionContent = CanonicalJson.document({
      version: RUNTIME_CAPTURE_SCHEMA_VERSION,
      session,
    })
    const observationsContent = RuntimeCaptureArtifactOrder.observationsContent(observations)
    const artifacts = RuntimeCaptureChain.artifactHashes({
      "session.json": sessionContent,
      "observations.ndjson": observationsContent,
    })
    const manifest = RuntimeCaptureArtifactOrder.manifest(bundle.manifest, artifacts)

    return {
      manifest,
      files: {
        "session.json": sessionContent,
        "observations.ndjson": observationsContent,
        "manifest.json": CanonicalJson.document(manifest),
      },
    }
  }

  static serializePromoted(
    scenario: RuntimeCaptureScenario,
    bundle: RuntimeCaptureBundle,
  ): Result<RuntimeCaptureFiles, string> {
    const validated = this.scenarios.structure(scenario)
    if (validated[1] !== null) return fail(validated[1])
    if (this.scenarioHash(validated[0]) !== bundle.manifest.scenario_hash) {
      return fail("runtime capture scenario does not match its captured scenario hash")
    }
    const observations = RuntimeCaptureArtifactOrder.observations(bundle.observations)
    const session = RuntimeCaptureArtifactOrder.session(bundle.session, observations)
    const scenarioContent = CanonicalJson.document({
      version: RUNTIME_CAPTURE_SCHEMA_VERSION,
      scenario: validated[0],
      session,
    })
    const observationsContent = RuntimeCaptureArtifactOrder.observationsContent(observations)
    const artifacts = RuntimeCaptureChain.artifactHashes({
      "scenario.json": scenarioContent,
      "observations.ndjson": observationsContent,
    })
    const manifest = RuntimeCaptureArtifactOrder.manifest(bundle.manifest, artifacts)

    return ok({
      manifest,
      files: {
        "scenario.json": scenarioContent,
        "observations.ndjson": observationsContent,
        "manifest.json": CanonicalJson.document(manifest),
      },
    })
  }

  private static withEnvironmentRedaction(
    scenario: RuntimeCaptureScenario,
    observations: RuntimeObservation[],
  ): RuntimeObservation[] {
    const environmentNames = RuntimeCaptureRedactor.environment(scenario.env_allowlist)
    if (environmentNames.length === 0) return observations
    return observations.map((observation) =>
      observation.redactions.includes("environment-values")
        ? observation
        : { ...observation, redactions: [...observation.redactions, "environment-values"] },
    )
  }

  private static observations(values: RuntimeObservation[]): Result<RuntimeObservation[], string> {
    const validated: RuntimeObservation[] = []
    for (const value of values) {
      const result = this.validator.observation(value)
      if (result[1] !== null) return fail(result[1])
      validated.push(result[0])
    }

    return ok(validated)
  }
}
