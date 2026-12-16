import { join } from "node:path"
import { fail, ok, type Result } from "../core/result"
import { RuntimeCaptureArtifacts } from "./capture-artifacts"
import { RuntimeCaptureCodec } from "./capture-codec"
import { RuntimeCaptureFileSystem } from "./capture-file-system"
import { RuntimeCaptureIdentity } from "./capture-hash"
import { RuntimeCaptureScenarioValidator } from "./capture-scenario-validator"
import type { RuntimeCaptureScenario } from "./capture-scenario"
import {
  type RuntimeCaptureBundle,
  type RuntimeCaptureCatalogEntry,
  type RuntimeCaptureInspection,
  type RuntimeCaptureLoaded,
  type RuntimeCaptureManifest,
  type RuntimeCaptureSessionDraft,
  type RuntimeCaptureSnapshotRef,
  type RuntimeCaptureSource,
  type RuntimeCaptureStaleness,
} from "./capture-types"

export interface RuntimeCaptureReadOptions {
  scenario?: RuntimeCaptureScenario
  current?: RuntimeCaptureSnapshotRef
}

interface CaptureProbe {
  inspection: RuntimeCaptureInspection
  loaded: RuntimeCaptureLoaded | null
}

export class RuntimeCaptureStore {
  private static readonly scenarios = new RuntimeCaptureScenarioValidator()
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly root: string) {}

  localDirectory(scenarioId: string, sessionId: string): string {
    return join(this.root, ".spec", "runtime", scenarioId, sessionId)
  }

  promotedDirectory(scenarioId: string): string {
    return join(this.root, "scenarios", scenarioId)
  }

  writeLocal(draft: RuntimeCaptureSessionDraft): Promise<Result<RuntimeCaptureLoaded, string>> {
    return this.serialize(() => this.writeLocalUnlocked(draft))
  }

  saveLocal(draft: RuntimeCaptureSessionDraft): Promise<Result<RuntimeCaptureLoaded, string>> {
    return this.serialize(() => this.saveLocalUnlocked(draft))
  }

  private async writeLocalUnlocked(
    draft: RuntimeCaptureSessionDraft,
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    const bundle = RuntimeCaptureArtifacts.buildSession(draft)
    if (bundle[1] !== null) return fail(bundle[1])
    const directory = this.localDirectory(draft.scenario.id, draft.session_id)
    if (await RuntimeCaptureFileSystem.exists(join(directory, "manifest.json"))) {
      return fail("runtime capture session already exists")
    }
    return this.persistLocal(draft, bundle[0])
  }

  private async saveLocalUnlocked(
    draft: RuntimeCaptureSessionDraft,
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    const bundle = RuntimeCaptureArtifacts.buildSession(draft)
    if (bundle[1] !== null) return fail(bundle[1])
    const directory = this.localDirectory(draft.scenario.id, draft.session_id)
    if (await RuntimeCaptureFileSystem.exists(join(directory, "manifest.json"))) {
      const existing = await this.probeLocal(draft.scenario.id, draft.session_id, {
        scenario: draft.scenario,
      })
      if (existing.loaded === null) {
        return fail(existing.inspection.reasons[0] ?? "runtime capture session cannot be updated")
      }
      const binding = existing.loaded.session.binding
      const scenarioHash = RuntimeCaptureArtifacts.scenarioHash(draft.scenario)
      if (
        binding.commit !== draft.snapshot.commit ||
        binding.snapshot_id !== draft.snapshot.snapshot_id ||
        binding.analyzer_version !== draft.snapshot.analyzer_version ||
        binding.scenario_hash !== scenarioHash
      ) {
        return fail("runtime capture session binding cannot change")
      }
    }
    return this.persistLocal(draft, bundle[0])
  }

  private async persistLocal(
    draft: RuntimeCaptureSessionDraft,
    bundle: RuntimeCaptureBundle,
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    const serialized = RuntimeCaptureArtifacts.serializeLocal(bundle)
    const directory = this.localDirectory(draft.scenario.id, draft.session_id)
    const written = await RuntimeCaptureFileSystem.writeFiles(directory, serialized.files)
    if (written[1] !== null) return fail(written[1])
    return ok({
      source: "local",
      scenario_id: draft.scenario.id,
      session_id: draft.session_id,
      scenario: draft.scenario,
      session: bundle.session,
      observations: bundle.observations,
      manifest: serialized.manifest,
      integrity: "valid",
      staleness: "current",
    })
  }

  readLocal(
    scenarioId: string,
    sessionId: string,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    return this.serialize(() => this.readLocalUnlocked(scenarioId, sessionId, options))
  }

  private async readLocalUnlocked(
    scenarioId: string,
    sessionId: string,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    const invalid = this.idError(scenarioId, sessionId)
    if (invalid !== null) return fail(invalid)
    const probe = await this.probeLocal(scenarioId, sessionId, options)
    if (probe.loaded === null)
      return fail(probe.inspection.reasons[0] ?? "runtime capture session unavailable")
    return ok(probe.loaded)
  }

  deleteLocal(scenarioId: string, sessionId: string): Promise<Result<true, string>> {
    return this.serialize(async () => {
      const invalid = this.idError(scenarioId, sessionId)
      if (invalid !== null) return fail(invalid)
      const directory = this.localDirectory(scenarioId, sessionId)
      if (!(await RuntimeCaptureFileSystem.exists(directory))) {
        return fail("runtime capture session not found")
      }
      return RuntimeCaptureFileSystem.remove(directory)
    })
  }

  listLocal(
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureInspection[], string>> {
    return this.serialize(async () => {
      const catalog = await this.catalogLocalUnlocked(current)
      if (catalog[1] !== null) return fail(catalog[1])
      return ok(catalog[0].map((entry) => entry.inspection))
    })
  }

  catalogLocal(
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureCatalogEntry[], string>> {
    return this.serialize(() => this.catalogLocalUnlocked(current))
  }

  private async catalogLocalUnlocked(
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureCatalogEntry[], string>> {
    const scenarioDirectories = await RuntimeCaptureFileSystem.directories(
      join(this.root, ".spec", "runtime"),
    )
    if (scenarioDirectories[1] !== null) return fail(scenarioDirectories[1])
    const entries: RuntimeCaptureCatalogEntry[] = []
    for (const scenarioId of scenarioDirectories[0]) {
      if (!RuntimeCaptureScenarioValidator.validScenarioId(scenarioId)) continue
      const probes = await this.probeScenarioSessions(scenarioId, current)
      entries.push(...probes.map((probe) => this.entry(probe)))
    }
    return ok(
      entries.sort((left, right) => this.compareInspection(left.inspection, right.inspection)),
    )
  }

  promote(
    scenarioId: string,
    sessionId: string,
    scenario: RuntimeCaptureScenario,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    return this.serialize(() => this.promoteUnlocked(scenarioId, sessionId, scenario, options))
  }

  private async promoteUnlocked(
    scenarioId: string,
    sessionId: string,
    scenario: RuntimeCaptureScenario,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    const invalid = this.idError(scenarioId, sessionId)
    if (invalid !== null) return fail(invalid)
    const probe = await this.probeLocal(scenarioId, sessionId, { scenario })
    if (probe.loaded === null)
      return fail(probe.inspection.reasons[0] ?? "runtime capture session unavailable")
    const serialized = RuntimeCaptureArtifacts.serializePromoted(scenario, {
      session: probe.loaded.session,
      observations: probe.loaded.observations,
      manifest: probe.loaded.manifest,
    })
    if (serialized[1] !== null) return fail(serialized[1])
    const directory = this.promotedDirectory(scenarioId)
    if (await RuntimeCaptureFileSystem.exists(directory))
      return fail("promoted runtime scenario already exists")
    const written = await RuntimeCaptureFileSystem.writeFiles(directory, serialized[0].files)
    if (written[1] !== null) return fail(written[1])
    return this.readPromotedUnlocked(scenarioId, options)
  }

  readPromoted(
    scenarioId: string,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    return this.serialize(() => this.readPromotedUnlocked(scenarioId, options))
  }

  private async readPromotedUnlocked(
    scenarioId: string,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    if (!RuntimeCaptureScenarioValidator.validScenarioId(scenarioId)) {
      return fail("runtime capture scenario id is invalid")
    }
    const probe = await this.probePromoted(scenarioId, options)
    if (probe.loaded === null)
      return fail(probe.inspection.reasons[0] ?? "promoted runtime scenario unavailable")
    return ok(probe.loaded)
  }

  replayPromoted(
    scenarioId: string,
    options: RuntimeCaptureReadOptions = {},
  ): Promise<Result<RuntimeCaptureLoaded, string>> {
    return this.serialize(() => this.readPromotedUnlocked(scenarioId, options))
  }

  listPromoted(
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureInspection[], string>> {
    return this.serialize(async () => {
      const catalog = await this.catalogPromotedUnlocked(current)
      if (catalog[1] !== null) return fail(catalog[1])
      return ok(catalog[0].map((entry) => entry.inspection))
    })
  }

  catalogPromoted(
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureCatalogEntry[], string>> {
    return this.serialize(() => this.catalogPromotedUnlocked(current))
  }

  private async catalogPromotedUnlocked(
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<Result<RuntimeCaptureCatalogEntry[], string>> {
    const scenarioDirectories = await RuntimeCaptureFileSystem.directories(
      join(this.root, "scenarios"),
    )
    if (scenarioDirectories[1] !== null) return fail(scenarioDirectories[1])
    const valid = scenarioDirectories[0].filter((name) =>
      RuntimeCaptureScenarioValidator.validScenarioId(name),
    )
    const probes = await Promise.all(
      valid.map((scenarioId) => this.probePromoted(scenarioId, { current })),
    )
    return ok(probes.map((probe) => this.entry(probe)))
  }

  private async probeScenarioSessions(
    scenarioId: string,
    current?: RuntimeCaptureSnapshotRef,
  ): Promise<CaptureProbe[]> {
    const scenarioDirectory = join(this.root, ".spec", "runtime", scenarioId)
    const sessionDirectories = await RuntimeCaptureFileSystem.directories(scenarioDirectory)
    if (sessionDirectories[1] !== null) return []
    const sessions = sessionDirectories[0].filter((name) => RuntimeCaptureIdentity.isSession(name))
    return Promise.all(
      sessions.map((sessionId) => this.probeLocal(scenarioId, sessionId, { current })),
    )
  }

  private async probeLocal(
    scenarioId: string,
    sessionId: string,
    options: RuntimeCaptureReadOptions,
  ): Promise<CaptureProbe> {
    const directory = this.localDirectory(scenarioId, sessionId)
    const manifestContent = await RuntimeCaptureFileSystem.read(join(directory, "manifest.json"))
    if (manifestContent[1] !== null || manifestContent[0] === null) {
      return this.failedProbe("local", scenarioId, sessionId, "manifest.json is missing")
    }
    const sessionContent = await RuntimeCaptureFileSystem.read(join(directory, "session.json"))
    const observationsContent = await RuntimeCaptureFileSystem.read(
      join(directory, "observations.ndjson"),
    )
    if (
      sessionContent[1] !== null ||
      sessionContent[0] === null ||
      observationsContent[1] !== null ||
      observationsContent[0] === null
    ) {
      return this.failedProbe(
        "local",
        scenarioId,
        sessionId,
        "runtime capture files are incomplete",
      )
    }
    const decoded = RuntimeCaptureCodec.decodeLocal(
      {
        "manifest.json": manifestContent[0],
        "session.json": sessionContent[0],
        "observations.ndjson": observationsContent[0],
      },
      options.scenario,
    )
    if (decoded[1] !== null) return this.failedProbe("local", scenarioId, sessionId, decoded[1])
    const staleness = this.staleness(decoded[0].manifest, options.current)
    const loaded: RuntimeCaptureLoaded = {
      source: "local",
      scenario_id: scenarioId,
      session_id: sessionId,
      scenario: options.scenario ?? null,
      session: decoded[0].session,
      observations: decoded[0].observations,
      manifest: decoded[0].manifest,
      integrity: "valid",
      staleness,
    }
    return { inspection: this.inspectionFromLoaded(loaded), loaded }
  }

  private async probePromoted(
    scenarioId: string,
    options: RuntimeCaptureReadOptions,
  ): Promise<CaptureProbe> {
    const directory = this.promotedDirectory(scenarioId)
    const manifestContent = await RuntimeCaptureFileSystem.read(join(directory, "manifest.json"))
    if (manifestContent[1] !== null || manifestContent[0] === null) {
      return this.failedProbe("promoted", scenarioId, scenarioId, "manifest.json is missing")
    }
    const scenarioContent = await RuntimeCaptureFileSystem.read(join(directory, "scenario.json"))
    const observationsContent = await RuntimeCaptureFileSystem.read(
      join(directory, "observations.ndjson"),
    )
    if (
      scenarioContent[1] !== null ||
      scenarioContent[0] === null ||
      observationsContent[1] !== null ||
      observationsContent[0] === null
    ) {
      return this.failedProbe(
        "promoted",
        scenarioId,
        scenarioId,
        "promoted scenario files are incomplete",
      )
    }
    const decoded = RuntimeCaptureCodec.decodePromoted({
      "manifest.json": manifestContent[0],
      "scenario.json": scenarioContent[0],
      "observations.ndjson": observationsContent[0],
    })
    if (decoded[1] !== null) {
      return this.failedProbe("promoted", scenarioId, scenarioId, decoded[1])
    }
    const staleness = this.staleness(decoded[0].bundle.manifest, options.current)
    const loaded: RuntimeCaptureLoaded = {
      source: "promoted",
      scenario_id: scenarioId,
      session_id: decoded[0].bundle.session.id,
      scenario: decoded[0].scenario,
      session: decoded[0].bundle.session,
      observations: decoded[0].bundle.observations,
      manifest: decoded[0].bundle.manifest,
      integrity: "valid",
      staleness,
    }
    return { inspection: this.inspectionFromLoaded(loaded), loaded }
  }

  private failedProbe(
    source: RuntimeCaptureSource,
    scenarioId: string,
    sessionId: string,
    reason: string,
  ): CaptureProbe {
    const missing = reason.includes("is missing") || reason.includes("not found")
    return {
      inspection: {
        source,
        scenario_id: scenarioId,
        session_id: sessionId,
        integrity: missing ? "missing" : "tampered",
        staleness: "unknown",
        reasons: [reason],
        manifest: null,
      },
      loaded: null,
    }
  }

  private inspectionFromLoaded(loaded: RuntimeCaptureLoaded): RuntimeCaptureInspection {
    return {
      source: loaded.source,
      scenario_id: loaded.scenario_id,
      session_id: loaded.session_id,
      integrity: "valid",
      staleness: loaded.staleness,
      reasons: [],
      manifest: loaded.manifest,
    }
  }

  private entry(probe: CaptureProbe): RuntimeCaptureCatalogEntry {
    return {
      inspection: probe.inspection,
      scenario: probe.loaded?.scenario ?? null,
      session: probe.loaded?.session ?? null,
      observations: probe.loaded?.observations ?? [],
    }
  }

  private staleness(
    manifest: RuntimeCaptureManifest,
    current?: RuntimeCaptureSnapshotRef,
  ): RuntimeCaptureStaleness {
    if (current === undefined) return "unknown"
    if (
      manifest.commit === current.commit &&
      manifest.snapshot_id === current.snapshot_id &&
      manifest.analyzer_version === current.analyzer_version
    ) {
      return "current"
    }
    return "stale"
  }

  private serialize<Value>(
    operation: () => Promise<Result<Value, string>>,
  ): Promise<Result<Value, string>> {
    const run = this.queue.then(operation)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private idError(scenarioId: string, sessionId: string): string | null {
    if (!RuntimeCaptureScenarioValidator.validScenarioId(scenarioId)) {
      return "runtime capture scenario id is invalid"
    }
    if (!RuntimeCaptureIdentity.isSession(sessionId)) {
      return "runtime capture session id is invalid"
    }
    return null
  }

  private compareInspection(
    left: RuntimeCaptureInspection,
    right: RuntimeCaptureInspection,
  ): number {
    return `${left.scenario_id}\u0000${left.session_id}`.localeCompare(
      `${right.scenario_id}\u0000${right.session_id}`,
    )
  }
}
