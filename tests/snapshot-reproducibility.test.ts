import { describe, expect, test } from "bun:test"
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { cp, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { GENERATED_BUNDLE_RENDERER_VERSION, GeneratedBundleWriter } from "../src/bundle"
import { SpecFrameworkConfigLoader } from "../src/config"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { GeneratedSpecBuilder } from "../src/generation"
import {
  ANALYSIS_SCHEMA_VERSION,
  SnapshotIdentityFactory,
  type ProjectRecord,
  type SnapshotIdentityInput,
  type SnapshotRecord,
} from "../src/persistence"
import type { GeneratedSpec } from "../src/spec"
import { AnalysisRuntime } from "../src/workbench/analysis-runtime"

const fixturesDirectory = join(import.meta.dir, "fixtures", "repositories")

interface BundleManifest {
  version: number
  snapshot_id: string
  commit: string
  dirty: boolean
  schema_version: number
  analyzer: string
  analyzer_version: string
  rule_version: string
  prompt_version: string
  model_version: string
  renderer_version: string
  input_hashes: string[]
  generated: Record<string, string>
}

function sha256Hex(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex")
}

function identityInput(): SnapshotIdentityInput {
  return {
    projectId: "PROJ-1",
    commit: "abc123",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "2",
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    inputHashes: ["input-hash-b", "input-hash-a"],
  }
}

async function analyzeAndBuild(
  reversedFiles: boolean,
  createdAt: string,
): Promise<{
  spec: GeneratedSpec
  snapshotRecord: SnapshotRecord
  inputHashes: string[]
}> {
  const root = join(fixturesDirectory, "typescript-basic")
  const [scan, scanError] = await new RepositoryScanner().scan(root)
  expect(scanError).toBeNull()
  if (scan === null) throw new Error("scan unavailable")
  const files = reversedFiles ? [...scan.files].reverse() : scan.files
  const [irSnapshot, irError] = await new TypeScriptAdapter().analyze(root, files)
  expect(irError).toBeNull()
  if (irSnapshot === null) throw new Error("analysis unavailable")
  const flows = new FlowAnalyzer().analyze(
    irSnapshot.elements,
    irSnapshot.relationships,
    irSnapshot.entryPoints,
  )
  const architecture = await new ConceptualArchitectureBuilder().build({
    projectName: "typescript-basic",
    root,
    elements: irSnapshot.elements,
    relationships: irSnapshot.relationships,
    entryPoints: irSnapshot.entryPoints,
    flows,
  })
  const [config, configError] = await new SpecFrameworkConfigLoader(root).load()
  expect(configError).toBeNull()
  if (config === null) throw new Error("config unavailable")
  const project: ProjectRecord = {
    id: "PROJ-1",
    name: "typescript-basic",
    repositoryPath: root,
    analysisOptions: { staticAnalysis: true, semanticAnalysis: false, flowAnalysis: true },
    createdAt: "2026-01-01T00:00:00.000Z",
  }
  const inputHashes = scan.files.map((file) => file.hash)
  const identity = SnapshotIdentityFactory.create({
    projectId: project.id,
    commit: "abc123",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "2",
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    inputHashes,
  })
  const snapshotRecord: SnapshotRecord = {
    id: identity.id,
    projectId: project.id,
    runId: "RUN-1",
    commit: "abc123",
    dirty: false,
    analyzer: "typescript",
    analyzerVersion: "2",
    schemaVersion: ANALYSIS_SCHEMA_VERSION,
    ruleVersion: "1",
    promptVersion: "1",
    modelVersion: "none",
    fingerprint: identity.fingerprint,
    nodeCount: irSnapshot.elements.length,
    edgeCount: irSnapshot.relationships.length,
    flowCount: flows.length,
    findingCount: irSnapshot.findings.length,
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
    createdAt,
  }
  const spec = await new GeneratedSpecBuilder().build({
    root,
    config,
    project,
    snapshot: snapshotRecord,
    elements: irSnapshot.elements,
    relationships: irSnapshot.relationships,
    entryPoints: irSnapshot.entryPoints,
    files: files.map((file) => ({ path: file.path })),
    flows,
    callables: irSnapshot.callables,
    behaviors: irSnapshot.behaviors,
    findings: irSnapshot.findings,
    boundaries: irSnapshot.boundaries,
    lineage: irSnapshot.lineage,
    architecture,
    hypotheses: [],
  })

  return { spec, snapshotRecord, inputHashes }
}

async function createGitRepository(): Promise<string> {
  const target = await mkdtemp(join(tmpdir(), "snapshot-reproducibility-"))
  await cp(join(fixturesDirectory, "typescript-basic"), target, { recursive: true })
  execFileSync("git", ["init"], { cwd: target, stdio: "ignore" })
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: target })
  execFileSync("git", ["config", "user.name", "Test"], { cwd: target })
  execFileSync("git", ["add", "."], { cwd: target })
  execFileSync("git", ["commit", "-m", "initial"], { cwd: target, stdio: "ignore" })

  return target
}

