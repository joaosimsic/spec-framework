import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"

const root = join(import.meta.dir, "fixtures", "repositories", "capabilities")

async function analyze() {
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

  return new ConceptualArchitectureBuilder().build({
    projectName: "capabilities",
    root,
    elements: snapshot.elements,
    flows,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
  })
}

describe("capability architecture", () => {
  test("promotes shared services to capabilities and keeps commands as entries", async () => {
    const architecture = await analyze()
    const components = architecture.architecture.components
    const labels = components.map((component) => component.label).sort()

    expect(labels).toContain("Reporting")
    expect(labels).toContain("Storage")
    expect(labels).not.toContain("Report")
    expect(labels).not.toContain("Archive")
    expect(labels.filter((label) => ["Reporting", "Storage"].includes(label))).toHaveLength(2)
    const reporting = components.find((component) => component.label === "Reporting")
    expect(reporting?.label_role).toBe("CAPABILITY")
    expect(reporting?.entry_points.length).toBeGreaterThan(1)
  })

  test("emits capability-to-capability interactions", async () => {
    const architecture = await analyze()
    const byId = new Map(
      architecture.architecture.components.map((component) => [component.id, component.label]),
    )
    const interactions = architecture.architecture.relationships
      .filter((relationship) => relationship.type === "calls")
      .map((relationship) => [byId.get(relationship.source_id), byId.get(relationship.target_id)])

    expect(interactions).toContainEqual(["Reporting", "Storage"])
  })

  test("merges evidence for repeated component relationships", async () => {
    const architecture = await analyze()
    const repeated = architecture.architecture.relationships.filter(
      (relationship) => relationship.evidence.length > 1,
    )
    expect(repeated.length).toBeGreaterThan(0)
    expect(new Set(architecture.architecture.relationships.map((item) => item.id)).size).toBe(
      architecture.architecture.relationships.length,
    )
  })

  test("does not create capabilities from directory names without behavior", async () => {
    const architecture = await analyze()
    const labels = architecture.architecture.components.map((component) => component.label)
    expect(labels.every((label) => !label.includes("src/"))).toBe(true)
    expect(labels).not.toContain("Bin")
  })
})
