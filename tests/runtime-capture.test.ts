import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SpecFrameworkConfigLoader } from "../src/config"
import { CanonicalJson } from "../src/core/canonical-json"
import {
  RuntimeCaptureArtifactValidator,
  RuntimeCaptureArtifacts,
  RuntimeCaptureCodec,
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureRedactor,
  RuntimeCaptureScenarioValidator,
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeCaptureSnapshotRef,
  type RuntimeObservation,
  type RuntimeObservationInput,
  type RuntimeObservationStep,
} from "../src/runtime"

function scenario(overrides: Partial<RuntimeCaptureScenario> = {}): RuntimeCaptureScenario {
  return {
    id: "SCN-checkout-smoke",
    name: "checkout smoke",
    kind: "start",
    command: "bun",
    args: ["run", "src/server.ts"],
    cwd: ".",
    env_allowlist: ["NODE_ENV", "PORT"],
    readiness: {
      kind: "http",
      target: "http://127.0.0.1:3000/health",
      timeout_ms: 30000,
    },
    stop: { signal: "SIGTERM", timeout_ms: 5000 },
    adapters: ["http", "cli", "queue"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: ["127.0.0.1:3000"],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 300000 },
    },
    ...overrides,
  }
}

function snapshot(overrides: Partial<RuntimeCaptureSnapshotRef> = {}): RuntimeCaptureSnapshotRef {
  return {
    commit: "a1b2c3d",
    snapshot_id: "SNAP-1",
    analyzer_version: "2",
    ...overrides,
  }
}

function observationInput(
  adapter: "http" | "cli" | "queue",
  summary: string,
  rawValue: string,
): RuntimeObservationInput {
  return RuntimeCaptureRedactor.input(adapter, summary, rawValue)
}

function step(overrides: Partial<RuntimeObservationStep> = {}): RuntimeObservationStep {
  return {
    kind: "call",
    ref: "SYM-src/checkout.ts#handler",
    linked: true,
    summary: "checkoutHandler()",
    unknown_reason: null,
    timing_ms: 4,
    ...overrides,
  }
}

function observation(
  scenarioId: string,
  sessionId: string,
  sequence: number,
  input: RuntimeObservationInput,
  overrides: Partial<RuntimeObservation> = {},
): RuntimeObservation {
  return {
    id: RuntimeCaptureIdentity.observation(scenarioId, sessionId, sequence, input.hash),
    session_id: sessionId,
    sequence,
    basis: "observed",
    input,
    steps: [step()],
    result: { status: "ok", summary: "201 Created" },
    unknowns: [],
    redactions: ["authorization", "request-body"],
    ...overrides,
  }
}

function sessionIdFor(seed = "seed-1"): string {
  return RuntimeCaptureIdentity.session("SCN-checkout-smoke", seed)
}

function observationsFor(sessionId: string): RuntimeObservation[] {
  const input = observationInput(
    "http",
    "POST /checkout",
    JSON.stringify({ authorization: "Bearer secret-token", password: "hunter2" }),
  )
  return [observation("SCN-checkout-smoke", sessionId, 1, input)]
}

