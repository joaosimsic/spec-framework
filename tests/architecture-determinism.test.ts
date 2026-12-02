import { describe, expect, test } from "bun:test"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { ConceptualArchitectureBuilder } from "../src/architecture"
import { FlowAnalyzer } from "../src/flows/analyzer"
import { SubjectAnalyzer } from "../src/refinement/subject-analyzer"
import { SubjectPreparer } from "../src/refinement/subject"

const fixture = join(import.meta.dir, "fixtures", "repositories", "typescript-basic")
const toolRoot = resolve(import.meta.dir, "..")

describe("architecture determinism", () => {
  test("produces the same architecture when input collections are reversed", async () => {
    const [scan] = await new RepositoryScanner().scan(fixture)
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot] = await new TypeScriptAdapter().analyze(fixture, scan.files)
    if (snapshot === null) throw new Error("analysis unavailable")
    const flows = new FlowAnalyzer().analyze(
      snapshot.elements,
      snapshot.relationships,
      snapshot.entryPoints,
    )
    const builder = new ConceptualArchitectureBuilder()
    const input = {
      projectName: "typescript-basic",
      root: fixture,
      elements: snapshot.elements,
      relationships: snapshot.relationships,
      entryPoints: snapshot.entryPoints,
      flows,
    }
    const first = await builder.build(input)
    const second = await builder.build({
      ...input,
      elements: [...input.elements].reverse(),
      relationships: [...input.relationships].reverse(),
      entryPoints: [...input.entryPoints].reverse(),
      flows: [...input.flows].reverse(),
    })

    expect(JSON.stringify(second)).toBe(JSON.stringify(first))
  })

  test("produces the same generated spec across fresh analyzer runs", async () => {
    const run = await mkdtemp(join(tmpdir(), "architecture-determinism-"))
    const [subject, prepareError] = await new SubjectPreparer(run).prepare(fixture)
    expect(prepareError).toBeNull()
    if (subject === null) throw new Error("subject unavailable")
    const output = join(run, "determinism")
    const [result, analysisError] = await new SubjectAnalyzer(toolRoot).deterministic(
      subject.root,
      output,
    )
    expect(analysisError).toBeNull()
    expect(result?.deterministic).toBe(true)
    expect(await Bun.file(result?.firstPath ?? "").exists()).toBe(true)
    expect(await Bun.file(result?.secondPath ?? "").exists()).toBe(true)
    expect(result?.diffPath).toBeUndefined()
  }, 60000)
})
