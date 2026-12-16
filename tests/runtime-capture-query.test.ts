import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { GeneratedQuery } from "../src/query"
import {
  RuntimeCaptureIdentity,
  RuntimeCaptureRedactor,
  RuntimeCaptureStore,
  type RuntimeCaptureScenario,
  type RuntimeObservation,
} from "../src/runtime"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

function scenario(): RuntimeCaptureScenario {
  return {
    id: "SCN-query-capture",
    name: "query capture",
    kind: "start",
    command: "bun",
    args: ["run", "src/server.ts"],
    cwd: ".",
    env_allowlist: ["NODE_ENV"],
    readiness: { kind: "tcp", target: "127.0.0.1:3000", timeout_ms: 10000 },
    stop: { signal: "SIGTERM", timeout_ms: 2000 },
    adapters: ["cli"],
    sandbox: {
      filesystem: "read-only",
      network_allowlist: [],
      limits: { cpu: 1, memory_mb: 256, timeout_ms: 60000 },
    },
  }
}

describe("runtime capture query", () => {
  test("exposes valid captures and keeps tampered artifacts visible", async () => {
    const target = await mkdtemp(join(tmpdir(), "runtime-capture-query-"))
    await cp(fixture, target, { recursive: true })
    await writeFile(
      join(target, "spec-framework.json"),
      JSON.stringify({ version: 2, runtime: { scenarios: [scenario()] } }),
    )
    execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
    execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
    execFileSync("git", ["add", "."], { cwd: target })
    execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })
    const [runtime, runtimeError] = await AnalysisRuntime.create(target)
    expect(runtimeError).toBeNull()
    if (runtime === null) return
    const project = runtime.currentProject()
    if (project === null) throw new Error("project unavailable")
    const [job] = runtime.jobs.start(project)
    if (job === null) throw new Error("job unavailable")
    for (let attempt = 0; attempt < 200; attempt++) {
      const current = runtime.jobs.get(job.id)
      if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) break
      await Bun.sleep(50)
    }
    const snapshot = runtime.latest(project)
    const spec = runtime.spec(project)
    runtime.close()
    expect(snapshot).not.toBeNull()
    expect(spec).not.toBeNull()
    if (snapshot === null || spec === null) return

    const scenarioValue = scenario()
    const sessionId = RuntimeCaptureIdentity.session(scenarioValue.id, "query-seed")
    const input = RuntimeCaptureRedactor.input(
      "cli",
      "checkout --token secret-token",
      "secret-token",
    )
    const symbolId = spec.implementation.symbols[0]?.id ?? "SYM-missing"
    const observation: RuntimeObservation = {
      id: RuntimeCaptureIdentity.observation(scenarioValue.id, sessionId, 1, input.hash),
      session_id: sessionId,
      sequence: 1,
      basis: "observed",
      input,
      steps: [
        {
          kind: "call",
          ref: symbolId,
          linked: true,
          summary: "run()",
          unknown_reason: null,
          timing_ms: 2,
        },
      ],
      result: { status: "ok", summary: "completed" },
      unknowns: [],
      redactions: ["token"],
    }
    const unmatchedInput = RuntimeCaptureRedactor.input(
      "cli",
      "unknown-command",
      "unknown-command raw",
    )
    const unmatched: RuntimeObservation = {
      id: RuntimeCaptureIdentity.observation(scenarioValue.id, sessionId, 2, unmatchedInput.hash),
      session_id: sessionId,
      sequence: 2,
      basis: "observed",
      input: unmatchedInput,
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
      result: { status: "unknown", summary: "sandbox process outcome is unknown" },
      unknowns: ["declared scenario command does not match a static CLI entry point"],
      redactions: ["cli-input"],
    }
    const store = new RuntimeCaptureStore(target)
    const [written] = await store.writeLocal({
      scenario: scenarioValue,
      session_id: sessionId,
      status: "completed",
      snapshot: {
        commit: snapshot.commit,
        snapshot_id: snapshot.id,
        analyzer_version: snapshot.analyzerVersion,
      },
      observations: [observation, unmatched],
    })
    expect(written).not.toBeNull()
    const [promoted] = await store.promote(scenarioValue.id, sessionId, scenarioValue)
    expect(promoted).not.toBeNull()

    const [query, queryError] = await new GeneratedQuery(target).run({
      section: "runtime-captures",
      json: true,
    })
    expect(queryError).toBeNull()
    if (query === null) return
    expect(query.output).not.toContain("secret-token")
    const payload = JSON.parse(query.output) as {
      current: { snapshot_id: string }
      local: Array<{
        inspection: { integrity: string; staleness: string }
        session: { id: string } | null
      }>
      promoted: Array<{ inspection: { integrity: string; staleness: string } }>
    }
    expect(payload.current.snapshot_id).toBe(snapshot.id)
    expect(payload.local[0]?.inspection.integrity).toBe("valid")
    expect(payload.local[0]?.inspection.staleness).toBe("current")
    expect(payload.local[0]?.session?.id).toBe(sessionId)
    expect(payload.promoted[0]?.inspection.integrity).toBe("valid")

    const [observationsQuery] = await new GeneratedQuery(target).run({
      section: "runtime-observations",
      json: true,
    })
    expect(observationsQuery?.output).toContain("completed")

    const [runtimeFindings, runtimeFindingsError] = await new GeneratedQuery(target).run({
      section: "runtime-findings",
      json: true,
    })
    expect(runtimeFindingsError).toBeNull()
    if (runtimeFindings === null) return
    const findingPayload = JSON.parse(runtimeFindings.output) as Array<{
      source: string
      scenario_id: string
      scenario_name: string
      session_id: string
      finding: {
        id: string
        rule_id: string
        category: string
        scope: { scenario_id: string; session_id: string }
        affected_ids: string[]
        confidence: string
        unknowns: string[]
      }
    }>
    expect(findingPayload).toHaveLength(1)
    expect(findingPayload[0]).toMatchObject({
      source: "local",
      scenario_id: scenarioValue.id,
      scenario_name: scenarioValue.name,
      session_id: sessionId,
      finding: {
        rule_id: "REV-004",
        category: "runtime_unexpected_path",
        scope: { scenario_id: scenarioValue.id, session_id: sessionId },
        affected_ids: [unmatched.id],
        confidence: "inferred",
      },
    })
    expect(findingPayload[0]?.finding.id).toStartWith("FIND-REV-004-")
    expect(JSON.stringify(findingPayload)).not.toContain("unknown-command raw")

    const [filtered] = await new GeneratedQuery(target).run({
      section: "runtime-reconciliation",
      name: "query capture",
      json: true,
    })
    expect(JSON.parse(filtered?.output ?? "[]")).toHaveLength(1)
    const [missed] = await new GeneratedQuery(target).run({
      section: "runtime-findings",
      name: "REV-999",
      json: true,
    })
    expect(JSON.parse(missed?.output ?? "[]")).toHaveLength(0)

    const localPath = join(
      target,
      ".spec",
      "runtime",
      scenarioValue.id,
      sessionId,
      "observations.ndjson",
    )
    const original = await readFile(localPath, "utf8")
    await writeFile(localPath, original.replace("completed", "changed"))
    const [afterTamper] = await new GeneratedQuery(target).run({
      section: "runtime-captures",
      json: true,
    })
    const tampered = JSON.parse(afterTamper?.output ?? "{}") as {
      local: Array<{ inspection: { integrity: string }; session: unknown }>
      promoted: Array<{ inspection: { integrity: string } }>
    }
    expect(tampered.local[0]?.inspection.integrity).toBe("tampered")
    expect(tampered.local[0]?.session).toBeNull()
    expect(tampered.promoted[0]?.inspection.integrity).toBe("valid")
    const [afterTamperFindings] = await new GeneratedQuery(target).run({
      section: "runtime-findings",
      json: true,
    })
    const promotedFindings = JSON.parse(afterTamperFindings?.output ?? "[]") as Array<{
      source: string
      finding: { rule_id: string }
    }>
    expect(promotedFindings).toHaveLength(1)
    expect(promotedFindings[0]?.source).toBe("promoted")
    expect(promotedFindings[0]?.finding.rule_id).toBe("REV-004")
  }, 30000)
})
