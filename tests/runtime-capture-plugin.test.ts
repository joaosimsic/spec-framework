import { describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SpecPluginService } from "../src/plugin"
import {
  RuntimeCaptureHash,
  RuntimeCaptureIdentity,
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeObservation,
} from "../src/runtime"

function scenario(): RuntimeCaptureScenario {
  return {
    id: "SCN-plugin-capture",
    name: "plugin capture",
    kind: "start",
    command: "sh",
    args: ["-c", "echo READY"],
    cwd: ".",
    env_allowlist: [],
    readiness: { kind: "log", target: "READY", timeout_ms: 1000 },
    stop: { signal: "SIGTERM", timeout_ms: 100 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 512, timeout_ms: 5000 },
    },
  }
}

function observation(): RuntimeObservation {
  const sessionId = "CAP-0123456789abcdef"
  const inputHash = RuntimeCaptureHash.sha256("status --token hunter2")
  return {
    id: RuntimeCaptureIdentity.observation("SCN-plugin-capture", sessionId, 1, inputHash),
    session_id: sessionId,
    sequence: 1,
    basis: "observed",
    input: {
      adapter: "cli",
      summary: "CLI input",
      hash: inputHash,
    },
    steps: [
      {
        kind: "call",
        ref: null,
        linked: false,
        summary: "CLI input delivered to sandbox stdin (6 chars)",
        unknown_reason: "sandbox CLI stdin is not linked to a static callable",
        timing_ms: 1,
      },
    ],
    result: {
      status: "unknown",
      summary: "CLI input delivered; callable-level outcome is not observable",
    },
    unknowns: ["sandbox CLI execution is not linked to static callables"],
    redactions: ["cli-input"],
  }
}

describe("plugin runtime capture read tools", () => {
  test("lists and reads redacted local and promoted capture artifacts", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-plugin-"))
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({ version: 2, runtime: { scenarios: [scenario()] } }),
    )
    const snapshot = { commit: "abc123", snapshot_id: "SNAP-1", analyzer_version: "2" }
    const sessionId = "CAP-0123456789abcdef"
    const store = new RuntimeCaptureStore(root)
    const written = await store.writeLocal({
      scenario: scenario(),
      session_id: sessionId,
      status: "stopped",
      snapshot,
      observations: [observation()],
    })
    expect(written[1]).toBeNull()
    const runtime = {
      currentProject: () => ({ id: "PROJ-1" }),
      latest: () => ({ id: "SNAP-1", commit: "abc123", analyzerVersion: "2" }),
    }
    const service = new SpecPluginService(root, { runtime: runtime as never })

    const [list, listError] = await service.runtimeCaptures()
    expect(listError).toBeNull()
    expect(list?.snapshot_id).toBe("SNAP-1")
    expect(list?.local).toHaveLength(1)
    expect(list?.local[0]).toMatchObject({
      source: "local",
      scenario_id: "SCN-plugin-capture",
      session_id: sessionId,
      integrity: "valid",
      staleness: "current",
      status: "stopped",
      observation_count: 1,
    })
    expect(list?.promoted).toHaveLength(0)

    const [detail, detailError] = await service.runtimeCapture(
      "SCN-plugin-capture",
      sessionId,
      "local",
    )
    expect(detailError).toBeNull()
    expect(detail?.capture.observations).toHaveLength(1)
    expect(JSON.stringify(detail)).not.toContain("hunter2")

    const promoted = await store.promote("SCN-plugin-capture", sessionId, scenario(), {
      current: snapshot,
    })
    expect(promoted[1]).toBeNull()
    const [promotedList, promotedListError] = await service.runtimeCaptures()
    expect(promotedListError).toBeNull()
    expect(promotedList?.promoted[0]).toMatchObject({
      source: "promoted",
      scenario_id: "SCN-plugin-capture",
      session_id: sessionId,
      integrity: "valid",
      observation_count: 1,
    })

    const [promotedDetail, promotedDetailError] = await service.runtimeCapture(
      "SCN-plugin-capture",
      sessionId,
      "promoted",
    )
    expect(promotedDetailError).toBeNull()
    expect(promotedDetail?.source).toBe("promoted")
    expect(promotedDetail?.capture.observations).toHaveLength(1)

    const [missing, missingError] = await service.runtimeCapture(
      "SCN-plugin-capture",
      "CAP-ffffffffffffffff",
      "local",
    )
    expect(missing).toBeNull()
    expect(missingError?.code).toBe("SPEC-PLUGIN-RUNTIME-CAPTURE")
  })
})