async function analyzeWithRuntime(
  runtime: AnalysisRuntime,
): Promise<{ snapshotId: string | null }> {
  const project = runtime.currentProject()
  expect(project).not.toBeNull()
  if (project === null) throw new Error("project unavailable")
  const [job, jobError] = runtime.jobs.start(project)
  expect(jobError).toBeNull()
  if (job === null) throw new Error("job unavailable")
  for (let attempt = 0; attempt < 200; attempt++) {
    const current = runtime.jobs.get(job.id)
    if (current !== null && ["succeeded", "failed", "cancelled"].includes(current.state)) {
      expect(current.state).toBe("succeeded")
      return { snapshotId: current.snapshotId }
    }
    await Bun.sleep(50)
  }

  throw new Error("analysis did not finish")
}

describe("snapshot reproducibility", () => {
  test("identity ignores input hash order and changes with every identity input", () => {
    const base = identityInput()
    const baseIdentity = SnapshotIdentityFactory.create(base)
    expect(baseIdentity.id.startsWith("SNAP-")).toBe(true)
    const reordered = SnapshotIdentityFactory.create({
      ...base,
      inputHashes: [...base.inputHashes].reverse(),
    })
    expect(reordered.id).toBe(baseIdentity.id)

    const variants: Partial<SnapshotIdentityInput>[] = [
      { projectId: "PROJ-2" },
      { commit: "def456" },
      { dirty: true },
      { analyzer: "inventory" },
      { analyzerVersion: "3" },
      { schemaVersion: ANALYSIS_SCHEMA_VERSION + 1 },
      { ruleVersion: "2" },
      { promptVersion: "2" },
      { modelVersion: "other-model" },
      { inputHashes: ["input-hash-c"] },
    ]
    for (const overrides of variants) {
      const variantIdentity = SnapshotIdentityFactory.create({ ...base, ...overrides })
      expect(variantIdentity.id).not.toBe(baseIdentity.id)
    }
  })

  test("fixture analysis writes byte-identical spec and bundle output and detects tampering", async () => {
    const first = await analyzeAndBuild(false, "2026-01-01T00:00:00.000Z")
    const second = await analyzeAndBuild(true, "2026-02-02T00:00:00.000Z")
    expect(second.snapshotRecord.id).toBe(first.snapshotRecord.id)
    expect(second.spec.snapshot.id).toBe(first.spec.snapshot.id)
    expect(JSON.stringify(second.spec)).toBe(JSON.stringify(first.spec))

    const bundleRoot = await mkdtemp(join(tmpdir(), "snapshot-reproducibility-bundle-"))
    const bundleOptions = {
      ruleVersion: first.snapshotRecord.ruleVersion,
      promptVersion: first.snapshotRecord.promptVersion,
      modelVersion: first.snapshotRecord.modelVersion,
      inputHashes: first.inputHashes,
    }
    const [firstBundle, firstBundleError] = await new GeneratedBundleWriter().write(
      bundleRoot,
      first.spec,
      { ...bundleOptions, output: join(bundleRoot, "first"), force: true },
    )
    expect(firstBundleError).toBeNull()
    if (firstBundle === null) throw new Error("first bundle unavailable")
    const [secondBundle, secondBundleError] = await new GeneratedBundleWriter().write(
      bundleRoot,
      second.spec,
      { ...bundleOptions, output: join(bundleRoot, "second"), force: true },
    )
    expect(secondBundleError).toBeNull()
    if (secondBundle === null) throw new Error("second bundle unavailable")

    expect(secondBundle.files.map((file) => basename(file)).sort()).toEqual(
      firstBundle.files.map((file) => basename(file)).sort(),
    )
    for (const file of firstBundle.files) {
      const firstBytes = await Bun.file(join(bundleRoot, file)).bytes()
      const secondBytes = await Bun.file(join(secondBundle.path, basename(file))).bytes()
      expect(sha256Hex(secondBytes)).toBe(sha256Hex(firstBytes))
    }

    const manifest = JSON.parse(
      await readFile(join(firstBundle.path, "manifest.json"), "utf8"),
    ) as BundleManifest
    expect(manifest.snapshot_id).toBe(first.snapshotRecord.id)
    expect(manifest.commit).toBe(first.snapshotRecord.commit)
    expect(manifest.dirty).toBe(first.snapshotRecord.dirty)
    expect(manifest.schema_version).toBe(first.snapshotRecord.schemaVersion)
    expect(manifest.analyzer).toBe(first.snapshotRecord.analyzer)
    expect(manifest.analyzer_version).toBe(first.snapshotRecord.analyzerVersion)
    expect(manifest.rule_version).toBe(first.snapshotRecord.ruleVersion)
    expect(manifest.prompt_version).toBe(first.snapshotRecord.promptVersion)
    expect(manifest.model_version).toBe(first.snapshotRecord.modelVersion)
    expect(manifest.renderer_version).toBe(GENERATED_BUNDLE_RENDERER_VERSION)
    expect(manifest.input_hashes).toEqual([...new Set(first.inputHashes)].sort())
    expect(Object.keys(manifest.generated).sort()).toEqual(
      firstBundle.files
        .map((file) => basename(file))
        .filter((name) => name !== "manifest.json")
        .sort(),
    )
    for (const [name, expectedHash] of Object.entries(manifest.generated)) {
      const content = await Bun.file(join(firstBundle.path, name)).bytes()
      expect(sha256Hex(content)).toBe(expectedHash)
    }

    for (const name of Object.keys(manifest.generated)) {
      const path = join(firstBundle.path, name)
      const original = await Bun.file(path).bytes()
      await writeFile(path, Buffer.concat([original, Buffer.from("tampered")]))
      const tampered = await Bun.file(path).bytes()
      expect(sha256Hex(tampered)).not.toBe(manifest.generated[name])
      await writeFile(path, original)
      const restored = await Bun.file(path).bytes()
      expect(sha256Hex(restored)).toBe(manifest.generated[name])
    }
  })

  test("runtime analysis twice keeps snapshot identity and CLI bundle manifest fields", async () => {
    const target = await createGitRepository()
    const [runtime, runtimeError] = await AnalysisRuntime.create(target)
    expect(runtimeError).toBeNull()
    if (runtime === null) throw new Error("runtime unavailable")

    const firstRun = await analyzeWithRuntime(runtime)
    const project = runtime.currentProject()
    expect(project).not.toBeNull()
    if (project === null) throw new Error("project unavailable")
    const firstSnapshot = runtime.latest(project)
    expect(firstSnapshot).not.toBeNull()
    if (firstSnapshot === null) throw new Error("snapshot unavailable")
    expect(firstRun.snapshotId).toBe(firstSnapshot.id)
    const specPath = join(target, "spec", "generated", "spec.gen.json")
    const firstSpecBytes = await Bun.file(specPath).bytes()
    const artifactHashes = runtime.artifacts.list(firstSnapshot.id).map((artifact) => artifact.hash)

    const secondRun = await analyzeWithRuntime(runtime)
    expect(secondRun.snapshotId).toBe(firstRun.snapshotId)
    const secondSpecBytes = await Bun.file(specPath).bytes()
    expect(sha256Hex(secondSpecBytes)).toBe(sha256Hex(firstSpecBytes))
    const secondSnapshot = runtime.latest(project)
    expect(secondSnapshot?.id).toBe(firstSnapshot.id)
    runtime.close()

    const bundleOutput = join(target, "spec", "audit", "audit-cli-check")
    const cliResult = spawnSync(
      "bun",
      [
        join(import.meta.dir, "..", "bin", "spec.ts"),
        "bundle",
        "--output",
        bundleOutput,
        "--force",
      ],
      { cwd: target, encoding: "utf8", timeout: 60000 },
    )
    expect(cliResult.status).toBe(0)
    const manifest = JSON.parse(
      await readFile(join(bundleOutput, "manifest.json"), "utf8"),
    ) as BundleManifest
    expect(manifest.snapshot_id).toBe(firstSnapshot.id)
    expect(manifest.commit).toBe(firstSnapshot.commit)
    expect(manifest.dirty).toBe(firstSnapshot.dirty)
    expect(manifest.schema_version).toBe(firstSnapshot.schemaVersion)
    expect(manifest.analyzer).toBe(firstSnapshot.analyzer)
    expect(manifest.analyzer_version).toBe(firstSnapshot.analyzerVersion)
    expect(manifest.rule_version).toBe(firstSnapshot.ruleVersion)
    expect(manifest.prompt_version).toBe(firstSnapshot.promptVersion)
    expect(manifest.model_version).toBe(firstSnapshot.modelVersion)
    expect(manifest.renderer_version).toBe(GENERATED_BUNDLE_RENDERER_VERSION)
    expect(manifest.input_hashes).toEqual([...new Set(artifactHashes)].sort())
    expect(manifest.generated["spec.gen.json"]).toBeDefined()
    const bundledSpec = await Bun.file(join(bundleOutput, "spec.gen.json")).bytes()
    expect(sha256Hex(bundledSpec)).toBe(manifest.generated["spec.gen.json"])
  })
})