describe("runtime capture configuration", () => {
  test("loads v2 runnable scenarios alongside coverage scenarios", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-config-"))
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({
        version: 2,
        runtime: {
          scenarios: [{ id: "tests", coverage: "coverage/lcov.info" }, scenario()],
        },
      }),
    )
    const [config, error] = await new SpecFrameworkConfigLoader(root).load()
    expect(error).toBeNull()
    expect(config?.version).toBe(2)
    expect(config?.runtime.scenarios).toHaveLength(2)
    const capture = config?.runtime.scenarios[1]
    expect(capture !== undefined && "kind" in capture).toBe(true)
    if (capture !== undefined && "kind" in capture) {
      expect(capture.sandbox.filesystem).toBe("read-only")
      expect(capture.adapters).toEqual(["http", "cli", "queue"])
      expect(capture.readiness.timeout_ms).toBe(30000)
    }
  })

  test("rejects invalid runnable scenarios and old configuration versions", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-config-invalid-"))
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({
        version: 2,
        runtime: { scenarios: [{ ...scenario(), kind: "attach" }] },
      }),
    )
    expect((await new SpecFrameworkConfigLoader(root).load())[1]).toContain("attach")

    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({ version: 2, runtime: { scenarios: [scenario({ cwd: "../host" })] } }),
    )
    expect((await new SpecFrameworkConfigLoader(root).load())[1]).toContain("cwd")

    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({
        version: 2,
        runtime: { scenarios: [scenario(), scenario({ name: "duplicate" })] },
      }),
    )
    expect((await new SpecFrameworkConfigLoader(root).load())[1]).toContain("unique")

    await writeFile(join(root, "spec-framework.json"), JSON.stringify({ version: 1 }))
    expect((await new SpecFrameworkConfigLoader(root).load())[1]).toContain("version")
  })

  test("validates sandbox policies, allowlists, and commands", () => {
    const validator = new RuntimeCaptureScenarioValidator()
    expect(validator.structure(scenario())[1]).toBeNull()
    expect(validator.structure(scenario({ env_allowlist: ["NODE_ENV=leak"] }))[1]).toContain(
      "env_allowlist",
    )
    expect(
      validator.structure({
        ...scenario(),
        sandbox: { ...scenario().sandbox, network_allowlist: ["", "example.test"] },
      })[1],
    ).toContain("network_allowlist")
    expect(validator.structure({ ...scenario(), command: "" })[1]).toContain("command")
  })
})

