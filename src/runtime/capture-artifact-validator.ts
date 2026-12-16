import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureHash, RuntimeCaptureIdentity } from "./capture-hash"
import { RUNTIME_CAPTURE_ADAPTERS } from "./capture-scenario"
import { RuntimeCaptureScenarioValidator } from "./capture-scenario-validator"
import {
  RUNTIME_CAPTURE_SCHEMA_VERSION,
  RUNTIME_OBSERVATION_RESULTS,
  RUNTIME_OBSERVATION_STEP_KINDS,
  RUNTIME_SESSION_STATUSES,
  type RuntimeCaptureDataset,
  type RuntimeCaptureManifest,
  type RuntimeCapturePromotedScenario,
  type RuntimeCaptureSession,
  type RuntimeObservation,
} from "./capture-types"

const SESSION_KEYS = ["id", "scenario_id", "binding", "status", "observations"]
const BINDING_KEYS = ["commit", "snapshot_id", "analyzer_version", "scenario_hash", "session_hash"]
const OBSERVATION_KEYS = [
  "id",
  "session_id",
  "sequence",
  "basis",
  "input",
  "steps",
  "result",
  "unknowns",
  "redactions",
]
const INPUT_KEYS = ["adapter", "summary", "hash"]
const STEP_KEYS = ["kind", "ref", "linked", "summary", "unknown_reason", "timing_ms"]
const RESULT_KEYS = ["status", "summary"]
const MANIFEST_KEYS = [
  "version",
  "schema_version",
  "commit",
  "snapshot_id",
  "analyzer_version",
  "scenario_id",
  "session_id",
  "scenario_hash",
  "session_hash",
  "artifacts",
  "hash_chain",
]
const CHAIN_KEYS = ["sequence", "observation_id", "observation_hash", "chain_hash"]
const SESSION_FILE_KEYS = ["version", "session"]
const PROMOTED_KEYS = ["version", "scenario", "session"]

export class RuntimeCaptureArtifactValidator {
  private readonly scenarios = new RuntimeCaptureScenarioValidator()

  session(value: unknown): Result<RuntimeCaptureSession, string> {
    if (!this.isRecord(value)) return fail("runtime capture session must be an object")
    const keyError = this.exactKeys(value, SESSION_KEYS)
    if (keyError !== null) return fail(`runtime capture session ${keyError}`)
    const error = this.sessionFieldsError(value)
    if (error !== null) return fail(error)

    return ok(value as unknown as RuntimeCaptureSession)
  }

  observation(value: unknown): Result<RuntimeObservation, string> {
    if (!this.isRecord(value)) return fail("runtime observation must be an object")
    const keyError = this.exactKeys(value, OBSERVATION_KEYS)
    if (keyError !== null) return fail(`runtime observation ${keyError}`)
    const error =
      this.observationIdentityError(value) ??
      this.inputError(value["input"]) ??
      this.stepsError(value["steps"]) ??
      this.resultError(value["result"]) ??
      this.stringListError(value["unknowns"], "unknowns") ??
      this.stringListError(value["redactions"], "redactions")
    if (error !== null) return fail(error)

    return ok(value as unknown as RuntimeObservation)
  }

  dataset(value: unknown): Result<RuntimeCaptureDataset, string> {
    if (!this.isRecord(value)) return fail("runtime capture dataset must be an object")
    const keyError = this.exactKeys(value, ["version", "sessions", "observations"])
    if (keyError !== null) return fail(`runtime capture dataset ${keyError}`)
    if (value["version"] !== RUNTIME_CAPTURE_SCHEMA_VERSION) {
      return fail("unsupported runtime capture dataset version")
    }
    if (!Array.isArray(value["sessions"]) || !Array.isArray(value["observations"])) {
      return fail("runtime capture dataset must contain sessions and observations")
    }
    const sessions = this.sessions(value["sessions"])
    if (sessions[1] !== null) return fail(sessions[1])
    const observations = this.observations(value["observations"])
    if (observations[1] !== null) return fail(observations[1])
    const consistency = this.datasetConsistency(sessions[0], observations[0])
    if (consistency !== null) return fail(consistency)

    return ok(value as unknown as RuntimeCaptureDataset)
  }

  manifest(value: unknown): Result<RuntimeCaptureManifest, string> {
    if (!this.isRecord(value)) return fail("runtime capture manifest must be an object")
    const keyError = this.exactKeys(value, MANIFEST_KEYS)
    if (keyError !== null) return fail(`runtime capture manifest ${keyError}`)
    const error = this.manifestFieldsError(value)
    if (error !== null) return fail(error)
    const artifactsError = this.artifactsError(value["artifacts"])
    if (artifactsError !== null) return fail(artifactsError)
    const chainError = this.chainError(value["hash_chain"])
    if (chainError !== null) return fail(chainError)

    return ok(value as unknown as RuntimeCaptureManifest)
  }

