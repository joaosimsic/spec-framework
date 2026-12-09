import { describe, expect, test } from "bun:test"
import { cp, mkdtemp, rename, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GENERATED_CONCEPTUAL_ELEMENT_TYPES, GENERATED_RELATIONSHIP_TYPES } from "../src/spec"

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")

async function analyze(root: string, projectName = "typescript-basic") {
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
    projectName,
    root,
    elements: snapshot.elements,
    relationships: snapshot.relationships,
    entryPoints: snapshot.entryPoints,
    flows,
  })
}

describe("behavior-derived conceptual architecture", () => {
  test("labels components from behavior anchors, never paths", async () => {
    const architecture = await analyze(fixture)
    const labels = architecture.architecture.components.map((component) => component.label).sort()
    expect(labels).toContain("Health endpoint")
    expect(labels).toContain("TypeScript basic")
    expect(labels).toContain("TypeScript basic app")
    expect(labels).not.toContain("Basic")
    for (const component of architecture.architecture.components) {
      expect(component.label.length).toBeGreaterThan(0)
      expect(component.label_evidence.length).toBeGreaterThan(0)
      expect(component.label).not.toContain("src/")
      expect(component.label).not.toContain("bin/")
      expect(component.provenance).not.toContain("directory")
    }
    expect(
      architecture.architecture.components.every(
        (component) => component.parent_id !== null && component.parent_id.startsWith("SUB-"),
      ),
    ).toBe(true)
  })

  test("does not name conceptual elements after directories", async () => {
    const root = join(import.meta.dir, "fixtures", "repositories", "bad-directory-names")
    const architecture = await analyze(root, "bad-directory-names")
    const labels = architecture.architecture.components.map((component) => component.label).sort()
    expect(labels).toContain("Bad directory names")
    expect(labels).toContain("Status endpoint")
    expect(labels.some((label) => label.includes("nondescript"))).toBe(false)
    expect(labels.some((label) => label.includes("random"))).toBe(false)
  })

  test("aggregates exported symbols into one surface per package anchor", async () => {
    const architecture = await analyze(fixture)
    const interfaces = architecture.architecture.interfaces
    const anchors = interfaces.map((item) => `${item.label_role}:${item.label_anchor}`)
    expect(new Set(anchors).size).toBe(anchors.length)
    expect(interfaces.length).toBeLessThanOrEqual(architecture.architecture.components.length)
    expect(interfaces.every((item) => item.parent_id !== null)).toBe(true)
    const api = interfaces.find((item) => item.label_anchor === "typescript-basic")
    expect(api?.public_surface.length).toBeGreaterThan(0)
    expect(api?.summary).toContain("package surface")
    expect(api?.label.endsWith(" interface")).toBe(true)
    const componentLabels = new Set(
      architecture.architecture.components.map((component) => component.label),
    )
    expect(interfaces.every((item) => !componentLabels.has(item.label))).toBe(true)
    expect(
      architecture.architecture.relationships.every(
        (relationship) => relationship.source_id !== relationship.target_id,
      ),
    ).toBe(true)
  })

  test("aggregates data access per channel boundary", async () => {
    const architecture = await analyze(fixture)
    const labels = architecture.architecture.data_stores.map((item) => item.label)
    expect(new Set(labels).size).toBe(labels.length)
    expect(labels.every((label) => label.length > 0)).toBe(true)
    expect(labels.every((label) => !label.includes(":"))).toBe(true)
    for (const store of architecture.architecture.data_stores) {
      expect(store.public_surface.every((target) => target.length > 0)).toBe(true)
      expect(store.data_access.length).toBeGreaterThan(0)
    }
  })

  test("keeps emitted element and relationship types inside the canonical vocabulary", async () => {
    const architecture = await analyze(fixture)
    const elements = [
      architecture.architecture.system,
      ...architecture.architecture.subsystems,
      ...architecture.architecture.components,
      ...architecture.architecture.interfaces,
      ...architecture.architecture.data_stores,
      ...architecture.architecture.external_systems,
    ]
    const kinds = new Set<string>(GENERATED_CONCEPTUAL_ELEMENT_TYPES)
    const relationshipTypes = new Set<string>(GENERATED_RELATIONSHIP_TYPES)
    for (const element of elements) expect(kinds.has(element.type)).toBe(true)
    for (const relationship of architecture.architecture.relationships) {
      expect(relationshipTypes.has(relationship.type)).toBe(true)
    }
  })

  test("keeps implementation out of the conceptual graph and emits mappings", async () => {
    const architecture = await analyze(fixture)
    const elements = [
      architecture.architecture.system,
      ...architecture.architecture.subsystems,
      ...architecture.architecture.components,
      ...architecture.architecture.interfaces,
      ...architecture.architecture.data_stores,
      ...architecture.architecture.external_systems,
    ]
    expect(elements.some((element) => ["file", "symbol", "module"].includes(element.type))).toBe(
      false,
    )
    expect(architecture.implementation.files.length).toBeGreaterThan(0)
    expect(architecture.mappings.length).toBeGreaterThan(0)
    expect(architecture.architecture.coverage.unassigned.length).toBeLessThanOrEqual(
      architecture.implementation.files.length,
    )
    expect(architecture.architecture.coverage.entry_points_without_sinks.length).toBeGreaterThan(0)
  })

  test("keeps conceptual identity and labels stable across directory renames", async () => {
    const first = await analyze(fixture)
    const target = await mkdtemp(join(tmpdir(), "conceptual-rename-"))
    await cp(fixture, target, { recursive: true })
    await rename(join(target, "src", "math.ts"), join(target, "src", "renamed.ts"))
    await writeFile(
      join(target, "src", "service.ts"),
      'import { add } from "./renamed"\n\nexport function run(): number {\n  return add(1, 2)\n}\n',
    )
    const second = await analyze(target)
    const firstComponents = first.architecture.components
      .map((component) => `${component.id}:${component.label}`)
      .sort()
    const secondComponents = second.architecture.components
      .map((component) => `${component.id}:${component.label}`)
      .sort()

    expect(secondComponents).toEqual(firstComponents)
    expect(
      second.mappings.some((mapping) => mapping.implementation_id === "FILE-src/renamed.ts"),
    ).toBe(true)
  }, 30000)
})
