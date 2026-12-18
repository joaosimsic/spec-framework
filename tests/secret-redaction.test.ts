import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { SecretRedactor } from "../src/ai/redaction"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { BoundaryTargetResolver } from "../src/analysis/boundary-target"
import type { IrDataAccess } from "../src/analysis/ir"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { SpecFrameworkConfigLoader } from "../src/config"
import { ReviewSignalEngine } from "../src/diagnostics/review-engine"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import { GeneratedSpecValidator, type GeneratedSpec } from "../src/spec"

const fixture = join(import.meta.dir, "fixtures", "repositories", "secret-redaction")

const conditionSentinel = "cond-token-sentinel-1111"
const caseKeySentinel = "sk-casesecret123456789"
const caseBearerSentinel = "casesecretbearer2222"
const caseTokenSentinel = "casesecrettoken3333"
const urlCredentialSentinel = "urlcredsecret4444"
const urlQuerySentinel = "urlquerysecret5555"
const queueTopicSentinel = "queuetopicsecret6666"
const processFlagSentinel = "processflagsecret7777"
const processEqualsSentinel = "processeqsecret8888"
const findingBearerSentinel = "findsecretbearer9999"

const sentinels = [
  conditionSentinel,
  caseKeySentinel,
  caseBearerSentinel,
  caseTokenSentinel,
  urlCredentialSentinel,
  urlQuerySentinel,
  queueTopicSentinel,
  processFlagSentinel,
  processEqualsSentinel,
  findingBearerSentinel,
]

async function analyze(root: string) {
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")

  return { scan, snapshot }
}

