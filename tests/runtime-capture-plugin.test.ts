import { describe, expect, test } from "bun:test"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SpecPluginService } from "../src/plugin"
import { GENERATED_SPEC_VERSION } from "../src/spec"
import { pluginAgents } from "../plugin/opencode/src/agents"
import { specTools } from "../plugin/opencode/src/tools"
import { allows, contentOf } from "./plugin-test-helpers"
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

  test("exposes read-only runtime findings through the plugin service and tool", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-plugin-findings-"))
    await writeFile(
      join(root, "spec-framework.json"),
      JSON.stringify({ version: 2, runtime: { scenarios: [scenario()] } }),
    )
    const snapshot = { commit: "abc123", snapshot_id: "SNAP-1", analyzer_version: "2" }
    const sessionId = "CAP-0123456789abcdef"
    const unmatchedInput = RuntimeCaptureHash.sha256("unknown-command")
    const unmatched: RuntimeObservation = {
      ...observation(),
      id: RuntimeCaptureIdentity.observation("SCN-plugin-capture", sessionId, 2, unmatchedInput),
      sequence: 2,
      input: { adapter: "cli", summary: "CLI input", hash: unmatchedInput },
      steps: [
        {
          kind: "call",
          ref: null,
          linked: false,
          summary: "CLI input delivered to sandbox stdin",
          unknown_reason: "declared scenario command does not match a static CLI entry point",
          timing_ms: 1,
        },
      ],
    }
    const store = new RuntimeCaptureStore(root)
    const [written, writtenError] = await store.writeLocal({
      scenario: scenario(),
      session_id: sessionId,
      status: "stopped",
      snapshot,
      observations: [observation(), unmatched],
    })
    expect(writtenError).toBeNull()
    expect(written).not.toBeNull()
    const runtime = {
      currentProject: () => ({ id: "PROJ-1" }),
      latest: () => ({ id: "SNAP-1", commit: "abc123", analyzerVersion: "2" }),
      generatedSpecs: {
        find: () => ({ version: GENERATED_SPEC_VERSION, snapshot: { id: "SNAP-1" } }),
      },
      entryPoints: { list: () => [] },
    }
    const service = new SpecPluginService(root, { runtime: runtime as never })
    const [view, viewError] = await service.runtimeFindings()
    expect(viewError).toBeNull()
    expect(view?.snapshot_id).toBe("SNAP-1")
    expect(view?.findings).toHaveLength(1)
    expect(view?.findings[0]).toMatchObject({
      source: "local",
      scenario_id: "SCN-plugin-capture",
      scenario_name: "plugin capture",
      session_id: sessionId,
      finding: {
        rule_id: "REV-004",
        category: "runtime_unexpected_path",
        scope: { scenario_id: "SCN-plugin-capture", session_id: sessionId },
      },
    })
    expect(JSON.stringify(view)).not.toContain("hunter2")

    const findingId = view?.findings[0]?.finding.id ?? ""
    expect(findingId).not.toBe("")
    for (const filterName of [
      findingId,
      "REV-004",
      "runtime_unexpected_path",
      "Unexpected runtime",
      "plugin capture",
      "SCN-plugin-capture",
      sessionId,
      "local",
    ]) {
      const [filtered, filteredError] = await service.runtimeFindings({ name: filterName })
      expect(filteredError).toBeNull()
      expect(filtered?.findings).toHaveLength(1)
      expect(filtered?.findings[0]?.finding.id).toBe(findingId)
    }
    const [emptyFiltered, emptyFilteredError] = await service.runtimeFindings({ name: "  " })
    expect(emptyFilteredError).toBeNull()
    expect(emptyFiltered?.findings).toHaveLength(1)
    const [unmatchedFiltered, unmatchedFilteredError] = await service.runtimeFindings({
      name: "no-such-finding",
    })
    expect(unmatchedFilteredError).toBeNull()
    expect(unmatchedFiltered?.findings).toHaveLength(0)

    const tools = specTools({
      service: () => service,
      refinement: (() => null) as never,
      interview: (() => null) as never,
      interviewGate: (() => null) as never,
      workbench: {} as never,
    })
    expect(tools["spec_runtime_findings"]).toBeDefined()
    const result = await tools["spec_runtime_findings"]?.execute(
      {},
      { sessionID: "session", directory: root },
    )
    expect(contentOf(result)).toContain("REV-004")
    expect(contentOf(result)).not.toContain("hunter2")
    const filteredResult = await tools["spec_runtime_findings"]?.execute(
      { name: "Unexpected runtime" },
      { sessionID: "session", directory: root },
    )
    expect(contentOf(filteredResult)).toContain("REV-004")
    const unmatchedResult = await tools["spec_runtime_findings"]?.execute(
      { name: "no-such-finding" },
      { sessionID: "session", directory: root },
    )
    const unmatchedToolView = JSON.parse(contentOf(unmatchedResult)) as { findings: unknown[] }
    expect(unmatchedToolView.findings).toHaveLength(0)

    const agents = pluginAgents()
    expect(allows(agents["spec-reviewer"], "spec_runtime_findings")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_runtime_findings")).toBe(false)
    expect(allows(agents["spec-reviewer"], "spec_snapshot_compare")).toBe(true)
    expect(allows(agents["spec-validate"], "spec_snapshot_compare")).toBe(false)
  })

  test("surfaces missing or cross-project snapshot comparisons as a plugin failure", async () => {
    const root = await mkdtemp(join(tmpdir(), "runtime-capture-plugin-compare-"))
    const runtime = { compare: () => null }
    const service = new SpecPluginService(root, { runtime: runtime as never })
    const [view, viewError] = await service.snapshotCompare({ from: "SNAP-a", to: "SNAP-b" })
    expect(view).toBeNull()
    expect(viewError?.code).toBe("SPEC-PLUGIN-SNAPSHOT-COMPARE")

    const tools = specTools({
      service: () => service,
      refinement: (() => null) as never,
      interview: (() => null) as never,
      interviewGate: (() => null) as never,
      workbench: {} as never,
    })
    expect(tools["spec_snapshot_compare"]).toBeDefined()
    const result = await tools["spec_snapshot_compare"]?.execute(
      { from: "SNAP-a", to: "SNAP-b" },
      { sessionID: "session", directory: root },
    )
    expect(result?.metadata?.code).toBe("SPEC-PLUGIN-SNAPSHOT-COMPARE")
    expect(contentOf(result)).toContain("snapshot comparison unavailable")
  })
})
