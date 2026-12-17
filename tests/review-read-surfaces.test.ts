import { describe, expect, test } from "bun:test"
import { execFileSync } from "node:child_process"
import { cp, mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { CanonicalJson } from "../src/core/canonical-json"
import { EvidenceLabelSummaryFactory } from "../src/spec"
import { SpecPluginService } from "../src/plugin"
import { GeneratedQuery } from "../src/query"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"
import { pluginAgents } from "../plugin/opencode/src/agents"
import { specTools } from "../plugin/opencode/src/tools"
import { allows, contentOf } from "./plugin-test-helpers"

const fixture = join(import.meta.dir, "fixtures", "repositories", "review-signals")

describe("review read surfaces", () => {
  test("filters boundaries, lineage, and review findings through query, plugin, and tools", async () => {
    const target = await mkdtemp(join(tmpdir(), "review-read-surfaces-"))
    await cp(fixture, target, { recursive: true })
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
    const plugin = new SpecPluginService(target, { runtime })
    const currentSpec = runtime.spec(project)
    expect(currentSpec).not.toBeNull()
    const expectedEvidenceLabels =
      currentSpec === null ? null : EvidenceLabelSummaryFactory.summarize(currentSpec)

    const [boundaries, boundaryError] = await plugin.boundaries({
      channel: "environment",
      role: "source",
    })
    expect(boundaryError).toBeNull()
    expect(boundaries?.endpoints.length).toBeGreaterThan(0)
    expect(
      boundaries?.endpoints.every(
        (endpoint) => endpoint.channel === "environment" && endpoint.roles.includes("source"),
      ),
    ).toBe(true)
    expect(boundaries?.crossings.length).toBeGreaterThan(0)
    expect(boundaries?.crossings.every((crossing) => crossing.role === "source")).toBe(true)

    const [lineage, lineageError] = await plugin.lineage({
      entry_point: "SYM-src/relay.ts#relay",
      status: "complete",
    })
    expect(lineageError).toBeNull()
    expect(lineage?.paths.length).toBeGreaterThan(0)
    expect(
      lineage?.paths.every(
        (path) =>
          path.status === "complete" && path.entry_point_id.includes("SYM-src/relay.ts#relay"),
      ),
    ).toBe(true)
    expect(lineage?.nodes.length).toBeGreaterThan(0)

    const tools = specTools({
      service: () => plugin,
      refinement: (() => null) as never,
      interview: (() => null) as never,
      interviewGate: (() => null) as never,
      workbench: {} as never,
    })
    expect(tools["spec_boundaries"]).toBeDefined()
    expect(tools["spec_lineage"]).toBeDefined()
    const boundaryResult = await tools["spec_boundaries"]?.execute(
      { channel: "environment" },
      { sessionID: "session", directory: target },
    )
    expect(contentOf(boundaryResult)).toContain("environment")
    const lineageResult = await tools["spec_lineage"]?.execute(
      { entry_point: "relay", status: "complete" },
      { sessionID: "session", directory: target },
    )
    expect(contentOf(lineageResult)).toContain("complete")

    const agents = pluginAgents()
    expect(allows(agents["spec-reviewer"], "spec_boundaries")).toBe(true)
    expect(allows(agents["spec-reviewer"], "spec_lineage")).toBe(true)
    expect(allows(agents["spec-equivalence"], "spec_boundaries")).toBe(false)
    expect(allows(agents["spec-equivalence"], "spec_lineage")).toBe(false)

    const [pluginFindings, pluginFindingsError] = await plugin.findings()
    expect(pluginFindingsError).toBeNull()
    expect(JSON.stringify(pluginFindings)).toContain("FIND-REV-019-")
    expect(JSON.stringify(pluginFindings)).toContain("FIND-REV-020-")
    expect(JSON.stringify(pluginFindings)).toContain("FIND-REV-021-")
    expect(JSON.stringify(pluginFindings)).toContain("FIND-REV-022-")
    const findingsResult = await tools["spec_findings"]?.execute(
      {},
      { sessionID: "session", directory: target },
    )
    expect(contentOf(findingsResult)).toContain("Inconsistent error handling")
    expect(contentOf(findingsResult)).toContain("Inconsistent configuration handling")
    runtime.close()

    const [findingsQuery, findingsError] = await new GeneratedQuery(target).run({
      section: "review-findings",
      name: "scattered",
      json: true,
    })
    expect(findingsError).toBeNull()
    if (findingsQuery === null) return
    const findings = JSON.parse(findingsQuery.output) as Array<{ rule_id: string }>
    expect(findings.some((finding) => finding.rule_id === "REV-005")).toBe(true)
    expect(findingsQuery.output).toBe(CanonicalJson.indent(findings))

    const [leakQuery, leakQueryError] = await new GeneratedQuery(target).run({
      section: "review-findings",
      name: "Leaked boundary flow",
      json: true,
    })
    expect(leakQueryError).toBeNull()
    if (leakQuery === null) return
    const leakFindings = JSON.parse(leakQuery.output) as Array<{ rule_id: string }>
    expect(leakFindings.some((finding) => finding.rule_id === "REV-012")).toBe(true)

    const [indirectionQuery, indirectionQueryError] = await new GeneratedQuery(target).run({
      section: "review-findings",
      name: "Unnecessary indirection",
      json: true,
    })
    expect(indirectionQueryError).toBeNull()
    if (indirectionQuery === null) return
    const indirectionFindings = JSON.parse(indirectionQuery.output) as Array<{
      rule_id: string
      category: string
    }>
    expect(
      indirectionFindings.some(
        (finding) => finding.rule_id === "REV-013" && finding.category === "logic_inefficiency",
      ),
    ).toBe(true)

    const [consistencyQuery, consistencyQueryError] = await new GeneratedQuery(target).run({
      section: "review-findings",
      name: "Inconsistent",
      json: true,
    })
    expect(consistencyQueryError).toBeNull()
    if (consistencyQuery === null) return
    const consistencyFindings = JSON.parse(consistencyQuery.output) as Array<{
      rule_id: string
      category: string
    }>
    expect(consistencyFindings.every((finding) => finding.category === "consistency_drift")).toBe(
      true,
    )
    for (const ruleId of ["REV-016", "REV-017", "REV-018", "REV-019", "REV-020"]) {
      expect(consistencyFindings.some((finding) => finding.rule_id === ruleId)).toBe(true)
    }

    const [ownershipQuery, ownershipQueryError] = await new GeneratedQuery(target).run({
      section: "review-findings",
      name: "Unclear",
      json: true,
    })
    expect(ownershipQueryError).toBeNull()
    if (ownershipQuery === null) return
    const ownershipFindings = JSON.parse(ownershipQuery.output) as Array<{
      rule_id: string
      category: string
    }>
    expect(
      ownershipFindings.some(
        (finding) => finding.rule_id === "REV-021" && finding.category === "unclear_ownership",
      ),
    ).toBe(true)
    expect(
      ownershipFindings.some(
        (finding) => finding.rule_id === "REV-022" && finding.category === "unclear_ownership",
      ),
    ).toBe(true)

    const [endpointQuery, endpointError] = await new GeneratedQuery(target).run({
      section: "boundary-endpoints",
      name: "environment",
      json: true,
    })
    expect(endpointError).toBeNull()
    if (endpointQuery === null) return
    const endpoints = JSON.parse(endpointQuery.output) as Array<{ channel: string }>
    expect(endpoints.length).toBeGreaterThan(0)
    expect(endpoints.every((endpoint) => endpoint.channel === "environment")).toBe(true)
    expect(endpointQuery.output).toBe(CanonicalJson.indent(endpoints))

    const [lineageQuery, lineageQueryError] = await new GeneratedQuery(target).run({
      section: "lineage-paths",
      name: "relay",
      json: true,
    })
    expect(lineageQueryError).toBeNull()
    if (lineageQuery === null) return
    const paths = JSON.parse(lineageQuery.output) as Array<{ entry_point_id: string }>
    expect(paths.length).toBeGreaterThan(0)
    expect(paths.every((path) => path.entry_point_id.includes("relay"))).toBe(true)
    expect(lineageQuery.output).toBe(CanonicalJson.indent(paths))

    const [evidenceQuery, evidenceQueryError] = await new GeneratedQuery(target).run({
      section: "evidence-labels",
      json: true,
    })
    expect(evidenceQueryError).toBeNull()
    if (evidenceQuery === null) return
    expect(JSON.parse(evidenceQuery.output)).toEqual(expectedEvidenceLabels)
    const [humanQuery, humanQueryError] = await new GeneratedQuery(target).run({
      kind: "component",
    })
    expect(humanQueryError).toBeNull()
    expect(humanQuery?.output).toMatch(/, (?:Observed|Static-inferred|Unknown)\)/)
    expect(humanQuery?.output).not.toContain("(inferred)")
  }, 20000)
})
