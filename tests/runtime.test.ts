import { describe, expect, test } from "bun:test"
import type { EquivalenceSource } from "../src/equivalence"
import { LcovParser, RuntimeCollector, RuntimeStore } from "../src/runtime"

function source(): EquivalenceSource {
  return {
    hash: "source-hash",
    inventory_hash: "inventory-hash",
    snapshot_id: "SNAP-1",
    commit: "abc",
    nodes: [],
    edges: [],
    flows: [],
    callables: [
      {
        id: "SYM-src/a.ts#run",
        symbolId: "SYM-src/a.ts#run",
        ownerId: "CMP-1",
        name: "run",
        qualifiedName: "run",
        kind: "function",
        scope: "production",
        filePath: "src/a.ts",
        startLine: 1,
        startColumn: 1,
        endLine: 3,
        endColumn: 2,
      },
      {
        id: "SYM-tests/a.test.ts#test",
        symbolId: "SYM-tests/a.test.ts#test",
        ownerId: null,
        name: "test",
        qualifiedName: "test",
        kind: "function",
        scope: "test",
        filePath: "tests/a.test.ts",
        startLine: 1,
        startColumn: 1,
        endLine: 2,
        endColumn: 2,
      },
    ],
    behaviors: [
      {
        id: "SRC-BEH-1",
        symbolId: "SYM-src/a.ts#run",
        ownerId: "CMP-1",
        entryPointIds: [],
        parameters: [],
        returns: [],
        throws: [],
        sideEffects: [],
        dataAccess: [],
        externalCalls: [],
        nodes: [
          {
            id: "BEH-1#0",
            kind: "entry",
            text: null,
            anchor: {
              filePath: "src/a.ts",
              startLine: 1,
              startColumn: 1,
              endLine: 1,
              endColumn: 10,
            },
          },
          {
            id: "BEH-1#1",
            kind: "return",
            text: null,
            anchor: {
              filePath: "src/a.ts",
              startLine: 3,
              startColumn: 3,
              endLine: 3,
              endColumn: 10,
            },
          },
        ],
        edges: [],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [],
      },
    ],
  }
}

describe("runtime evidence", () => {
  test("parses executed LCOV lines and ignores files outside the root", () => {
    const [files, error] = LcovParser.parse(
      "/repo",
      [
        "SF:/repo/src/a.ts",
        "DA:1,1",
        "DA:2,0",
        "DA:3,4",
        "end_of_record",
        "SF:/elsewhere/secret.ts",
        "DA:1,1",
        "end_of_record",
      ].join("\n"),
    )
    expect(error).toBeNull()
    expect(files).toEqual([{ path: "src/a.ts", hit_lines: [1, 3] }])
  })

  test("classifies production callables and behavior nodes", () => {
    const [files, parseError] = LcovParser.parse("/repo", "SF:src/a.ts\nDA:1,1\nend_of_record")
    expect(parseError).toBeNull()
    const evidence = RuntimeCollector.collect(
      source(),
      files ?? [],
      "tests",
      "SF:src/a.ts\nDA:1,1\nend_of_record",
    )
    expect(evidence.scenario.id).toBe("tests")
    expect(evidence.callables).toHaveLength(1)
    expect(evidence.callables[0]?.observed).toBe(true)
    expect(evidence.behavior_nodes).toHaveLength(2)
    expect(evidence.behavior_nodes.find((node) => node.kind === "entry")?.observed).toBe(true)
    expect(evidence.behavior_nodes.find((node) => node.kind === "return")?.observed).toBe(false)
    expect(evidence.metrics.callables_observed).toBe(1)
    expect(evidence.metrics.behavior_nodes_observed).toBe(1)
    expect(evidence.metrics.behavior_nodes_unobserved).toBe(1)
  })

  test("round-trips runtime evidence through the store", async () => {
    const directory = `/tmp/opencode-runtime-${crypto.randomUUID()}`
    const [files] = LcovParser.parse("/repo", "SF:src/a.ts\nDA:1,1\nend_of_record")
    const evidence = RuntimeCollector.collect(
      source(),
      files ?? [],
      "tests",
      "SF:src/a.ts\nDA:1,1\nend_of_record",
    )
    const [path, writeError] = await RuntimeStore.write(directory, evidence)
    expect(writeError).toBeNull()
    expect(path).not.toBeNull()
    const [stored, readError] = await RuntimeStore.read(directory)
    expect(readError).toBeNull()
    expect(stored?.scenario.id).toBe("tests")
    expect(RuntimeStore.fingerprint(stored ?? evidence)).toBe(RuntimeStore.fingerprint(evidence))
  })
})
