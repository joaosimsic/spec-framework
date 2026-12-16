import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  RuntimeCaptureIdentity,
  RuntimeCaptureRedactor,
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeObservation,
} from "../src/runtime"
import { WorkbenchServer } from "../src/workbench"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixture = join(import.meta.dir, "fixtures", "repositories", "runtime-link-basic")

function scenario(): RuntimeCaptureScenario {
  return {
    id: "SCN-review",
    name: "Review capture",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "log", target: "READY", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["http"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
    },
  }
}

function observation(scenarioId: string, sessionId: string, sequence = 1): RuntimeObservation {
  const summary = "GET /missing/[REDACTED]"
  const input = RuntimeCaptureRedactor.input("http", summary, `secret-${sequence}`)
  const reason = "no static http route matches GET /missing/[REDACTED]"
  return {
    id: RuntimeCaptureIdentity.observation(scenarioId, sessionId, sequence, input.hash),
    session_id: sessionId,
    sequence,
    basis: "observed",
    input,
    steps: [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: `HTTP ${summary}`,
        unknown_reason: reason,
        timing_ms: 1,
      },
    ],
    result: { status: "unknown", summary: "HTTP 404" },
    unknowns: [reason],
    redactions: ["http-request"],
  }
}

function linkedObservation(
  scenarioId: string,
  sessionId: string,
  sequence: number,
  ref: string,
): RuntimeObservation {
  const summary = "GET /orders/42"
  const input = RuntimeCaptureRedactor.input("http", summary, `orders-secret-${sequence}`)
  return {
    id: RuntimeCaptureIdentity.observation(scenarioId, sessionId, sequence, input.hash),
    session_id: sessionId,
    sequence,
    basis: "observed",
    input,
    steps: [
      {
        kind: "call",
        ref,
        linked: true,
        summary: `HTTP ${summary}`,
        unknown_reason: null,
        timing_ms: 2,
      },
      {
        kind: "result",
        ref,
        linked: true,
        summary: "HTTP 200",
        unknown_reason: null,
        timing_ms: 0,
      },
    ],
    result: { status: "ok", summary: "HTTP 200" },
    unknowns: [
      "static entry-point linkage does not prove internal callable execution was observed",
    ],
    redactions: ["http-request"],
  }
}

function headers(origin: string, token = "test-token"): Record<string, string> {
  return {
    "content-type": "application/json",
    origin,
    "x-csrf-token": token,
  }
}

async function analyzedRepository(): Promise<{
  root: string
  snapshot: { commit: string; snapshot_id: string; analyzer_version: string }
}> {
  const root = await mkdtemp(join(tmpdir(), "runtime-review-"))
  await cp(fixture, root, { recursive: true })
  await writeFile(
    join(root, "spec-framework.json"),
    JSON.stringify({ version: 2, runtime: { scenarios: [scenario()] } }),
  )
  execFileSync("git", ["init"], { cwd: root, stdio: "ignore" })
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: root })
  execFileSync("git", ["add", "."], { cwd: root })
  execFileSync("git", ["commit", "-m", "initial"], { cwd: root, stdio: "ignore" })
  const [runtime, runtimeError] = await AnalysisRuntime.create(root)
  expect(runtimeError).toBeNull()
  if (runtime === null) throw new Error("analysis runtime unavailable")
  const project = runtime.currentProject()
  if (project === null) throw new Error("project unavailable")
  const [job] = runtime.jobs.start(project)
  if (job === null) throw new Error("analysis job unavailable")
  for (let attempt = 0; attempt < 200; attempt++) {
    const current = runtime.jobs.get(job.id)
    if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) break
    await Bun.sleep(50)
  }
  const snapshot = runtime.latest(project)
  runtime.close()
  if (snapshot === null) throw new Error("snapshot unavailable")
  return {
    root,
    snapshot: {
      commit: snapshot.commit,
      snapshot_id: snapshot.id,
      analyzer_version: snapshot.analyzerVersion,
    },
  }
}

