import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import type { ConceptualArchitecture } from "../src/architecture"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import type { IrFlow } from "../src/analysis/ir"
import { RepositoryScanner } from "../src/analysis/scanner"
import { DiagnosticsEngine } from "../src/diagnostics/engine"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { ComponentDossiers } from "../src/refinement/component-dossiers"
import type { Flow, GraphData, ImplementationData } from "../src/refinement/packet-data"
import { GENERATED_CONCEPTUAL_ELEMENT_TYPES } from "../src/spec"

const fixturesDirectory = join(import.meta.dir, "fixtures", "repositories")

interface AnalyzedFixture {
  built: ConceptualArchitecture
  flows: IrFlow[]
  entryPoints: Array<{ id: string; kind: string }>
  exportedTypeNames: string[]
}

async function analyzeFixture(fixtureName: string, projectName: string): Promise<AnalyzedFixture> {
  const root = join(fixturesDirectory, fixtureName)
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
  expect(snapshotError).toBeNull()
  if (snapshot === null) throw new Error("analysis unavailable")
  const flows = new FlowAnalyzer().analyze(
    snapshot.elements,
    snapshot.relationships,
    snapshot.entryPoints,
  )
  const built = await new ConceptualArchitectureBuilder().build({
    projectName,
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })

  return {
    built,
    flows,
    entryPoints: snapshot.entryPoints.map((entry) => ({ id: entry.id, kind: entry.kind })),
    exportedTypeNames: snapshot.elements
      .filter(
        (element) => element.exported && ["interface", "type_alias", "enum"].includes(element.type),
      )
      .map((element) => element.name)
      .sort(),
  }
}

function dossierGraph(built: ConceptualArchitecture): GraphData {
  const elements = [
    built.architecture.system,
    ...built.architecture.subsystems,
    ...built.architecture.components,
    ...built.architecture.interfaces,
    ...built.architecture.data_stores,
    ...built.architecture.external_systems,
  ]

  return {
    nodes: elements.map((element) => ({
      id: element.id,
      label: element.label,
      kind: element.type,
      parent_id: element.parent_id,
      summary: element.summary,
      confidence: element.confidence,
      public_surface: element.public_surface,
      data_access: element.data_access.map((access) => ({
        kind: access.kind,
        channel: access.channel,
        target: access.target,
        evidence: access.evidence,
      })),
      tests: element.tests,
      entry_points: element.entry_points,
      unknowns: element.unknowns,
    })),
    edges: built.architecture.relationships.map((relationship) => ({
      sourceId: relationship.source_id,
      targetId: relationship.target_id,
      type: relationship.type,
      label: relationship.type,
      confidence: relationship.confidence,
      evidence: relationship.evidence.map((evidence) => ({
        kind: evidence.kind,
        reference: evidence.reference,
        file: evidence.file,
        line: evidence.line,
      })),
    })),
  }
}

function dossierImplementation(built: ConceptualArchitecture): ImplementationData {
  const pathByFileId = new Map(
    built.implementation.files.map((file) => [file.id, file.path] as const),
  )

  return {
    mappings: built.mappings.map((mapping) => ({
      conceptual_id: mapping.conceptual_id,
      implementation_id: mapping.implementation_id,
    })),
    files: built.implementation.files.map((file) => ({ id: file.id, path: file.path })),
    symbols: built.implementation.symbols.map((symbol) => ({
      id: symbol.id,
      label: symbol.name,
      file_path: pathByFileId.get(symbol.file_id) ?? "",
      start_line: symbol.start_line,
    })),
  }
}

function dossierFlows(flows: IrFlow[]): Flow[] {
  return flows.map((flow) => ({
    id: flow.id,
    entryPointId: flow.entryPointId,
    steps: flow.steps.map((step) => ({
      nodeId: step.nodeId,
      filePath: step.filePath,
      line: step.line,
      kind: step.kind,
    })),
    sources: [],
    sinks: [],
    unknowns: flow.unknowns,
  }))
}

function publicSurfaceBlock(dossierText: string): string {
  const surfaceStart = dossierText.indexOf("## Public Surface")
  const filesStart = dossierText.indexOf("## Files")
  if (surfaceStart === -1 || filesStart === -1) return ""

  return dossierText.slice(surfaceStart, filesStart)
}