describe("runtime capture records and artifacts", () => {
  test("redacts raw inputs and derives stable session and observation identities", () => {
    const raw = JSON.stringify({ authorization: "Bearer secret-token", password: "hunter2" })
    const input = RuntimeCaptureRedactor.input("http", "POST /checkout", raw)
    expect(input.hash).toBe(RuntimeCaptureHash.sha256(raw))
    expect(input.summary).toBe("POST /checkout")
    expect(input.summary).not.toContain("secret-token")
    const body = RuntimeCaptureRedactor.body("request body", raw)
    expect(body).not.toContain("hunter2")
    expect(body).toContain("redacted")
    expect(body).toContain(RuntimeCaptureHash.sha256(raw))
    const headers = RuntimeCaptureRedactor.headers(["authorization", "x-request-id"])
    expect(headers).not.toContain("Bearer")
    expect(RuntimeCaptureRedactor.environment(["API_TOKEN"])).toEqual(["API_TOKEN"])
    expect(RuntimeCaptureRedactor.sinkPayload(raw)).not.toContain("hunter2")

    const sessionId = sessionIdFor()
    expect(sessionId).toBe(sessionIdFor())
    expect(sessionId).toStartWith("CAP-")
    const first = observationInput("http", "POST /checkout", "same-body")
    const second = observationInput("http", "POST /checkout", "other-body")
    expect(RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 1, first.hash)).toBe(
      RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 1, first.hash),
    )
    expect(
      RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 1, first.hash),
    ).not.toBe(RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 2, first.hash))
    expect(
      RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 1, first.hash),
    ).not.toBe(RuntimeCaptureIdentity.observation("SCN-checkout-smoke", sessionId, 1, second.hash))
  })

  test("serializes capture artifacts canonically and independently of record order", () => {
    const scenarioValue = scenario()
    const reversedScenario = Object.fromEntries(
      Object.entries(scenarioValue).reverse(),
    ) as unknown as RuntimeCaptureScenario
    const sessionId = sessionIdFor("canonical-seed")
    const firstInput = observationInput("http", "POST /checkout", "first-body")
    const secondInput = observationInput("cli", "checkout --token secret", "second-body")
    const first = observation("SCN-checkout-smoke", sessionId, 1, firstInput)
    const second = observation("SCN-checkout-smoke", sessionId, 2, secondInput)
    const snapshotValue = snapshot()
    const reversedSnapshot = Object.fromEntries(
      Object.entries(snapshotValue).reverse(),
    ) as unknown as RuntimeCaptureSnapshotRef
    const [bundle, bundleError] = RuntimeCaptureArtifacts.buildSession({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "completed",
      snapshot: snapshotValue,
      observations: [first, second],
    })
    expect(bundleError).toBeNull()
    if (bundle === null) return
    const [reorderedBundle, reorderedError] = RuntimeCaptureArtifacts.buildSession({
      scenario: reversedScenario,
      session_id: sessionId,
      status: "completed",
      snapshot: reversedSnapshot,
      observations: [second, first],
    })
    expect(reorderedError).toBeNull()
    if (reorderedBundle === null) return

    const serialized = RuntimeCaptureArtifacts.serializeLocal(bundle)
    const shuffled = {
      session: reorderedBundle.session,
      observations: [...reorderedBundle.observations].reverse(),
      manifest: {
        ...reorderedBundle.manifest,
        hash_chain: [...reorderedBundle.manifest.hash_chain].reverse(),
      },
    }
    const serializedShuffled = RuntimeCaptureArtifacts.serializeLocal(shuffled)
    expect(serializedShuffled.files).toEqual(serialized.files)
    expect(serializedShuffled.manifest).toEqual(serialized.manifest)
    expect(serialized.files["session.json"]).toBe(
      CanonicalJson.document(JSON.parse(serialized.files["session.json"] ?? "")),
    )
    expect(serialized.files["manifest.json"]).toBe(
      CanonicalJson.document(JSON.parse(serialized.files["manifest.json"] ?? "")),
    )
    expect(serialized.files["observations.ndjson"]?.trim().split("\n")).toHaveLength(2)

    const [promoted, promoteError] = RuntimeCaptureArtifacts.serializePromoted(
      scenarioValue,
      bundle,
    )
    const [reorderedPromoted, reorderedPromoteError] = RuntimeCaptureArtifacts.serializePromoted(
      reversedScenario,
      reorderedBundle,
    )
    expect(promoteError).toBeNull()
    expect(reorderedPromoteError).toBeNull()
    if (promoted === null || reorderedPromoted === null) return
    expect(reorderedPromoted.files).toEqual(promoted.files)
    expect(reorderedPromoted.manifest).toEqual(promoted.manifest)

    const [decoded, decodeError] = RuntimeCaptureCodec.decodeLocal(serialized.files, scenarioValue)
    expect(decodeError).toBeNull()
    expect(decoded?.observations.map((item) => item.sequence)).toEqual([1, 2])
    expect(decoded?.session.observations).toEqual([first.id, second.id])
  })

  test("writes local artifacts with hashes, hash chain, immutable binding, and no raw secrets", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-store-"))
    const store = new RuntimeCaptureStore(root)
    const scenarioValue = scenario()
    const sessionId = sessionIdFor()
    const observations = observationsFor(sessionId)
    const draft = {
      scenario: scenarioValue,
      session_id: sessionId,
      status: "completed" as const,
      snapshot: snapshot(),
      observations,
    }
    const [written, writeError] = await store.writeLocal(draft)
    expect(writeError).toBeNull()
    expect(written?.session.binding.scenario_hash).toBe(
      RuntimeCaptureArtifacts.scenarioHash(scenarioValue),
    )
    expect(RuntimeCaptureHash.isSha256(written?.session.binding.session_hash ?? "")).toBe(true)

    const directory = join(root, ".spec", "runtime", scenarioValue.id, sessionId)
    const manifest = JSON.parse(await readFile(join(directory, "manifest.json"), "utf8")) as {
      artifacts: Record<string, string>
      hash_chain: Array<{ chain_hash: string }>
      session_hash: string
    }
    const sessionFileText = await readFile(join(directory, "session.json"), "utf8")
    const observationsText = await readFile(join(directory, "observations.ndjson"), "utf8")
    expect(manifest.artifacts["session.json"]).toBe(RuntimeCaptureHash.sha256(sessionFileText))
    expect(manifest.artifacts["observations.ndjson"]).toBe(
      RuntimeCaptureHash.sha256(observationsText),
    )
    expect(manifest.hash_chain).toHaveLength(1)
    expect(manifest.hash_chain[0]?.chain_hash).toBe(manifest.session_hash)
    expect(observationsText).not.toContain("secret-token")
    expect(observationsText).not.toContain("hunter2")
    expect(sessionFileText).not.toContain("secret-token")

    const [read, readError] = await store.readLocal(scenarioValue.id, sessionId, {
      scenario: scenarioValue,
      current: snapshot(),
    })
    expect(readError).toBeNull()
    expect(read?.staleness).toBe("current")
    expect(read?.observations[0]?.input.summary).toBe("POST /checkout")
    expect(read?.manifest.hash_chain).toHaveLength(1)

    const [stale, staleError] = await store.readLocal(scenarioValue.id, sessionId, {
      scenario: scenarioValue,
      current: snapshot({ commit: "other-commit" }),
    })
    expect(staleError).toBeNull()
    expect(stale?.staleness).toBe("stale")
    expect((await store.writeLocal(draft))[1]).toContain("already exists")
  })

  test("updates active session artifacts while preserving immutable binding", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-save-"))
    const store = new RuntimeCaptureStore(root)
    const scenarioValue = scenario()
    const sessionId = sessionIdFor("seed-update")
    const initial = await store.writeLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "active",
      snapshot: snapshot(),
      observations: [],
    })
    expect(initial[1]).toBeNull()
    const firstInput = observationInput("cli", "CLI input", "run first")
    const first = observation(scenarioValue.id, sessionId, 1, firstInput, {
      result: { status: "unknown", summary: "delivered" },
    })
    const updated = await store.saveLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "active",
      snapshot: snapshot(),
      observations: [first],
    })
    expect(updated[1]).toBeNull()
    expect(updated[0]?.observations).toHaveLength(1)
    expect(updated[0]?.manifest.hash_chain).toHaveLength(1)

    const secondInput = observationInput("cli", "CLI input", "run second")
    const second = observation(scenarioValue.id, sessionId, 2, secondInput, {
      result: { status: "unknown", summary: "delivered" },
    })
    const stopped = await store.saveLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "stopped",
      snapshot: snapshot(),
      observations: [first, second],
    })
    expect(stopped[1]).toBeNull()
    expect(stopped[0]?.session.status).toBe("stopped")
    expect(stopped[0]?.manifest.hash_chain).toHaveLength(2)
    expect(stopped[0]?.session.binding.session_hash).not.toBe(
      updated[0]?.session.binding.session_hash,
    )

    const mismatch = await store.saveLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "stopped",
      snapshot: snapshot({ commit: "other-commit" }),
      observations: [first, second],
    })
    expect(mismatch[1]).toContain("binding cannot change")

    const directory = join(root, ".spec", "runtime", scenarioValue.id, sessionId)
    await writeFile(join(directory, "observations.ndjson"), "tampered\n")
    const overwrite = await store.saveLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "stopped",
      snapshot: snapshot(),
      observations: [first, second],
    })
    expect(overwrite[1]).not.toBeNull()
  })

  test("rejects tampered or mismatched artifacts while keeping them visible as stale", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-tamper-"))
    const store = new RuntimeCaptureStore(root)
    const scenarioValue = scenario()
    const sessionId = sessionIdFor()
    const observations = observationsFor(sessionId)
    await store.writeLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "completed",
      snapshot: snapshot(),
      observations,
    })
    const directory = join(root, ".spec", "runtime", scenarioValue.id, sessionId)
    const observationsPath = join(directory, "observations.ndjson")
    const original = await readFile(observationsPath, "utf8")
    await writeFile(observationsPath, original.replace("201 Created", "200 OK"))

    const [tampered, tamperError] = await store.readLocal(scenarioValue.id, sessionId, {
      scenario: scenarioValue,
    })
    expect(tampered).toBeNull()
    expect(tamperError).toContain("artifact")
    const [listed] = await store.listLocal()
    expect(listed?.some((entry) => entry.integrity === "tampered")).toBe(true)
    expect(listed?.[0]?.reasons.length).toBeGreaterThan(0)

    const [restored] = await store.writeLocal({
      scenario: scenarioValue,
      session_id: sessionIdFor("seed-2"),
      status: "completed",
      snapshot: snapshot(),
      observations: observationsFor(sessionIdFor("seed-2")),
    })
    expect(restored).not.toBeNull()
    const mismatch = await store.readLocal(scenarioValue.id, sessionIdFor("seed-2"), {
      scenario: scenario({ sandbox: { ...scenarioValue.sandbox, filesystem: "copy" } }),
    })
    expect(mismatch[1]).toContain("scenario")
  })

  test("rejects raw fields, unresolved link inconsistencies, bad references, and bad ids", () => {
    const validator = new RuntimeCaptureArtifactValidator()
    const sessionId = sessionIdFor()
    const input = observationInput("cli", "run checkout", "raw")
    const valid = observation("SCN-checkout-smoke", sessionId, 1, input)
    expect(validator.observation(valid)[1]).toBeNull()
    expect(
      validator.observation({ ...valid, headers: { authorization: "Bearer secret" } })[1],
    ).toContain("unknown field")

    const badLink = {
      ...valid,
      steps: [step({ linked: true, ref: null })],
    }
    expect(validator.observation(badLink)[1]).toContain("linked")
    const missingReason = {
      ...valid,
      steps: [step({ linked: false, ref: null, unknown_reason: null })],
    }
    expect(validator.observation(missingReason)[1]).toContain("unknown_reason")

    const dataset = {
      version: 1 as const,
      sessions: [
        {
          id: sessionId,
          scenario_id: "SCN-checkout-smoke",
          binding: {
            ...snapshot(),
            scenario_hash: RuntimeCaptureHash.sha256("scenario"),
            session_hash: RuntimeCaptureHash.sha256("session"),
          },
          status: "completed" as const,
          observations: [valid.id],
        },
      ],
      observations: [valid],
    }
    expect(validator.dataset(dataset)[1]).toBeNull()
    expect(validator.references(dataset, new Set(["SYM-src/checkout.ts#handler"]))[1]).toBeNull()
    expect(validator.references(dataset, new Set(["CMP-other"]))[1]).toContain(
      "missing static identity",
    )
    expect(
      validator.dataset({
        ...dataset,
        observations: [
          {
            ...valid,
            id: RuntimeCaptureIdentity.observation(
              "SCN-checkout-smoke",
              sessionId,
              1,
              RuntimeCaptureHash.sha256("other"),
            ),
          },
        ],
      })[1],
    ).toContain("identity")
    expect(() => RuntimeCaptureIdentity.session("SCN-checkout-smoke", "seed")).not.toThrow()
    expect(RuntimeCaptureScenarioValidator.validScenarioId("../escape")).toBe(false)
  })
})