describe("workbench runtime capture review", () => {
  test("lists deduped runtime findings with local annotations and keeps artifacts read-only", async () => {
    const { root, snapshot } = await analyzedRepository()
    const value = scenario()
    const sessionId = RuntimeCaptureIdentity.session(value.id, "review-seed")
    const store = new RuntimeCaptureStore(root)
    const [written] = await store.writeLocal({
      scenario: value,
      session_id: sessionId,
      status: "stopped",
      snapshot,
      observations: [
        observation(value.id, sessionId),
        linkedObservation(value.id, sessionId, 2, "SYM-src/http.ts#registerOrders"),
      ],
    })
    expect(written).not.toBeNull()

    const activeSession = RuntimeCaptureIdentity.session(value.id, "active-seed")
    await store.writeLocal({
      scenario: value,
      session_id: activeSession,
      status: "active",
      snapshot,
      observations: [observation(value.id, activeSession)],
    })
    const staleSession = RuntimeCaptureIdentity.session(value.id, "stale-seed")
    await store.writeLocal({
      scenario: value,
      session_id: staleSession,
      status: "stopped",
      snapshot: { ...snapshot, snapshot_id: "SNAP-old" },
      observations: [observation(value.id, staleSession)],
    })
    const tamperedSession = RuntimeCaptureIdentity.session(value.id, "tampered-seed")
    await store.writeLocal({
      scenario: value,
      session_id: tamperedSession,
      status: "stopped",
      snapshot,
      observations: [observation(value.id, tamperedSession)],
    })
    const tamperedPath = join(
      root,
      ".spec",
      "runtime",
      value.id,
      tamperedSession,
      "observations.ndjson",
    )
    const tampered = await readFile(tamperedPath, "utf8")
    await writeFile(tamperedPath, tampered.replace("HTTP 404", "HTTP 500"))
    const [promoted] = await store.promote(value.id, sessionId, value, { current: snapshot })
    expect(promoted).not.toBeNull()

    const artifactFiles = [
      join(root, ".spec", "runtime", value.id, sessionId, "manifest.json"),
      join(root, ".spec", "runtime", value.id, sessionId, "session.json"),
      join(root, ".spec", "runtime", value.id, sessionId, "observations.ndjson"),
      join(root, "scenarios", value.id, "manifest.json"),
      join(root, "scenarios", value.id, "scenario.json"),
      join(root, "scenarios", value.id, "observations.ndjson"),
    ]
    const before = await Promise.all(artifactFiles.map((path) => readFile(path, "utf8")))

    const server = new WorkbenchServer({
      target: root,
      port: 0,
      token: "test-token",
      assetDirectory: join(root, "missing"),
    })
    const [handle, startError] = await server.start()
    expect(startError).toBeNull()
    if (handle === null) return
    const origin = handle.url
    try {
      const projectResponse = await fetch(`${origin}/api/v1/projects/current`)
      const project = (await projectResponse.json()) as { data: { id: string } }
      const findingsResponse = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/findings`,
      )
      expect(findingsResponse.status).toBe(200)
      const findingsBody = (await findingsResponse.json()) as {
        data: Array<{
          id: string
          rule_id: string
          category: string
          status: string
          annotation: string | null
          capture: {
            source: string
            scenario_id: string
            scenario_name: string
            session_id: string
          }
          affected_ids: string[]
          evidence: Array<{ ref: string; note: string }>
        }>
      }
      expect(findingsBody.data).toHaveLength(1)
      const finding = findingsBody.data[0]
      expect(finding).toBeDefined()
      if (finding === undefined) return
      expect(finding.id).toStartWith("FIND-REV-004-")
      expect(finding.rule_id).toBe("REV-004")
      expect(finding.category).toBe("runtime_unexpected_path")
      expect(finding.status).toBe("open")
      expect(finding.annotation).toBeNull()
      expect(finding.capture).toEqual({
        source: "local",
        scenario_id: value.id,
        scenario_name: value.name,
        session_id: sessionId,
      })
      expect(finding.affected_ids).toHaveLength(1)
      expect(finding.evidence[0]?.note).toBe("no static http route matches GET /missing/[REDACTED]")
      expect(JSON.stringify(findingsBody)).not.toContain("secret-1")
      expect(JSON.stringify(findingsBody)).not.toContain("orders-secret")

      const overlayResponse = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/overlay`,
      )
      expect(overlayResponse.status).toBe(200)
      const overlayBody = (await overlayResponse.json()) as {
        data: {
          snapshot_id: string
          selected_session_id: string | null
          sessions: Array<{
            id: string
            scenario_id: string
            scenario_name: string
            source: string
            observation_count: number
            linked_observation_count: number
            unlinked_observation_count: number
            finding_count: number
          }>
          entry_points: Array<{
            entry_point_id: string
            label: string
            symbol_ref: string
            component_ids: string[]
            flow_ids: string[]
            observation_summaries: string[]
            session_ids: string[]
            scenario_names: string[]
          }>
          linked_context: {
            component_ids: string[]
            flow_ids: string[]
            lineage_path_ids: string[]
            boundary_crossing_ids: string[]
          }
          unlinked: Array<{
            session_id: string
            observation_id: string
            input_summary: string
            reason: string
            finding_ids: string[]
          }>
          finding_count: number
          input_count: number
          linked_input_count: number
          unlinked_input_count: number
          unknowns: string[]
        }
      }
      expect(overlayBody.data.snapshot_id).toBe(snapshot.snapshot_id)
      expect(overlayBody.data.selected_session_id).toBeNull()
      expect(overlayBody.data.sessions).toEqual([
        {
          id: sessionId,
          scenario_id: value.id,
          scenario_name: value.name,
          source: "local",
          observation_count: 2,
          linked_observation_count: 1,
          unlinked_observation_count: 1,
          finding_count: 1,
        },
      ])
      expect(overlayBody.data.input_count).toBe(2)
      expect(overlayBody.data.linked_input_count).toBe(1)
      expect(overlayBody.data.unlinked_input_count).toBe(1)
      expect(overlayBody.data.finding_count).toBe(1)
      expect(overlayBody.data.linked_context.component_ids).toHaveLength(1)
      expect(overlayBody.data.linked_context.component_ids[0]).toStartWith("CMP-")
      expect(overlayBody.data.linked_context.flow_ids).toHaveLength(2)
      expect(overlayBody.data.entry_points).toHaveLength(2)
      expect(
        overlayBody.data.entry_points.every(
          (entryPoint) =>
            entryPoint.symbol_ref === "SYM-src/http.ts#registerOrders" &&
            entryPoint.component_ids.length === 1 &&
            entryPoint.flow_ids.length === 2 &&
            entryPoint.observation_summaries.includes("GET /orders/42") &&
            entryPoint.session_ids.includes(sessionId) &&
            entryPoint.scenario_names.includes(value.name),
        ),
      ).toBe(true)
      expect(overlayBody.data.unlinked).toEqual([
        {
          session_id: sessionId,
          observation_id: finding.affected_ids[0],
          input_summary: "GET /missing/[REDACTED]",
          reason: "no static http route matches GET /missing/[REDACTED]",
          finding_ids: [finding.id],
        },
      ])
      expect(overlayBody.data.unknowns).toContain(
        "Capture evidence links inputs only to static entry surfaces; internal callables, branches, state changes, and sink crossings remain unobserved.",
      )
      expect(JSON.stringify(overlayBody)).not.toContain("secret-1")
      expect(JSON.stringify(overlayBody)).not.toContain("orders-secret")

      const selectedOverlay = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/overlay?session=${sessionId}`,
      )
      expect(selectedOverlay.status).toBe(200)
      const selectedOverlayBody = (await selectedOverlay.json()) as {
        data: { selected_session_id: string | null; sessions: Array<{ id: string }> }
      }
      expect(selectedOverlayBody.data.selected_session_id).toBe(sessionId)
      expect(selectedOverlayBody.data.sessions.map((item) => item.id)).toEqual([sessionId])
      const invalidOverlay = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/overlay?session=invalid`,
      )
      expect(invalidOverlay.status).toBe(400)
      const missingOverlay = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/overlay?session=CAP-ffffffffffffffff`,
      )
      expect(missingOverlay.status).toBe(404)
      const activeOverlay = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/overlay?session=${activeSession}`,
      )
      expect(activeOverlay.status).toBe(404)

      const patched = await fetch(`${origin}/api/v1/findings/${finding.id}`, {
        method: "PATCH",
        headers: headers(origin),
        body: JSON.stringify({ status: "confirmed", annotation: "Check missing route" }),
      })
      expect(patched.status).toBe(200)
      const patchedBody = (await patched.json()) as {
        data: { status: string; annotation: string; capture: { source: string } }
      }
      expect(patchedBody.data.status).toBe("confirmed")
      expect(patchedBody.data.annotation).toBe("Check missing route")
      expect(patchedBody.data.capture.source).toBe("local")

      const statusOnly = await fetch(`${origin}/api/v1/findings/${finding.id}`, {
        method: "PATCH",
        headers: headers(origin),
        body: JSON.stringify({ status: "needs_investigation" }),
      })
      expect(statusOnly.status).toBe(200)
      const statusOnlyBody = (await statusOnly.json()) as {
        data: { status: string; annotation: string }
      }
      expect(statusOnlyBody.data.status).toBe("needs_investigation")
      expect(statusOnlyBody.data.annotation).toBe("Check missing route")

      const after = await Promise.all(artifactFiles.map((path) => readFile(path, "utf8")))
      expect(after).toEqual(before)
      expect(after.join("\n")).not.toContain("Check missing route")

      await rm(join(root, ".spec", "runtime", value.id), { recursive: true, force: true })
      await rm(join(root, "scenarios", value.id), { recursive: true, force: true })
      const emptyResponse = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/findings`,
      )
      const emptyBody = (await emptyResponse.json()) as { data: unknown[] }
      expect(emptyBody.data).toEqual([])
      const emptyOverlay = await fetch(
        `${origin}/api/v1/projects/${project.data.id}/capture/overlay`,
      )
      const emptyOverlayBody = (await emptyOverlay.json()) as {
        data: {
          sessions: unknown[]
          entry_points: unknown[]
          linked_context: { component_ids: string[] }
        }
      }
      expect(emptyOverlayBody.data.sessions).toEqual([])
      expect(emptyOverlayBody.data.entry_points).toEqual([])
      expect(emptyOverlayBody.data.linked_context.component_ids).toEqual([])
      const missing = await fetch(`${origin}/api/v1/findings/${finding.id}`)
      expect(missing.status).toBe(404)

      handle.close()
      const [reopened, reopenError] = await AnalysisRuntime.create(root)
      expect(reopenError).toBeNull()
      if (reopened === null) return
      const saved = reopened.currentProject()
      expect(saved).not.toBeNull()
      if (saved === null) return
      const annotations = reopened.annotations
        .list(saved.id)
        .filter((annotation) => annotation.targetId === finding.id)
      expect(annotations).toHaveLength(2)
      expect(annotations[0]).toMatchObject({
        targetKind: "runtime_finding",
        status: "needs_investigation",
        rationale: "Check missing route",
      })
      reopened.close()
    } finally {
      handle.close()
    }
  }, 30000)
})
