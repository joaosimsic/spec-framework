import { beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { BehaviorOutline } from "../src/comprehension"
import { SpecFrameworkConfigLoader } from "../src/config"
import { EvidenceLabelSummaryFactory } from "../src/evidence"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder, GeneratedUnknownFactory } from "../src/generation"
import type { ProjectRecord, SnapshotRecord } from "../src/persistence"
import { PacketPresenter } from "../src/refinement/packet-presenter"
import type { BlindPacket } from "../src/refinement"
import type { GeneratedSpec } from "../src/spec"
import type { IrFlow } from "../src/analysis/ir"

interface FixtureBuild {
  spec: GeneratedSpec
  flows: IrFlow[]
  depthLimitedFlows: IrFlow[]
  pathLimitedFlows: IrFlow[]
}

async function createRepository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "source-free-fixture-"))
  await mkdir(join(root, "src"), { recursive: true })
  await writeFile(
    join(root, "package.json"),
    `${JSON.stringify({ name: "source-free-fixture", private: true }, null, 2)}\n`,
  )
  await writeFile(
    join(root, "tsconfig.json"),
    `${JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ["src/**/*.ts"],
      },
      null,
      2,
    )}\n`,
  )
  await writeFile(
    join(root, "src", "service.ts"),
    [
      "export interface RequestInput {",
      "  value: number",
      "  label?: string",
      "  tags: string[]",
      "}",
      "",
      'export type Outcome = "zero" | "small" | "large" | "error"',
      "",
      'export enum Priority { Low = "low", High = "high" }',
      "",
      "export let counterState = 0",
      "",
      "export function classify(input: RequestInput): Outcome {",
      '  let result = input.label ?? "none"',
      "  switch (input.value) {",
      "    case 0:",
      '      result = "zero"',
      "      break",
      "    case 1:",
      "    case 2:",
      '      result = "small"',
      "      break",
      "    default:",
      '      result = "large"',
      "  }",
      "  try {",
      "    for (let index = 0; index < input.value; index++) {",
      "      if (index === 1) continue",
      "      result = `${result}-${index}`",
      "    }",
      "  } catch (error) {",
      '    return "error"',
      "  }",
      "  return result as Outcome",
      "}",
      "",
      "export function audit(message: string): void {",
      "  console.log(message)",
      "}",
      "",
      "export function persist(label: string): string {",
      "  counterState++",
      "  return `saved:${label}`",
      "}",
      "",
      "export function handleRequest(input: RequestInput): string {",
      "  if (input.value < 0) {",
      '    throw new Error("negative value")',
      "  }",
      "  const outcome = classify(input)",
      '  if (input.label === "blocked") {',
      '    audit("secret-hit")',
      "  }",
      "  const saved = persist(outcome)",
      "  missingExternal(saved)",
      "  return saved",
      "}",
      "",
      "export function checkToken(token: string): string {",
      '  if (token === "super-secret-token") {',
      '    throw new Error("bad token")',
      "  }",
      "  return token",
      "}",
      "",
      "export function withDefaults(",
      "  input: RequestInput,",
      "  retries: number = 2,",
      "  ...tags: string[]",
      "): string {",
      "  return `${input.value}:${retries}:${tags.length}`",
      "}",
      "",
      "export function levelFour(value: number): number {",
      "  return value + 1",
      "}",
      "",
      "export function levelThree(value: number): number {",
      "  return levelFour(value)",
      "}",
      "",
      "export function levelTwo(value: number): number {",
      "  return levelThree(value)",
      "}",
      "",
      "export function levelOne(value: number): number {",
      "  return levelTwo(value)",
      "}",
      "",
    ].join("\n"),
  )
  return root
}