describe("conceptual architecture audit against 0017/0029/0049/0050", () => {
  test("type-only package surface never becomes an entry point, flow, component, or interface", async () => {
    const analyzed = await analyzeFixture("type-only-surface", "type-only-surface")
    const architecture = analyzed.built.architecture

    expect(analyzed.entryPoints).toHaveLength(0)
    expect(analyzed.entryPoints.some((entry) => entry.kind === "library_api")).toBe(false)
    expect(analyzed.flows).toHaveLength(0)
    expect(architecture.components).toHaveLength(0)
    expect(architecture.interfaces).toHaveLength(0)
    expect(analyzed.exportedTypeNames).toEqual([
      "Organization",
      "ProfileKind",
      "UserId",
      "UserProfile",
    ])
    expect(
      analyzed.built.implementation.symbols
        .filter((symbol) => symbol.exported)
        .map((symbol) => symbol.name),
    ).toContain("UserProfile")
    expect(architecture.coverage.unassigned).toContain("FILE-src/types.ts")
    expect(analyzed.built.mappings).toHaveLength(0)
  })

  test("directory-only code stays unassigned and creates no conceptual component", async () => {
    const analyzed = await analyzeFixture("orphan-directory", "orphan-directory")
    const architecture = analyzed.built.architecture
    const labels = architecture.components.map((component) => component.label)

    expect(labels).toEqual(["Orphan directory app"])
    expect(labels.some((label) => label.toLowerCase().includes("nondescript"))).toBe(false)
    expect(labels.some((label) => label.includes("src/") || label.includes("bin/"))).toBe(false)
    expect(architecture.coverage.unassigned).toContain("FILE-src/nondescript/orphan.ts")
    expect(
      analyzed.built.mappings.some(
        (mapping) => mapping.implementation_id === "FILE-src/nondescript/orphan.ts",
      ),
    ).toBe(false)
    expect(
      analyzed.built.mappings.some((mapping) =>
        mapping.implementation_id.includes("orphanedHelper"),
      ),
    ).toBe(false)
    expect(
      analyzed.built.component_by_implementation["FILE-src/nondescript/orphan.ts"],
    ).toBeUndefined()
  })

  test("ambiguous ownership is named Unclassified behavior and marked ambiguous", async () => {
    const analyzed = await analyzeFixture("ambiguous-ownership", "ambiguous-ownership")
    const architecture = analyzed.built.architecture
    const unclassified = architecture.components.find(
      (component) => component.label === "Unclassified behavior",
    )

    expect(unclassified).toBeDefined()
    expect(unclassified?.label_role).toBe("UNCLASSIFIED")
    expect(unclassified?.confidence).toBe("ambiguous")
    expect(unclassified?.status).toBe("ambiguous")
    expect(unclassified?.summary).toContain("could not be assigned to a single component")
    expect(unclassified?.summary).toContain("Ambiguous:")
    expect(unclassified?.provenance).toBe("analysis:behavior-anchor")
    expect(unclassified?.unknowns).toEqual([
      "ownership ambiguous: mapped behavior could not be assigned to a single component",
    ])
    expect(unclassified?.public_surface).toContain("shared")
    expect(architecture.coverage.ambiguous).toContain("FILE-src/core/helper.ts")
    expect(architecture.coverage.ambiguous).toContain("SYM-src/core/helper.ts#shared")
    expect(architecture.coverage.partial).toContain(unclassified?.id ?? "")
    const helperMappings = analyzed.built.mappings.filter((mapping) =>
      mapping.implementation_id.includes("core/helper"),
    )
    expect(helperMappings.length).toBeGreaterThan(0)
    expect(helperMappings.every((mapping) => mapping.confidence === "ambiguous")).toBe(true)

    const reachingLabels = architecture.components
      .filter((component) => component.id !== unclassified?.id)
      .map((component) => component.label)
    expect(reachingLabels).toContain("Ambiguous ownership CLI")
    expect(reachingLabels).toContain("Web UI app")
    for (const component of architecture.components) {
      if (component.id === unclassified?.id) continue
      expect(component.public_surface).not.toContain("shared")
    }
    expect(
      architecture.relationships.some(
        (relationship) =>
          relationship.target_id === unclassified?.id && relationship.type === "calls",
      ),
    ).toBe(true)

    const sections = ComponentDossiers.sections(
      dossierGraph(analyzed.built),
      dossierImplementation(analyzed.built),
      dossierFlows(analyzed.flows),
    )
    const unclassifiedDossier = sections.find(
      (section) => section.id === `directory-${unclassified?.id}`,
    )
    expect(unclassifiedDossier).toBeDefined()
    expect(unclassifiedDossier?.text).toContain(
      "- ownership ambiguous: mapped behavior could not be assigned to a single component",
    )
    expect(unclassifiedDossier?.text).not.toContain("## Unknowns\n\n- none")
  })

  test("command without capability evidence remains a top-level component owning its implementation", async () => {
    const analyzed = await analyzeFixture(
      "command-without-capability",
      "command-without-capability",
    )
    const architecture = analyzed.built.architecture

    expect(architecture.components).toHaveLength(1)
    const command = architecture.components[0]
    expect(command?.label_role).toBe("CLI")
    expect(command?.label).toContain("CLI")
    expect(command?.entry_points.some((entryId) => entryId.includes("#frobnicate"))).toBe(true)
    expect(command?.summary).toContain("Runs the frobnicate command")
    expect(command?.summary).toMatch(/runtime symbols? and 1 type declaration/)
    expect(command?.summary).not.toContain("Owns exported symbols")
    expect(command?.public_surface).toContain("frobnicate")
    expect(command?.public_surface).toContain("FrobnicateInput")
    expect(
      analyzed.built.mappings.some(
        (mapping) =>
          mapping.conceptual_id === command?.id &&
          mapping.implementation_id === "FILE-src/frobnicate.ts",
      ),
    ).toBe(true)
    expect(architecture.components.some((component) => component.label_role === "CAPABILITY")).toBe(
      false,
    )
  })

  test("capabilities own their surfaces while reaching behavior stays a relation", async () => {
    const analyzed = await analyzeFixture("capabilities", "capabilities")
    const architecture = analyzed.built.architecture
    const reporting = architecture.components.find((component) => component.label === "Reporting")
    const storage = architecture.components.find((component) => component.label === "Storage")

    expect(reporting).toBeDefined()
    expect(storage).toBeDefined()
    expect(reporting?.public_surface).toContain("ReportingService")
    expect(reporting?.public_surface).toContain("report")
    expect(reporting?.public_surface).not.toContain("save")
    expect(reporting?.public_surface).not.toContain("StorageService")
    expect(storage?.public_surface).toContain("StorageService")
    expect(storage?.public_surface).toContain("save")
    expect(storage?.public_surface).not.toContain("report")
    expect(storage?.public_surface).not.toContain("ReportingService")
    expect(reporting?.summary).toContain("Provides reporting behavior")
    expect(reporting?.summary).not.toContain("Owns exported symbols")
    expect(storage?.summary).toContain("Provides storage behavior")

    const callsRelationship = architecture.relationships.find(
      (relationship) =>
        relationship.source_id === reporting?.id &&
        relationship.target_id === storage?.id &&
        relationship.type === "calls",
    )
    expect(callsRelationship).toBeDefined()
    expect(callsRelationship?.evidence.length).toBeGreaterThan(0)

    const sections = ComponentDossiers.sections(
      dossierGraph(analyzed.built),
      dossierImplementation(analyzed.built),
      dossierFlows(analyzed.flows),
    )
    const storageDossier = sections.find((section) => section.id === `directory-${storage?.id}`)
    expect(storageDossier).toBeDefined()
    const storageSurface = publicSurfaceBlock(storageDossier?.text ?? "")
    expect(storageSurface).toContain("- StorageService —")
    expect(storageSurface).toContain("- save —")
    expect(storageSurface).not.toContain("- report —")
    expect(storageSurface).not.toContain("ReportingService")
    expect(storageDossier?.text).toContain("<- Reporting: calls")

    const reportingDossier = sections.find((section) => section.id === `directory-${reporting?.id}`)
    const reportingSurface = publicSurfaceBlock(reportingDossier?.text ?? "")
    expect(reportingSurface).toContain("- ReportingService —")
    expect(reportingSurface).not.toContain("- save —")
    expect(reportingDossier?.text).toContain("-> Storage: calls")
  })

  test("generated architecture alone answers the five 0029 questions without source", async () => {
    const capabilities = await analyzeFixture("capabilities", "capabilities")
    const basic = await analyzeFixture("typescript-basic", "typescript-basic")
    const capabilityArchitecture = capabilities.built.architecture
    const basicArchitecture = basic.built.architecture

    expect(capabilityArchitecture.system.summary).toContain(
      "Purpose (derived from observed behavior)",
    )
    expect(capabilityArchitecture.system.summary).toContain("Reporting")
    expect(capabilityArchitecture.system.summary).toContain("Storage")
    expect(capabilityArchitecture.system.summary).toContain(
      "authored audience and success criteria are absent",
    )
    expect(capabilityArchitecture.components.map((component) => component.label)).toEqual(
      expect.arrayContaining(["Reporting", "Storage"]),
    )
    for (const label of ["Reporting", "Storage"]) {
      const component = capabilityArchitecture.components.find((item) => item.label === label)
      expect(component?.summary).toContain("Provides")
      expect(component?.unknowns).toBeDefined()
    }
    const flowSteps = capabilities.flows.flatMap((flow) => flow.steps.map((step) => step.nodeId))
    expect(flowSteps).toContain("SYM-src/reporting/service.ts#ReportingService.report")
    expect(flowSteps).toContain("SYM-src/storage/store.ts#StorageService.save")
    expect(
      capabilityArchitecture.relationships.some((relationship) => relationship.type === "calls"),
    ).toBe(true)
    expect(capabilityArchitecture.coverage.entry_points_without_sinks).toBeDefined()
    expect(capabilityArchitecture.coverage.unassigned).toBeDefined()

    expect(basicArchitecture.system.summary).toContain("Data boundaries:")
    expect(basicArchitecture.system.summary).toContain("Filesystem generated.txt")
    expect(basicArchitecture.system.summary).toContain("Network example.com")
    expect(basicArchitecture.system.summary).toContain("External dependencies (1): Example com")
    expect(basicArchitecture.data_stores.map((store) => store.label)).toEqual(
      expect.arrayContaining(["Filesystem generated.txt", "Network example.com"]),
    )
    expect(basicArchitecture.external_systems.map((system) => system.label)).toContain(
      "Example com",
    )
    expect(basicArchitecture.coverage.entry_points_without_sinks.length).toBeGreaterThan(0)

    const generatedJson = JSON.stringify({
      capabilities: capabilityArchitecture,
      basic: basicArchitecture,
    })
    expect(generatedJson).not.toContain("return value.trim()")
    expect(generatedJson).not.toContain("return left + right")
    for (const component of [
      ...capabilityArchitecture.components,
      ...basicArchitecture.components,
    ]) {
      expect(component.label).not.toContain("src/")
      expect(component.label).not.toContain("bin/")
      expect(component.label_role.length).toBeGreaterThan(0)
      expect(component.label_anchor.length).toBeGreaterThan(0)
      expect(component.label_evidence.length).toBeGreaterThan(0)
    }
  })

  test("conceptual vocabulary stays canonical across audit fixtures", async () => {
    const allowedTypes = new Set<string>(GENERATED_CONCEPTUAL_ELEMENT_TYPES)
    for (const fixtureName of [
      "orphan-directory",
      "ambiguous-ownership",
      "command-without-capability",
      "capabilities",
      "typescript-basic",
    ]) {
      const analyzed = await analyzeFixture(fixtureName, fixtureName)
      const architecture = analyzed.built.architecture
      const elements = [
        architecture.system,
        ...architecture.subsystems,
        ...architecture.components,
        ...architecture.interfaces,
        ...architecture.data_stores,
        ...architecture.external_systems,
      ]
      for (const element of elements) {
        expect(allowedTypes.has(element.type)).toBe(true)
        expect(["file", "module", "symbol"].includes(element.type)).toBe(false)
        expect(element.label_evidence.length).toBeGreaterThan(0)
      }
      expect(architecture.relationships.length).toBeGreaterThan(0)
      const relationshipKeys = architecture.relationships.map(
        (relationship) =>
          `${relationship.source_id}\u0000${relationship.type}\u0000${relationship.target_id}`,
      )
      expect(new Set(relationshipKeys).size).toBe(relationshipKeys.length)
    }
  })

  test("architecture diagnostics stay component or cycle scoped with evidence", async () => {
    const analyzed = await analyzeFixture("capabilities", "capabilities")
    const root = join(fixturesDirectory, "capabilities")
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) throw new Error("analysis unavailable")

    const findings = new DiagnosticsEngine().run({
      elements: snapshot.elements,
      relationships: snapshot.relationships,
      entryPoints: snapshot.entryPoints,
      coverage: analyzed.built.architecture.coverage,
      components: analyzed.built.architecture.components,
      architecture: analyzed.built.architecture,
      implementation: analyzed.built.implementation,
      mappings: analyzed.built.mappings,
    })
    const architectureFindings = findings.filter((finding) =>
      ["ARC-001", "ARC-002", "ARC-003", "ARC-004", "ARC-011", "ARC-012"].includes(finding.rule_id),
    )
    const componentIds = new Set(
      analyzed.built.architecture.components.map((component) => component.id),
    )
    for (const finding of architectureFindings) {
      expect(finding.evidence.length).toBeGreaterThan(0)
      if (finding.rule_id === "ARC-001") {
        expect(finding.affected_ids.every((affectedId) => componentIds.has(affectedId))).toBe(true)
        continue
      }
      expect(finding.affected_ids).toHaveLength(1)
      expect(componentIds.has(finding.affected_ids[0] ?? "")).toBe(true)
    }
    expect(
      architectureFindings.some(
        (finding) => finding.affected_ids.length > 1 && finding.rule_id !== "ARC-001",
      ),
    ).toBe(false)
  })
})
