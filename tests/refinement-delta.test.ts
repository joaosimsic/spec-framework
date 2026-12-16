import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PacketDeltaBuilder } from "../src/refinement/packet-delta"

async function packetFiles(
  directory: string,
  value: {
    componentSummary: string
    boundarySummary: string
    extraComponent: boolean
    edgeLabel: string
    flowStep: number
    findingTitle: string
    unknownReason: string
    mapped: number
  },
): Promise<void> {
  await mkdir(directory, { recursive: true })
  await writeFile(
    join(directory, "graph-depth-4.json"),
    `${JSON.stringify({
      data: {
        nodes: [
          {
            id: "CMP-A",
            kind: "component",
            label: "A",
            summary: value.componentSummary,
          },
          ...(value.extraComponent
            ? [{ id: "CMP-B", kind: "component", label: "B", summary: "new" }]
            : []),
          { id: "DATA-1", kind: "data_store", label: "DB", summary: value.boundarySummary },
        ],
        edges: [{ sourceId: "CMP-A", targetId: "DATA-1", type: "reads", label: value.edgeLabel }],
      },
    })}\n`,
  )
  await writeFile(
    join(directory, "flows.json"),
    `${JSON.stringify({
      data: [
        {
          id: "FLO-1",
          entryPointId: "ENTRY-1",
          steps: [{ nodeId: "CMP-A", line: value.flowStep }],
          sources: [],
          sinks: [],
          unknowns: [],
        },
      ],
    })}\n`,
  )
  await writeFile(
    join(directory, "findings.json"),
    `${JSON.stringify({
      data: [
        {
          id: "FIND-1",
          rule_id: "ARC-1",
          category: "logic_inefficiency",
          family: "deterministic",
          title: value.findingTitle,
          severity: "warning",
          status: "open",
          confidence: "inferred",
          scope: {
            entry_point_id: null,
            component_id: null,
            symbol_id: null,
            lineage_path_id: null,
            scenario_id: null,
            session_id: null,
          },
          affected_ids: [],
          evidence: [],
          explanation: "",
          recommendation: "",
          unknowns: [],
          comparative: null,
        },
      ],
    })}\n`,
  )
  await writeFile(
    join(directory, "architecture.json"),
    `${JSON.stringify({
      data: {
        unknowns: [{ id: "UNK-1", reason: value.unknownReason, source: "import" }],
        coverage: { mapped: value.mapped },
      },
    })}\n`,
  )
}

describe("packet delta", () => {
  test("detects changes across every enforceable packet section", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-delta-"))
    const previous = join(root, "previous")
    const current = join(root, "current")
    await Promise.all([
      packetFiles(previous, {
        componentSummary: "old",
        boundarySummary: "old boundary",
        extraComponent: false,
        edgeLabel: "old edge",
        flowStep: 1,
        findingTitle: "old finding",
        unknownReason: "old unknown",
        mapped: 1,
      }),
      packetFiles(current, {
        componentSummary: "new",
        boundarySummary: "new boundary",
        extraComponent: true,
        edgeLabel: "new edge",
        flowStep: 2,
        findingTitle: "new finding",
        unknownReason: "new unknown",
        mapped: 2,
      }),
    ])

    const [delta, error] = await PacketDeltaBuilder.build(previous, current)

    expect(error).toBeNull()
    expect(delta?.changed_sections).toEqual([
      "components",
      "relations",
      "boundaries",
      "flows",
      "findings",
      "unknowns",
      "coverage",
    ])
    expect(delta?.components.added).toContain("CMP-B")
    expect(delta?.components.changed).toContain("CMP-A")
    expect(delta?.relations.changed).toContain("CMP-A>reads>DATA-1")
    expect(delta?.flows.changed).toContain("FLO-1")
    expect(delta?.findings.changed).toContain("FIND-1")
    expect(delta?.unknowns.changed).toContain("UNK-1")
    expect(delta?.coverage.changed).toEqual(["coverage"])
  })

  test("reports no changed sections for an unchanged packet and can be read back", async () => {
    const root = await mkdtemp(join(tmpdir(), "refinement-delta-"))
    const previous = join(root, "previous")
    const current = join(root, "current")
    const value = {
      componentSummary: "same",
      boundarySummary: "same boundary",
      extraComponent: false,
      edgeLabel: "same edge",
      flowStep: 1,
      findingTitle: "same finding",
      unknownReason: "same unknown",
      mapped: 1,
    }
    await Promise.all([packetFiles(previous, value), packetFiles(current, value)])

    const [written, writeError] = await PacketDeltaBuilder.write(previous, current)
    const [read, readError] = await PacketDeltaBuilder.read(current)

    expect(writeError).toBeNull()
    expect(written?.changed_sections).toEqual([])
    expect(readError).toBeNull()
    expect(read).toEqual(written)
  })
})