  sessionFile(value: unknown): Result<RuntimeCaptureSession, string> {
    if (!this.isRecord(value)) return fail("runtime capture session file must be an object")
    const keyError = this.exactKeys(value, SESSION_FILE_KEYS)
    if (keyError !== null) return fail(`runtime capture session file ${keyError}`)
    if (value["version"] !== RUNTIME_CAPTURE_SCHEMA_VERSION) {
      return fail("unsupported runtime capture session file version")
    }

    return this.session(value["session"])
  }

  promoted(value: unknown): Result<RuntimeCapturePromotedScenario, string> {
    if (!this.isRecord(value)) return fail("promoted runtime scenario must be an object")
    const keyError = this.exactKeys(value, PROMOTED_KEYS)
    if (keyError !== null) return fail(`promoted runtime scenario ${keyError}`)
    if (value["version"] !== RUNTIME_CAPTURE_SCHEMA_VERSION) {
      return fail("unsupported promoted runtime scenario version")
    }
    const scenario = this.scenarios.structure(value["scenario"])
    if (scenario[1] !== null) return fail(scenario[1])
    const session = this.session(value["session"])
    if (session[1] !== null) return fail(session[1])
    if (session[0].scenario_id !== scenario[0].id) {
      return fail("promoted runtime scenario and session do not match")
    }

    return ok(value as unknown as RuntimeCapturePromotedScenario)
  }

  references(dataset: RuntimeCaptureDataset, knownIds: Set<string>): Result<true, string> {
    for (const observation of dataset.observations) {
      const missing = observation.steps.find((step) => step.ref !== null && !knownIds.has(step.ref))
      if (missing !== undefined) {
        return fail(
          `runtime observation ${observation.id} references missing static identity ${missing.ref}`,
        )
      }
    }

    return ok(true)
  }

  private sessionFieldsError(value: Record<string, unknown>): string | null {
    if (typeof value["id"] !== "string" || !RuntimeCaptureIdentity.isSession(value["id"])) {
      return "runtime capture session has invalid id"
    }
    if (
      typeof value["scenario_id"] !== "string" ||
      !RuntimeCaptureScenarioValidator.validScenarioId(value["scenario_id"])
    ) {
      return "runtime capture session has invalid scenario_id"
    }
    const bindingError = this.bindingError(value["binding"])
    if (bindingError !== null) return bindingError
    if (!(RUNTIME_SESSION_STATUSES as readonly unknown[]).includes(value["status"])) {
      return "runtime capture session has invalid status"
    }
    if (!this.stringArray(value["observations"])) {
      return "runtime capture session has invalid observations"
    }
    if (value["observations"].some((id) => !RuntimeCaptureIdentity.isObservation(id))) {
      return "runtime capture session has invalid observation id"
    }
    if (new Set(value["observations"]).size !== value["observations"].length) {
      return "runtime capture session has duplicate observation ids"
    }

    return null
  }

  private bindingError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime capture session has no binding"
    const keyError = this.exactKeys(value, BINDING_KEYS)
    if (keyError !== null) return `runtime capture session binding ${keyError}`
    if (
      !this.nonEmptyString(value["commit"]) ||
      !this.nonEmptyString(value["snapshot_id"]) ||
      !this.nonEmptyString(value["analyzer_version"])
    ) {
      return "runtime capture session binding is incomplete"
    }
    if (
      typeof value["scenario_hash"] !== "string" ||
      !RuntimeCaptureHash.isSha256(value["scenario_hash"])
    ) {
      return "runtime capture session has invalid scenario_hash"
    }
    if (
      typeof value["session_hash"] !== "string" ||
      !RuntimeCaptureHash.isSha256(value["session_hash"])
    ) {
      return "runtime capture session has invalid session_hash"
    }