async function generateSpec(root: string): Promise<GeneratedSpec> {
  const { scan, snapshot } = await analyze(root)
  const reviewFindings = new ReviewSignalEngine().run({
    elements: snapshot.elements,
    entryPoints: snapshot.entryPoints,
    behaviors: snapshot.behaviors,
    boundaries: snapshot.boundaries,
    lineage: snapshot.lineage,
  })
  const findings = [...snapshot.findings, ...reviewFindings]
  const flows = new FlowAnalyzer().analyze(
    snapshot.elements,
    snapshot.relationships,
    snapshot.entryPoints,
  )
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: "secret-redaction",
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const project: ProjectRecord = {
    id: "PROJ-1",
    name: "secret-redaction",
    repositoryPath: root,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const snapshotRecord: SnapshotRecord = {
    id: "SNAP-1",
    projectId: project.id,
    runId: "RUN-1",
    commit: "abc",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "2",
    schemaVersion: 3,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    fingerprint: "fixture",
    nodeCount: snapshot.elements.length,
    edgeCount: snapshot.relationships.length,
    flowCount: flows.length,
    findingCount: findings.length,
    mapping: null,
    coverage: {
      mapped: [],
      partial: [],
      unmapped: [],
      unassigned: [],
      stale: [],
      ambiguous: [],
      entry_points_without_sinks: [],
      behavior_without_implementation: [],
      external_systems: [],
    },
    createdAt: "2026-01-01T00:00:00.000Z",
  }

  return new GeneratedSpecBuilder().build({
    root,
    config,
    project,
    snapshot: snapshotRecord,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    files: scan.files.map((file) => ({ path: file.path })),
    flows,
    callables: snapshot.callables,
    behaviors: snapshot.behaviors,
    findings,
    boundaries: snapshot.boundaries,
    lineage: snapshot.lineage,
    architecture,
    hypotheses: [],
  })
}

function expectNoSentinels(serialized: string): void {
  for (const sentinel of sentinels) {
    expect(serialized).not.toContain(sentinel)
  }
}

describe("secret redaction in lineage, boundaries, and review findings", () => {
  test("composes the existing secret patterns in redactText", () => {
    expect(SecretRedactor.redactText('token === "conditionsecret"')).not.toContain(
      "conditionsecret",
    )
    expect(SecretRedactor.redactText('mode === "Bearer bearersecret"')).toBe(
      'mode === "Bearer [REDACTED]"',
    )
    expect(SecretRedactor.redactText("deploy --token flagsecret")).toBe("deploy --token [REDACTED]")
    expect(SecretRedactor.redactText("deploy --password=passwordsecret")).not.toContain(
      "passwordsecret",
    )
    expect(SecretRedactor.redactText("key sk-abcdefghijklmnop")).not.toContain(
      "sk-abcdefghijklmnop",
    )
    expect(SecretRedactor.redactText('token === "[REDACTED]"')).toBe('token === "[REDACTED]"')
    expect(SecretRedactor.redactText("input.length > 0")).toBe("input.length > 0")
  })

  test("redacts environment, queue, process, and network boundary targets in the resolver", () => {
    const environmentAccess: IrDataAccess = {
      kind: "read",
      channel: "environment",
      source: "process.env",
      target: "token=envtargetsecret1212",
      line: 3,
    }
    const environment = BoundaryTargetResolver.resolve(environmentAccess)
    expect(environment.target.identity).toContain("[REDACTED]")
    expect(JSON.stringify(environment)).not.toContain("envtargetsecret1212")

    const queueAccess: IrDataAccess = {
      kind: "write",
      channel: "queue",
      source: "queue.publish",
      target: "orders token=queuetargetsecret1313",
      line: 4,
    }
    const queue = BoundaryTargetResolver.resolve(queueAccess)
    expect(queue.target.identity).toContain("[REDACTED]")
    expect(JSON.stringify(queue)).not.toContain("queuetargetsecret1313")

    const processAccess: IrDataAccess = {
      kind: "write",
      channel: "external",
      source: "spawn",
      target: "deploy --token processtargetsecret1414",
      line: 5,
    }
    const processTarget = BoundaryTargetResolver.resolve(processAccess)
    expect(processTarget.target.identity).toBe("deploy --token [REDACTED]")
    expect(JSON.stringify(processTarget)).not.toContain("processtargetsecret1414")

    const networkAccess: IrDataAccess = {
      kind: "read",
      channel: "network",
      source: "fetch",
      target: "https://user:networkcredsecret1515@api.example.test/v1?token=networkquerysecret1616",
      line: 6,
    }
    const network = BoundaryTargetResolver.resolve(networkAccess)
    expect(network.target.identity).toBe("https://api.example.test/v1")
    expect(JSON.stringify(network)).not.toContain("networkcredsecret1515")
    expect(JSON.stringify(network)).not.toContain("networkquerysecret1616")

    const cleanEnvironment: IrDataAccess = {
      kind: "read",
      channel: "environment",
      source: "process.env",
      target: "API_TOKEN",
      line: 7,
    }
    expect(BoundaryTargetResolver.resolve(cleanEnvironment).target.identity).toBe("API_TOKEN")

    const cleanProcess: IrDataAccess = {
      kind: "write",
      channel: "external",
      source: "spawn",
      target: "git",
      line: 8,
    }
    expect(BoundaryTargetResolver.resolve(cleanProcess).target.identity).toBe("git")

    const cleanQueue: IrDataAccess = {
      kind: "write",
      channel: "queue",
      source: "queue.publish",
      target: "orders.created",
      line: 9,
    }
    expect(BoundaryTargetResolver.resolve(cleanQueue).target.identity).toBe("orders.created")
  })

  test("keeps sentinels out of generated lineage, boundaries, and findings with anchors and markers retained", async () => {
    const { snapshot } = await analyze(fixture)
    expectNoSentinels(JSON.stringify(snapshot.lineage))
    expectNoSentinels(JSON.stringify(snapshot.boundaries))

    const spec = await generateSpec(fixture)
    const validator = new GeneratedSpecValidator()
    expect(validator.check(spec)[1]).toBeNull()
    expect(validator.checkReferences(spec)[1]).toBeNull()

    expectNoSentinels(JSON.stringify(spec.lineage))
    expectNoSentinels(JSON.stringify(spec.boundaries))
    expectNoSentinels(JSON.stringify(spec.findings))

    const caseSteps = spec.lineage.paths
      .flatMap((path) => path.steps)
      .filter((step) => step.branch.edge === "case")
    expect(caseSteps.length).toBeGreaterThan(0)
    expect(caseSteps.some((step) => (step.branch.case ?? "").includes("[REDACTED]"))).toBe(true)

    const conditionSteps = spec.lineage.paths
      .flatMap((path) => path.steps)
      .filter((step) => step.branch.condition !== null)
    expect(
      conditionSteps.some((step) => (step.branch.condition ?? "").includes("[REDACTED]")),
    ).toBe(true)
    expect(spec.lineage.nodes.some((node) => node.label.includes("[REDACTED]"))).toBe(true)
    expect(spec.lineage.nodes.every((node) => node.evidence.length > 0)).toBe(true)

    const queueEndpoint = spec.boundaries.endpoints.find((endpoint) => endpoint.channel === "queue")
    expect(queueEndpoint?.target.identity).toContain("[REDACTED]")

    const processEndpoints = spec.boundaries.endpoints.filter(
      (endpoint) => endpoint.channel === "process",
    )
    expect(processEndpoints.length).toBeGreaterThan(0)
    expect(
      processEndpoints.every((endpoint) => (endpoint.target.identity ?? "").includes("[REDACTED]")),
    ).toBe(true)
    expect(
      processEndpoints.every((endpoint) => !endpoint.label.includes("processflagsecret7777")),
    ).toBe(true)

    const networkEndpoint = spec.boundaries.endpoints.find(
      (endpoint) => endpoint.channel === "https",
    )
    expect(networkEndpoint?.target.identity).toBe("https://api.example.test/v1/events")

    const environmentEndpoint = spec.boundaries.endpoints.find(
      (endpoint) => endpoint.channel === "environment",
    )
    expect(environmentEndpoint?.target.identity).toBe("API_TOKEN")

    const filesystemEndpoint = spec.boundaries.endpoints.find(
      (endpoint) =>
        endpoint.channel === "filesystem" && endpoint.target.identity === "data/input.json",
    )
    expect(filesystemEndpoint).toBeDefined()

    const repeatedCondition = spec.findings.find((finding) => finding.rule_id === "REV-014")
    expect(repeatedCondition).toBeDefined()
    expect(repeatedCondition?.explanation).toContain("[REDACTED]")
    expect(repeatedCondition?.evidence.length).toBeGreaterThan(0)
    expect(repeatedCondition?.evidence.every((item) => item.note.includes("[REDACTED]"))).toBe(true)
    expect(
      repeatedCondition?.evidence.every(
        (item) => item.anchor !== null && item.anchor.file === "src/pipeline.ts",
      ),
    ).toBe(true)
    expect(repeatedCondition?.evidence.map((item) => item.anchor?.line)).toEqual([14, 17])
  })
})
