import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PacketPresenter } from "../src/refinement/packet-presenter"
import type { BlindPacket } from "../src/refinement/types"

async function envelope(directory: string, name: string, data: unknown): Promise<void> {
  await writeFile(join(directory, name), JSON.stringify({ data }))
}

async function createPacket(): Promise<BlindPacket> {
  const directory = await mkdtemp(join(tmpdir(), "plan-packet-"))
  await mkdir(join(directory, "view"), { recursive: true })
  const nodes = Array.from({ length: 80 }, (_, index) => ({
    id: `CMP-${index}`,
    label: `Component ${index}`,
    kind: "component",
    parent_id: null,
    summary: "Evidence-bound component.",
    confidence: "inferred",
  }))
  const flows = Array.from({ length: 300 }, (_, flowIndex) => ({
    id: `FLOW-${flowIndex}`,
    entryPointId: `ENTRY-${flowIndex}`,
    steps: [{ nodeId: "CMP-0", filePath: "src/main.ts", line: 1, kind: "entry" }],
    sources: Array.from({ length: 20 }, (_, sourceIndex) => ({
      nodeId: `CMP-${sourceIndex % 80}`,
      channel: "network",
      source: "fetch",
      target: `https://host-${sourceIndex}.invalid/events`,
      line: sourceIndex + 1,
    })),
    sinks: [],
    unknowns: [],
  }))
  const findings = Array.from({ length: 120 }, (_, index) => ({
    id: `FIND-${index}`,
    ruleId: "ARC-001",
    title: "Repeated boundary",
    severity: "warning",
    status: "open",
    affectedElements: [`CMP-${index % 80}`],
    evidence: [{ kind: "file", reference: "fetch", file: "src/main.ts", line: 1 }],
    explanation: "The same boundary is reached repeatedly.",
  }))
  const unknowns = Array.from({ length: 30 }, (_, index) => ({
    reason: `unresolved call ${index}`,
    source: "src/main.ts",
  }))
  await envelope(directory, "graph-depth-4.json", {
    nodes,
    edges: [],
  })
  await envelope(directory, "findings.json", findings)
  await envelope(directory, "flows.json", flows)
  await envelope(directory, "architecture.json", {
    coverage: {
      mapped: nodes.map((node) => node.id),
      unmapped: [],
      partial: [],
      stale: [],
      ambiguous: [],
      entry_points_without_sinks: [],
      behavior_without_implementation: [],
      external_systems: [],
      unassigned: [],
    },
    summary: { components: nodes.length, flows: flows.length },
    unknowns,
  })
  await writeFile(
    join(directory, "implementation.json"),
    JSON.stringify({ data: { mappings: [] } }),
  )
  await writeFile(join(directory, "view", "map-text.txt"), "Map view\n")

  return {
    directory,
    manifestPath: join(directory, "packet.json"),
    files: [],
    subjectName: "budget-plan",
    subjectCommit: "subject",
    toolCommit: "tool",
    specHash: "hash",
  }
}

describe("plan packet", () => {
  test("keeps findings, unknowns, and coverage before capped flow detail", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.present(packet)
    expect(presentError).toBeNull()
    const output = presented?.output ?? ""
    expect(output).toContain("## Findings")
    expect(output).toContain("## Unknowns")
    expect(output).toContain("## Coverage")
    expect(output).toContain("## Flows")
    expect(output.length).toBeLessThanOrEqual(40100)
    expect(output.indexOf("## Findings")).toBeLessThan(output.indexOf("## Flows"))
    expect(output.indexOf("## Unknowns")).toBeLessThan(output.indexOf("## Flows"))
    expect(output.indexOf("## Coverage")).toBeLessThan(output.indexOf("## Flows"))
  })
})
