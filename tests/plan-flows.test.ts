import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { TypeScriptAdapter } from "../src/analysis/adapters/typescript"
import { RepositoryScanner } from "../src/analysis/scanner"
import { FlowAnalyzer } from "../src/flows/analyzer"

const root = join(import.meta.dir, "fixtures", "repositories", "capabilities")

describe("plan flows", () => {
  test("emits one deterministic flow per entry point without branch fan-out", async () => {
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
    expect(flows).toHaveLength(snapshot.entryPoints.length)
    expect(flows.every((flow) => !flow.id.includes("~"))).toBe(true)
    for (const entry of snapshot.entryPoints) {
      const matching = flows.filter((flow) => flow.entryPointId === entry.id)
      expect(matching).toHaveLength(1)
      expect(matching[0]?.id).toBe(`FLOW-${entry.id}`)
    }
    expect(flows.some((flow) => flow.limitsReached.includes("branch"))).toBe(false)
    expect(flows.every((flow) => (flow.paths?.length ?? 0) > 0)).toBe(true)
    expect(flows.some((flow) => (flow.paths?.length ?? 0) > 1)).toBe(true)
  })

  test("records traversal truncation as an explicit limit and unknown", async () => {
    const [scan, scanError] = await new RepositoryScanner().scan(root)
    expect(scanError).toBeNull()
    if (scan === null) throw new Error("scan unavailable")
    const [snapshot, snapshotError] = await new TypeScriptAdapter().analyze(root, scan.files)
    expect(snapshotError).toBeNull()
    if (snapshot === null) throw new Error("analysis unavailable")
    const flows = new FlowAnalyzer({ maxDepth: 1, maxSteps: 250 }).analyze(
      snapshot.elements,
      snapshot.relationships,
      snapshot.entryPoints,
    )
    const limited = flows.find((flow) => flow.limitsReached.includes("max_depth"))
    expect(limited).toBeDefined()
    expect(limited?.unknowns).toContain("traversal limit reached: max_depth")
    expect(limited?.confidence).toBe("ambiguous")
  })

  test("deduplicates repeated accesses in flow evidence", async () => {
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
    for (const flow of flows) {
      const sourceKeys = flow.sources.map((source) => {
        return `${source.channel}\u0000${source.source}\u0000${source.target ?? ""}`
      })
      const sinkKeys = flow.sinks.map((sink) => {
        return `${sink.channel}\u0000${sink.source}\u0000${sink.target ?? ""}`
      })
      expect(new Set(sourceKeys).size).toBe(sourceKeys.length)
      expect(new Set(sinkKeys).size).toBe(sinkKeys.length)
    }
  })
})
