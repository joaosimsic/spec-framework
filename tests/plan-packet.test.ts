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
  const edges = Array.from({ length: 150 }, (_, index) => ({
    sourceId: `CMP-${index % 80}`,
    targetId: `CMP-${(index + 1) % 80}`,
    type: "calls",
    label: "calls",
    confidence: "observed",
  }))
  await envelope(directory, "graph-depth-4.json", {
    nodes,
    edges,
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
  test("keeps findings, unknowns, and coverage before complete flow detail", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.present(packet)
    expect(presentError).toBeNull()
    const sections = presented?.sections ?? []
    const text = sections.map((section) => `## ${section.title}\n\n${section.text}`).join("\n\n")
    expect(text).toContain("## Findings")
    expect(text).toContain("## Unknowns")
    expect(text).toContain("## Coverage")
    expect(text).toContain("## Flows")
    expect(text).toContain("FLOW-0 ")
    expect(text).toContain("FLOW-299 ")
    expect(text).toContain("- total: 150")
    expect(text).toContain("Component 79")
    expect(text).not.toContain("- more:")
    expect(text).not.toContain("[packet truncated]")
    const ids = sections.map((section) => section.id)
    expect(ids.indexOf("findings")).toBeLessThan(ids.indexOf("flows"))
    expect(ids.indexOf("unknowns")).toBeLessThan(ids.indexOf("flows"))
    expect(ids.indexOf("coverage")).toBeLessThan(ids.indexOf("flows"))
  })
})