async function buildFixture(): Promise<FixtureBuild> {
  const root = await createRepository()
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [ir, irError] = await new TypeScriptAdapter().analyze(root, scan.files)
  expect(irError).toBeNull()
  if (ir === null) throw new Error("analysis unavailable")
  const flows = new FlowAnalyzer().analyze(ir.elements, ir.relationships, ir.entryPoints)
  const depthLimitedFlows = new FlowAnalyzer({ maxDepth: 1, maxSteps: 250 }).analyze(
    ir.elements,
    ir.relationships,
    ir.entryPoints,
  )
  const pathLimitedFlows = new FlowAnalyzer({ maxDepth: 8, maxSteps: 250, maxPaths: 1 }).analyze(
    ir.elements,
    ir.relationships,
    ir.entryPoints,
  )
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: "source-free-fixture",
    root,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const project: ProjectRecord = {
    id: "PROJ-1",
    name: "source-free-fixture",
    repositoryPath: root,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const snapshot: SnapshotRecord = {
    id: "SNAP-1",
    projectId: project.id,
    runId: "RUN-1",
    commit: "abc",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "1",
    schemaVersion: 3,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    fingerprint: "fixture",
    nodeCount: ir.elements.length,
    edgeCount: ir.relationships.length,
    flowCount: flows.length,
    findingCount: ir.findings.length,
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
  const spec = await new GeneratedSpecBuilder().build({
    root,
    config,
    project,
    snapshot,
    elements: ir.elements,
    relationships: ir.relationships,
    entryPoints: ir.entryPoints,
    files: scan.files.map((file) => ({ path: file.path })),
    flows,
    callables: ir.callables,
    behaviors: ir.behaviors,
    findings: ir.findings,
    boundaries: ir.boundaries,
    lineage: ir.lineage,
    architecture,
    hypotheses: [],
  })
  return { spec, flows, depthLimitedFlows, pathLimitedFlows }
}

function behaviorBySuffix(spec: GeneratedSpec, suffix: string) {
  return spec.behaviors.find((behavior) => behavior.symbol_id.endsWith(suffix))
}

describe("source-free comprehension confirmation", () => {
  let fixture: FixtureBuild

  beforeAll(async () => {
    fixture = await buildFixture()
  }, 30000)

  test("branch-aware flows keep a primary chain, bounded paths, and explicit cutoffs", () => {
    const { spec, flows, depthLimitedFlows, pathLimitedFlows } = fixture
    expect(spec.flows.length).toBe(flows.length)
    expect(flows.length).toBeGreaterThan(0)
    expect(flows.every((flow) => !flow.limitsReached.includes("branch"))).toBe(true)
    expect(flows.every((flow) => (flow.paths?.length ?? 0) > 0)).toBe(true)
    const entrySymbolIds = new Set(spec.behaviors.map((behavior) => behavior.symbol_id))
    for (const flow of flows) {
      expect(flow.steps.length).toBeGreaterThan(0)
      for (const step of flow.steps) expect(entrySymbolIds.has(step.nodeId)).toBe(true)
      for (const path of flow.paths ?? []) {
        expect(path.steps.length).toBeGreaterThan(0)
        for (const step of path.steps) expect(entrySymbolIds.has(step.nodeId)).toBe(true)
      }
    }
    const handleFlow = flows.find((flow) =>
      flow.steps.some((step) => step.nodeId.endsWith("#handleRequest")),
    )
    expect(handleFlow).toBeDefined()
    expect((handleFlow?.paths?.length ?? 0) > 1).toBe(true)
    const pathStepIds = new Set(
      (handleFlow?.paths ?? []).flatMap((path) => path.steps.map((step) => step.nodeId)),
    )
    expect([...pathStepIds].some((nodeId) => nodeId.endsWith("#classify"))).toBe(true)
    expect([...pathStepIds].some((nodeId) => nodeId.endsWith("#persist"))).toBe(true)
    const depthLimited = depthLimitedFlows.find((flow) => flow.limitsReached.includes("max_depth"))
    expect(depthLimited).toBeDefined()
    expect(depthLimited?.unknowns).toContain("traversal limit reached: max_depth")
    const pathLimited = pathLimitedFlows.find((flow) => flow.limitsReached.includes("max_paths"))
    expect(pathLimited).toBeDefined()
    expect(pathLimited?.unknowns).toContain("traversal limit reached: max_paths")
  })

  test("flow steps reach branch conditions, cases, loops, errors, and callees without source", () => {
    const { spec } = fixture
    const classify = behaviorBySuffix(spec, "#classify")
    expect(classify).toBeDefined()
    if (classify === undefined) return
    const outline = BehaviorOutline.text(classify)
    expect(outline).toContain("#classify(input: RequestInput)")
    expect(outline).toContain("switch")
    expect(outline).toContain("when case 0:")
    expect(outline).toContain("when case 1, case 2:")
    expect(outline).toContain("catch (error)")
    expect(outline).toContain("loop")
    expect(outline).toContain("- returns:")
    const caseZeroEdge = classify.edges.find((edge) => edge.label === "case 0")
    expect(caseZeroEdge).toBeDefined()
    if (caseZeroEdge !== undefined) {
      const edgeLine = outline
        .split("\n")
        .find((line) => line.includes("when case 0:") && line.includes(caseZeroEdge.source_id))
      expect(edgeLine).toBeDefined()
      expect(edgeLine).toContain(caseZeroEdge.target_id)
    }
    for (const node of classify.nodes) {
      if (node.kind === "entry" || node.kind === "exit") continue
      expect(outline).toContain(`[${node.id}] ${node.kind}`)
    }
    const handle = behaviorBySuffix(spec, "#handleRequest")
    expect(handle).toBeDefined()
    if (handle === undefined) return
    const handleOutline = BehaviorOutline.text(handle)
    expect(handleOutline).toContain("- throws:")
    expect(handleOutline).toContain("negative value")
    expect(handleOutline).toContain("input.value < 0")
    const checkToken = behaviorBySuffix(spec, "#checkToken")
    expect(checkToken).toBeDefined()
    if (checkToken === undefined) return
    const checkTokenOutline = BehaviorOutline.text(checkToken)
    expect(checkTokenOutline).not.toContain("super-secret-token")
    expect(checkTokenOutline).toContain("[REDACTED]")
    expect(checkTokenOutline).toContain("- throws:")
    const calleeNode = handle.nodes.find(
      (node) => node.callee_id !== undefined && node.callee_id !== null,
    )
    expect(calleeNode).toBeDefined()
    if (calleeNode?.callee_id !== undefined && calleeNode.callee_id !== null) {
      expect(handleOutline).toContain(`-> ${calleeNode.callee_id}`)
      expect(spec.behaviors.some((behavior) => behavior.symbol_id === calleeNode.callee_id)).toBe(
        true,
      )
    }
    const persist = behaviorBySuffix(spec, "#persist")
    expect(persist?.side_effects.some((effect) => effect.text.includes("counterState"))).toBe(true)
    expect(BehaviorOutline.text(persist ?? classify)).toContain("- changes state:")
    const audit = behaviorBySuffix(spec, "#audit")
    expect(audit?.external_calls).toContain("console.log")
    expect(BehaviorOutline.text(audit ?? classify)).toContain("- external: console.log")
    const withDefaults = behaviorBySuffix(spec, "#withDefaults")
    expect(withDefaults).toBeDefined()
    if (withDefaults === undefined) return
    const defaultsOutline = BehaviorOutline.text(withDefaults)
    expect(defaultsOutline).toContain("...tags")
    expect(defaultsOutline).toContain("= 2")
  })

  test("type definitions answer type questions without source", () => {
    const { spec } = fixture
    const definitions = spec.contracts.filter(
      (contract) => contract.kind === "type_definition" || contract.kind === "value_definition",
    )
    const inputDefinition = definitions.find((contract) => contract.title === "Type RequestInput")
    expect(inputDefinition?.surface.join("\n")).toContain("value: number")
    expect(inputDefinition?.surface.join("\n")).toContain("label?: string")
    const outcomeDefinition = definitions.find((contract) => contract.title === "Type Outcome")
    expect(outcomeDefinition?.surface.join("\n")).toContain('"zero"')
    const priorityDefinition = definitions.find((contract) => contract.title === "Type Priority")
    expect(priorityDefinition?.surface.join("\n")).toContain('Low = "low"')
    expect(JSON.stringify(definitions)).not.toContain("super-secret-token")
  })

  test("unknown inventory covers limits, unresolved calls, and every surface deterministically", () => {
    const { spec, depthLimitedFlows } = fixture
    for (const unknown of spec.unknowns) expect(unknown.confidence).toBe("unknown")
    const unknownIds = spec.unknowns.map((unknown) => unknown.id)
    expect(unknownIds).toEqual([...unknownIds].sort((left, right) => left.localeCompare(right)))
    expect(new Set(unknownIds).size).toBe(unknownIds.length)
    const recomputed = GeneratedUnknownFactory.build({
      findings: spec.findings,
      flows: spec.flows,
      architecture: spec.architecture,
      boundaries: spec.boundaries,
      lineage: spec.lineage,
      behaviors: spec.behaviors,
      requirements: spec.requirements,
      contracts: spec.contracts,
    })
    expect(recomputed).toEqual(spec.unknowns)
    const limitedInventory = GeneratedUnknownFactory.build({
      findings: spec.findings,
      flows: depthLimitedFlows,
      architecture: spec.architecture,
      boundaries: spec.boundaries,
      lineage: spec.lineage,
      behaviors: spec.behaviors,
      requirements: spec.requirements,
      contracts: spec.contracts,
    })
    for (const flow of depthLimitedFlows) {
      for (const limit of flow.limitsReached) {
        const entry = limitedInventory.find(
          (unknown) =>
            unknown.source === flow.id && unknown.reason === `traversal limit reached: ${limit}`,
        )
        expect(entry?.confidence).toBe("unknown")
      }
    }
    const handleFlow = spec.flows.find((flow) =>
      flow.steps.some((step) => step.nodeId.endsWith("#handleRequest")),
    )
    const handleBehavior = behaviorBySuffix(spec, "#handleRequest")
    const unresolvedVisible =
      (handleFlow?.unknowns.some((reason) => reason.includes("missingExternal")) ?? false) ||
      (handleBehavior?.unknowns.some((reason) => reason.includes("missingExternal")) ?? false) ||
      spec.unknowns.some((unknown) => unknown.reason.includes("missingExternal"))
    expect(unresolvedVisible).toBe(true)
    for (const behavior of spec.behaviors) {
      for (const reason of behavior.unknowns) {
        expect(spec.unknowns.some((unknown) => unknown.source === behavior.id)).toBe(true)
        expect(spec.unknowns.some((unknown) => unknown.reason === reason)).toBe(true)
      }
    }
    const summary = EvidenceLabelSummaryFactory.summarize(spec)
    const labelTotal =
      summary.counts.observed +
      summary.counts["static-inferred"] +
      summary.counts.unknown +
      summary.counts["ai-hypothesis"]
    expect(summary.total).toBe(labelTotal)
    expect(summary.counts.unknown).toBeGreaterThanOrEqual(spec.unknowns.length)
  })

  test("packet dossiers and flows present owned outlines, types, paths, and limits", async () => {
    const { spec, pathLimitedFlows } = fixture
    const classify = behaviorBySuffix(spec, "#classify")
    expect(classify?.owner).not.toBeNull()
    if (classify === undefined || classify.owner === null) return
    const elements = [
      spec.architecture.system,
      ...spec.architecture.subsystems,
      ...spec.architecture.components,
      ...spec.architecture.interfaces,
    ]
    const graphNodes = elements.map((element) => ({
      id: element.id,
      label: element.label,
      kind: element.type,
      parent_id: element.parent_id,
      summary: element.summary,
      confidence: element.confidence,
      public_surface: element.public_surface,
      data_access: element.data_access,
      tests: element.tests,
      entry_points: element.entry_points,
      unknowns: element.unknowns,
    }))
    const graphEdges = spec.architecture.relationships.map((relationship) => ({
      sourceId: relationship.source_id,
      targetId: relationship.target_id,
      type: relationship.type,
      label: relationship.type,
      confidence: relationship.confidence,
      evidence: relationship.evidence,
    }))
    const typeDefinitions = spec.contracts
      .filter(
        (contract) => contract.kind === "type_definition" || contract.kind === "value_definition",
      )
      .map((contract) => ({
        id: contract.id,
        kind: contract.kind,
        title: contract.title,
        owner: contract.owner,
        surface: contract.surface,
      }))
    const directory = await mkdtemp(join(tmpdir(), "source-free-packet-"))
    await writeFile(
      join(directory, "graph-depth-4.json"),
      JSON.stringify({ data: { nodes: graphNodes, edges: graphEdges } }),
    )
    await writeFile(join(directory, "findings.json"), JSON.stringify({ data: spec.findings }))
    await writeFile(join(directory, "flows.json"), JSON.stringify({ data: pathLimitedFlows }))
    await writeFile(
      join(directory, "architecture.json"),
      JSON.stringify({ data: { coverage: {}, summary: {}, unknowns: spec.unknowns } }),
    )
    await writeFile(join(directory, "boundaries.json"), JSON.stringify({ data: spec.boundaries }))
    await writeFile(join(directory, "lineage.json"), JSON.stringify({ data: spec.lineage }))
    await writeFile(
      join(directory, "evidence-labels.json"),
      JSON.stringify({ data: EvidenceLabelSummaryFactory.summarize(spec) }),
    )
    await writeFile(join(directory, "behaviors.json"), JSON.stringify({ data: spec.behaviors }))
    await writeFile(join(directory, "types.json"), JSON.stringify({ data: typeDefinitions }))
    await writeFile(
      join(directory, "implementation.json"),
      JSON.stringify({
        data: {
          mappings: spec.mappings,
          files: spec.implementation.files,
          symbols: spec.implementation.symbols,
        },
      }),
    )
    const packet: BlindPacket = {
      directory,
      manifestPath: join(directory, "packet.json"),
      files: [],
      subjectName: "source-free-fixture",
      subjectCommit: "commit",
      toolCommit: "tool",
      specHash: "hash",
    }
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, [
      { id: "Q1", prompt: "What does classify return for value 0?" },
    ])
    expect(presentError).toBeNull()
    const sections = presented?.sections ?? []
    const dossier = sections.find((section) => section.id === `directory-${classify.owner}`)
    expect(dossier).toBeDefined()
    const dossierText = dossier?.text ?? ""
    expect(dossierText).toContain("## Behavior Outlines")
    expect(dossierText).toContain(BehaviorOutline.text(classify))
    expect(dossierText).toContain("## Type and Value Definitions")
    expect(dossierText).toContain("Type RequestInput")
    expect(dossierText).toContain("value: number")
    expect(dossierText).toContain("## Relations")
    const ownedBehaviors = spec.behaviors.filter((behavior) => behavior.owner === classify.owner)
    expect(dossierText).toContain(`behaviors=${ownedBehaviors.length}`)
    const outlineSignature = BehaviorOutline.text(classify).split("\n")[0] ?? ""
    for (const section of sections) {
      if (!section.id.startsWith("directory-")) continue
      if (section.id === `directory-${classify.owner}`) continue
      if (section.id.startsWith(`directory-${classify.owner}-`)) continue
      expect(section.text).not.toContain(outlineSignature)
    }
    const flowsText = sections.find((section) => section.id === "flows")?.text ?? ""
    expect(flowsText).toContain("bounded paths:")
    expect(flowsText).toContain("limits reached: max_paths")
    expect(flowsText).toContain("#handleRequest")
  })
})