    return null
  }

  private observationIdentityError(value: Record<string, unknown>): string | null {
    if (typeof value["id"] !== "string" || !RuntimeCaptureIdentity.isObservation(value["id"])) {
      return "runtime observation has invalid id"
    }
    if (
      typeof value["session_id"] !== "string" ||
      !RuntimeCaptureIdentity.isSession(value["session_id"])
    ) {
      return "runtime observation has invalid session_id"
    }
    if (!this.positiveInteger(value["sequence"])) {
      return "runtime observation sequence must be a positive integer"
    }
    if (value["basis"] !== "observed") return "runtime observation basis must be observed"

    return null
  }

  private inputError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime observation has no input"
    const keyError = this.exactKeys(value, INPUT_KEYS)
    if (keyError !== null) return `runtime observation input ${keyError}`
    if (!(RUNTIME_CAPTURE_ADAPTERS as readonly unknown[]).includes(value["adapter"])) {
      return "runtime observation input has invalid adapter"
    }
    if (!this.nonEmptyString(value["summary"])) {
      return "runtime observation input has no summary"
    }
    if (typeof value["hash"] !== "string" || !RuntimeCaptureHash.isSha256(value["hash"])) {
      return "runtime observation input has invalid hash"
    }

    return null
  }

  private stepsError(value: unknown): string | null {
    if (!Array.isArray(value) || value.length === 0) {
      return "runtime observation has no steps"
    }
    for (const step of value) {
      const error = this.stepError(step)
      if (error !== null) return error
    }

    return null
  }

  private stepError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime observation step must be an object"
    const keyError = this.exactKeys(value, STEP_KEYS)
    if (keyError !== null) return `runtime observation step ${keyError}`
    if (!(RUNTIME_OBSERVATION_STEP_KINDS as readonly unknown[]).includes(value["kind"])) {
      return "runtime observation step has invalid kind"
    }
    if (value["ref"] !== null && !this.nonEmptyString(value["ref"])) {
      return "runtime observation step has invalid ref"
    }
    if (typeof value["linked"] !== "boolean") {
      return "runtime observation step has invalid linked flag"
    }
    if (!this.nonEmptyString(value["summary"])) {
      return "runtime observation step has no summary"
    }
    const reasonError = this.unknownReasonError(value)
    if (reasonError !== null) return reasonError
    if (
      typeof value["timing_ms"] !== "number" ||
      !Number.isFinite(value["timing_ms"]) ||
      value["timing_ms"] < 0
    ) {
      return "runtime observation step has invalid timing_ms"
    }

    return null
  }

  private unknownReasonError(value: Record<string, unknown>): string | null {
    if (value["unknown_reason"] !== null && !this.nonEmptyString(value["unknown_reason"])) {
      return "runtime observation step has invalid unknown_reason"
    }
    if (value["linked"] === true) {
      if (value["ref"] === null || value["unknown_reason"] !== null) {
        return "linked runtime observation step must have a ref and no unknown_reason"
      }
      return null
    }
    if (value["ref"] !== null || value["unknown_reason"] === null) {
      return "unlinked runtime observation step must have no ref and an explicit unknown_reason"
    }

    return null
  }

  private resultError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime observation has no result"
    const keyError = this.exactKeys(value, RESULT_KEYS)
    if (keyError !== null) return `runtime observation result ${keyError}`
    if (!(RUNTIME_OBSERVATION_RESULTS as readonly unknown[]).includes(value["status"])) {
      return "runtime observation result has invalid status"
    }
    if (!this.nonEmptyString(value["summary"])) {
      return "runtime observation result has no summary"
    }

    return null
  }

  private stringListError(value: unknown, name: string): string | null {
    if (!this.stringArray(value)) return `runtime observation has invalid ${name}`
    if (!value.every((item) => item.trim() !== "")) {
      return `runtime observation ${name} entries must be non-empty`
    }

    return null
  }

  private sessions(value: unknown[]): Result<RuntimeCaptureSession[], string> {
    const sessions: RuntimeCaptureSession[] = []
    for (const item of value) {
      const validated = this.session(item)
      if (validated[1] !== null) return fail(validated[1])
      sessions.push(validated[0])
    }
    if (new Set(sessions.map((session) => session.id)).size !== sessions.length) {
      return fail("runtime capture dataset has duplicate session ids")
    }

    return ok(sessions)
  }

  private observations(value: unknown[]): Result<RuntimeObservation[], string> {
    const observations: RuntimeObservation[] = []
    for (const item of value) {
      const validated = this.observation(item)
      if (validated[1] !== null) return fail(validated[1])
      observations.push(validated[0])
    }
    if (new Set(observations.map((item) => item.id)).size !== observations.length) {
      return fail("runtime capture dataset has duplicate observation ids")
    }

    return ok(observations)
  }

  private datasetConsistency(
    sessions: RuntimeCaptureSession[],
    observations: RuntimeObservation[],
  ): string | null {
    if (sessions.length === 0) return "runtime capture dataset has no sessions"
    const sessionById = new Map(sessions.map((session) => [session.id, session]))
    const observationsBySession = new Map<string, RuntimeObservation[]>()
    for (const observation of observations) {
      const session = sessionById.get(observation.session_id)
      if (session === undefined) return "runtime observation references missing session"
      const expectedId = RuntimeCaptureIdentity.observation(
        session.scenario_id,
        session.id,
        observation.sequence,
        observation.input.hash,
      )
      if (observation.id !== expectedId) {
        return `runtime observation ${observation.id} identity does not match its scope`
      }
      const list = observationsBySession.get(session.id) ?? []
      list.push(observation)
      observationsBySession.set(session.id, list)
    }
    for (const session of sessions) {
      const list = [...(observationsBySession.get(session.id) ?? [])].sort(
        (left, right) => left.sequence - right.sequence,
      )
      const sequenceError = this.sequenceError(list)
      if (sequenceError !== null) return sequenceError
      if (JSON.stringify(session.observations) !== JSON.stringify(list.map((item) => item.id))) {
        return `runtime capture session ${session.id} observations do not match its observation list`
      }
    }

    return null
  }

  private sequenceError(observations: RuntimeObservation[]): string | null {
    const matches = observations.every((observation, index) => observation.sequence === index + 1)
    if (!matches) return "runtime observation sequences must be sequential from 1"

    return null
  }

  private manifestFieldsError(value: Record<string, unknown>): string | null {
    if (value["version"] !== RUNTIME_CAPTURE_SCHEMA_VERSION) {
      return "unsupported runtime capture manifest version"
    }
    if (value["schema_version"] !== RUNTIME_CAPTURE_SCHEMA_VERSION) {
      return "unsupported runtime capture schema_version"
    }
    if (
      !this.nonEmptyString(value["commit"]) ||
      !this.nonEmptyString(value["snapshot_id"]) ||
      !this.nonEmptyString(value["analyzer_version"])
    ) {
      return "runtime capture manifest binding is incomplete"
    }
    if (
      typeof value["scenario_id"] !== "string" ||
      !RuntimeCaptureScenarioValidator.validScenarioId(value["scenario_id"])
    ) {
      return "runtime capture manifest has invalid scenario_id"
    }
    if (
      typeof value["session_id"] !== "string" ||
      !RuntimeCaptureIdentity.isSession(value["session_id"])
    ) {
      return "runtime capture manifest has invalid session_id"
    }
    const hashes = [value["scenario_hash"], value["session_hash"]]
    if (hashes.some((hash) => typeof hash !== "string" || !RuntimeCaptureHash.isSha256(hash))) {
      return "runtime capture manifest has invalid scenario or session hash"
    }

    return null
  }

  private artifactsError(value: unknown): string | null {
    if (!this.isRecord(value)) return "runtime capture manifest has no artifacts"
    if (Object.keys(value).length === 0) return "runtime capture manifest has no artifact hashes"
    for (const [name, hash] of Object.entries(value)) {
      if (name.includes("/") || name === "" || name === "manifest.json") {
        return "runtime capture manifest has invalid artifact name"
      }
      if (typeof hash !== "string" || !RuntimeCaptureHash.isSha256(hash)) {
        return `runtime capture manifest has invalid artifact hash for ${name}`
      }
    }

    return null
  }

  private chainError(value: unknown): string | null {
    if (!Array.isArray(value)) return "runtime capture manifest has no hash chain"
    for (const entry of value) {
      if (!this.isRecord(entry)) return "runtime capture hash chain entry must be an object"
      const keyError = this.exactKeys(entry, CHAIN_KEYS)
      if (keyError !== null) return `runtime capture hash chain entry ${keyError}`
      if (!this.positiveInteger(entry["sequence"])) {
        return "runtime capture hash chain sequence is invalid"
      }
      if (
        typeof entry["observation_id"] !== "string" ||
        !RuntimeCaptureIdentity.isObservation(entry["observation_id"])
      ) {
        return "runtime capture hash chain has invalid observation_id"
      }
      if (
        typeof entry["observation_hash"] !== "string" ||
        !RuntimeCaptureHash.isSha256(entry["observation_hash"]) ||
        typeof entry["chain_hash"] !== "string" ||
        !RuntimeCaptureHash.isSha256(entry["chain_hash"])
      ) {
        return "runtime capture hash chain has invalid hash"
      }
    }

    return null
  }

  private positiveInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isInteger(value) && value > 0
  }

  private exactKeys(value: Record<string, unknown>, allowed: string[]): string | null {
    const extra = Object.keys(value).find((key) => !allowed.includes(key))
    if (extra !== undefined) return `has unknown field ${extra}`
    const missing = allowed.find((key) => !(key in value))
    if (missing !== undefined) return `is missing ${missing}`
    return null
  }

  private stringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string")
  }

  private nonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== ""
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
