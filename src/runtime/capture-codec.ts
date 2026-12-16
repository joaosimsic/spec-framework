import { attempt, fail, ok, type Result } from "../core/result"
import { RuntimeCaptureArtifactValidator } from "./capture-artifact-validator"
import { RuntimeCaptureArtifacts } from "./capture-artifacts"
import { RuntimeCaptureChain } from "./capture-chain"
import { RuntimeCaptureHash } from "./capture-hash"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import {
  RUNTIME_CAPTURE_SCHEMA_VERSION,
  type RuntimeCaptureBundle,
  type RuntimeCaptureManifest,
} from "./capture-types"

export interface RuntimeCaptureDecodedPromoted {
  scenario: RuntimeCaptureScenario
  bundle: RuntimeCaptureBundle
}

export class RuntimeCaptureCodec {
  private static readonly validator = new RuntimeCaptureArtifactValidator()

  static decodeLocal(
    files: Record<string, string>,
    scenario?: RuntimeCaptureScenario,
  ): Result<RuntimeCaptureBundle, string> {
    const manifest = this.parseManifest(files["manifest.json"])
    if (manifest[1] !== null) return fail(manifest[1])
    const artifactError = this.artifactError(manifest[0], files, [
      "session.json",
      "observations.ndjson",
    ])
    if (artifactError !== null) return fail(artifactError)
    const parsedSession = this.parseJson(files["session.json"], "session.json")
    if (parsedSession[1] !== null) return fail(parsedSession[1])
    const session = this.validator.sessionFile(parsedSession[0])
    if (session[1] !== null) return fail(session[1])
    const observations = this.observations(files["observations.ndjson"])
    if (observations[1] !== null) return fail(observations[1])
    const bundle = this.bundle(session[0], observations[0], manifest[0])
    if (bundle[1] !== null) return fail(bundle[1])
    if (scenario === undefined) return ok(bundle[0])
    const scenarioHash = RuntimeCaptureArtifacts.scenarioHash(scenario)
    if (scenario.id !== session[0].scenario_id || scenarioHash !== manifest[0].scenario_hash) {
      return fail("runtime capture scenario does not match its captured scenario hash")
    }

    return ok(bundle[0])
  }

  static decodePromoted(
    files: Record<string, string>,
  ): Result<RuntimeCaptureDecodedPromoted, string> {
    const manifest = this.parseManifest(files["manifest.json"])
    if (manifest[1] !== null) return fail(manifest[1])
    const artifactError = this.artifactError(manifest[0], files, [
      "scenario.json",
      "observations.ndjson",
    ])
    if (artifactError !== null) return fail(artifactError)
    const parsedScenario = this.parseJson(files["scenario.json"], "scenario.json")
    if (parsedScenario[1] !== null) return fail(parsedScenario[1])
    const promoted = this.validator.promoted(parsedScenario[0])
    if (promoted[1] !== null) return fail(promoted[1])
    const observations = this.observations(files["observations.ndjson"])
    if (observations[1] !== null) return fail(observations[1])
    const bundle = this.bundle(promoted[0].session, observations[0], manifest[0])
    if (bundle[1] !== null) return fail(bundle[1])
    const scenarioHash = RuntimeCaptureArtifacts.scenarioHash(promoted[0].scenario)
    if (
      scenarioHash !== manifest[0].scenario_hash ||
      scenarioHash !== promoted[0].session.binding.scenario_hash
    ) {
      return fail("promoted runtime scenario hash does not match its manifest")
    }

    return ok({ scenario: promoted[0].scenario, bundle: bundle[0] })
  }

  private static bundle(
    session: RuntimeCaptureBundle["session"],
    observations: RuntimeCaptureBundle["observations"],
    manifest: RuntimeCaptureManifest,
  ): Result<RuntimeCaptureBundle, string> {
    const bindingError = this.bindingError(session, manifest)
    if (bindingError !== null) return fail(bindingError)
    const dataset = this.validator.dataset({
      version: RUNTIME_CAPTURE_SCHEMA_VERSION,
      sessions: [session],
      observations,
    })
    if (dataset[1] !== null) return fail(dataset[1])
    const chain = RuntimeCaptureChain.verify(
      session.scenario_id,
      manifest.scenario_hash,
      session.id,
      observations,
      manifest.hash_chain,
      manifest.session_hash,
    )
    if (chain[1] !== null) return fail(chain[1])

    return ok({ session, observations, manifest })
  }

  private static bindingError(
    session: RuntimeCaptureBundle["session"],
    manifest: RuntimeCaptureManifest,
  ): string | null {
    const binding = session.binding
    if (
      manifest.scenario_id !== session.scenario_id ||
      manifest.session_id !== session.id ||
      manifest.commit !== binding.commit ||
      manifest.snapshot_id !== binding.snapshot_id ||
      manifest.analyzer_version !== binding.analyzer_version ||
      manifest.scenario_hash !== binding.scenario_hash ||
      manifest.session_hash !== binding.session_hash
    ) {
      return "runtime capture manifest does not match its session binding"
    }

    return null
  }

  private static parseManifest(value: string | undefined): Result<RuntimeCaptureManifest, string> {
    const parsed = this.parseJson(value, "manifest.json")
    if (parsed[1] !== null) return fail(parsed[1])
    return this.validator.manifest(parsed[0])
  }

  private static parseJson(value: string | undefined, name: string): Result<unknown, string> {
    if (value === undefined) return fail(`${name} is missing`)
    const parsed = attempt(() => JSON.parse(value) as unknown)
    if (parsed[1] !== null) return fail(`${name} is invalid JSON`)

    return parsed
  }

  private static observations(
    value: string | undefined,
  ): Result<RuntimeCaptureBundle["observations"], string> {
    if (value === undefined) return fail("observations.ndjson is missing")
    const lines = value.split("\n").filter((line) => line.trim() !== "")
    const observations: RuntimeCaptureBundle["observations"] = []
    for (const line of lines) {
      const parsed = attempt(() => JSON.parse(line) as unknown)
      if (parsed[1] !== null) return fail("observations.ndjson contains invalid JSON")
      const validated = this.validator.observation(parsed[0])
      if (validated[1] !== null) return fail(validated[1])
      observations.push(validated[0])
    }

    return ok([...observations].sort((left, right) => left.sequence - right.sequence))
  }

  private static artifactError(
    manifest: RuntimeCaptureManifest,
    files: Record<string, string>,
    expectedNames: string[],
  ): string | null {
    const names = Object.keys(manifest.artifacts).sort()
    if (JSON.stringify(names) !== JSON.stringify([...expectedNames].sort())) {
      return "runtime capture manifest artifact list does not match its layout"
    }
    for (const name of expectedNames) {
      const content = files[name]
      if (content === undefined) return `${name} is missing`
      const hash = RuntimeCaptureHash.sha256(content)
      if (manifest.artifacts[name] !== hash) {
        return `runtime capture artifact ${name} does not match its manifest hash`
      }
    }

    return null
  }
}