describe("runtime capture promotion and replay", () => {
  test("promotes redacted evidence and replays without live execution", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-promote-"))
    const store = new RuntimeCaptureStore(root)
    const scenarioValue = scenario()
    const sessionId = sessionIdFor()
    await store.writeLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "completed",
      snapshot: snapshot(),
      observations: observationsFor(sessionId),
    })
    const [promoted, promoteError] = await store.promote(scenarioValue.id, sessionId, scenarioValue)
    expect(promoteError).toBeNull()
    expect(promoted?.source).toBe("promoted")
    const directory = join(root, "scenarios", scenarioValue.id)
    const scenarioText = await readFile(join(directory, "scenario.json"), "utf8")
    const observationsText = await readFile(join(directory, "observations.ndjson"), "utf8")
    expect(scenarioText).not.toContain("secret-token")
    expect(observationsText).not.toContain("hunter2")
    expect(await Bun.file(join(directory, "session.json")).exists()).toBe(false)

    const [replayed, replayError] = await store.replayPromoted(scenarioValue.id, {
      current: snapshot(),
    })
    expect(replayError).toBeNull()
    expect(replayed?.observations).toEqual(promoted?.observations)
    expect(replayed?.staleness).toBe("current")
    const [stale] = await store.replayPromoted(scenarioValue.id, {
      current: snapshot({ snapshot_id: "SNAP-2" }),
    })
    expect(stale?.staleness).toBe("stale")
    expect((await store.promote(scenarioValue.id, sessionId, scenarioValue))[1]).toContain(
      "already exists",
    )

    await writeFile(join(directory, "observations.ndjson"), `${observationsText.trim()}\n\n`)
    const [tampered, tamperedError] = await store.replayPromoted(scenarioValue.id)
    expect(tampered).toBeNull()
    expect(tamperedError).not.toBeNull()
    const [listed] = await store.listPromoted()
    expect(listed?.[0]?.integrity).toBe("tampered")

    const [deleted, deleteError] = await store.deleteLocal(scenarioValue.id, sessionId)
    expect(deleteError).toBeNull()
    expect(deleted).toBe(true)
    expect(
      await Bun.file(
        join(root, ".spec", "runtime", scenarioValue.id, sessionId, "manifest.json"),
      ).exists(),
    ).toBe(false)
    expect((await store.readLocal("../escape", sessionId))[1]).toContain("invalid")
  })
})
