import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PacketViewStore } from "../src/refinement"
import { PacketPresenter } from "../src/refinement/packet-presenter"
import type { BlindPacket, PresentedPacket } from "../src/refinement"

async function envelope(directory: string, name: string, data: unknown): Promise<void> {
  await writeFile(join(directory, name), `${JSON.stringify({ data })}\n`)
}

async function createPacket(): Promise<BlindPacket> {
  const directory = await mkdtemp(join(tmpdir(), "interview-packet-"))
  await mkdir(join(directory, "view"), { recursive: true })
  const nodes = [
    {
      id: "SYS",
      label: "System",
      kind: "system",
      parent_id: null,
      summary: "Purpose.",
      confidence: "observed",
    },
    {
      id: "SUB",
      label: "Subsystem",
      kind: "subsystem",
      parent_id: "SYS",
      summary: null,
      confidence: "observed",
    },
    {
      id: "CMP-1",
      label: "Capability One",
      kind: "component",
      parent_id: "SUB",
      summary: "Does one thing.",
      confidence: "observed",
    },
    {
      id: "CMP-2",
      label: "Capability Two",
      kind: "component",
      parent_id: "SUB",
      summary: "Does another thing.",
      confidence: "inferred",
    },
    {
      id: "IF-1",
      label: "Interface One",
      kind: "interface",
      parent_id: "CMP-1",
      summary: null,
      confidence: "observed",
    },
    {
      id: "DATA-1",
      label: "Database",
      kind: "data_store",
      parent_id: "SYS",
      summary: "storage",
      confidence: "inferred",
    },
    {
      id: "DATA-2",
      label: "Unused store",
      kind: "data_store",
      parent_id: "SYS",
      summary: "unused storage",
      confidence: "inferred",
    },
    {
      id: "EXT-1",
      label: "Network",
      kind: "external_system",
      parent_id: "SYS",
      summary: "network transport",
      confidence: "inferred",
    },
  ]
  const edges = [
    { sourceId: "CMP-1", targetId: "CMP-2", type: "calls", label: "call", confidence: "observed" },
    { sourceId: "CMP-1", targetId: "DATA-1", type: "reads", label: "read", confidence: "inferred" },
    {
      sourceId: "CMP-2",
      targetId: "DATA-1",
      type: "writes",
      label: "write",
      confidence: "inferred",
    },
    { sourceId: "CMP-2", targetId: "DATA-1", type: "reads", label: "read", confidence: "inferred" },
    {
      sourceId: "CMP-1",
      targetId: "EXT-1",
      type: "uses_external",
      label: "use",
      confidence: "observed",
    },
  ]
  const findings = [
    {
      id: "FIND-1",
      rule_id: "ARC-001",
      category: "logic_inefficiency",
      family: "deterministic",
      title: "Circular dependency",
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
      affected_ids: ["CMP-1", "CMP-2"],
      evidence: [{ ref: null, anchor: { file: "src/a.ts", line: 1 }, note: "call" }],
      explanation: "Two capabilities depend on each other.",
      recommendation: "Invert one dependency.",
      unknowns: [],
      comparative: null,
    },
    {
      id: "FIND-2",
      rule_id: "ARC-002",
      category: "logic_inefficiency",
      family: "deterministic",
      title: "High fan-in",
      severity: "warning",
      status: "open",
      confidence: "inferred",
      scope: {
        entry_point_id: null,
        component_id: "CMP-1",
        symbol_id: null,
        lineage_path_id: null,
        scenario_id: null,
        session_id: null,
      },
      affected_ids: ["CMP-1"],
      evidence: [{ ref: "CMP-1", anchor: null, note: "16" }],
      explanation: "Capability has many callers.",
      recommendation: "Split the capability.",
      unknowns: [],
      comparative: null,
    },
  ]
  const flows = [
    {
      id: "FLOW-CLI-1",
      entryPointId: "ENTRY-cli-a",
      steps: [
        { nodeId: "IMP-1", filePath: "src/a.ts", line: 1, kind: "entry" },
        { nodeId: "IMP-2", filePath: "src/b.ts", line: 2, kind: "call" },
        { nodeId: "IMP-3", filePath: "src/c.ts", line: 3, kind: "sink" },
      ],
      sources: [{ nodeId: "IMP-1", channel: "filesystem", source: "read", line: 1 }],
      sinks: [{ nodeId: "IMP-3", channel: "database", source: "write", line: 3 }],
      unknowns: [],
    },
    {
      id: "FLOW-CLI-2",
      entryPointId: "ENTRY-cli-b",
      steps: [{ nodeId: "IMP-1", filePath: "src/a.ts", line: 1, kind: "entry" }],
      sources: [],
      sinks: [],
      unknowns: [],
    },
    {
      id: "FLOW-HTTP-1",
      entryPointId: "ENTRY-http-c",
      steps: [{ nodeId: "IMP-1", filePath: "src/a.ts", line: 1, kind: "entry" }],
      sources: [],
      sinks: [],
      unknowns: [],
    },
  ]
  await envelope(directory, "graph-depth-4.json", { nodes, edges })
  await envelope(directory, "findings.json", findings)
  await envelope(directory, "flows.json", flows)
  await envelope(directory, "architecture.json", {
    coverage: {
      mapped: ["CMP-1", "CMP-2"],
      unmapped: [],
      unassigned: ["FILE-a", "FILE-b"],
      externalSystems: ["EXT-1"],
    },
    summary: { components: 2, flows: 3 },
    unknowns: [
      { source: "ai:diagnosis", reason: "Alpha: Unable to connect." },
      { source: "ai:hypothesis", reason: "Beta: Unable to connect." },
      { source: "import", reason: "Unresolved call target" },
    ],
  })
  await writeFile(
    join(directory, "implementation.json"),
    JSON.stringify({
      data: {
        mappings: [
          { conceptual_id: "CMP-1", implementation_id: "IMP-1" },
          { conceptual_id: "CMP-2", implementation_id: "IMP-2" },
        ],
      },
    }),
  )
  await writeFile(join(directory, "view", "map-text.txt"), "Map view\n")

  return {
    directory,
    manifestPath: join(directory, "packet.json"),
    files: [],
    subjectName: "interview-fixture",
    subjectCommit: "subject",
    toolCommit: "tool",
    specHash: "hash",
  }
}

async function createLargePacket(): Promise<BlindPacket> {
  const packet = await createPacket()
  const directory = packet.directory
  const components = Array.from(
    { length: 30 },
    (_, index) => `CMP-${String(index).padStart(3, "0")}`,
  )
  const subsystems = Array.from({ length: 5 }, (_, index) => `SUB-${index}`)
  const dataStores = Array.from({ length: 13 }, (_, index) => `DATA-${index}`)
  const externalSystems = Array.from({ length: 18 }, (_, index) => `EXT-${index}`)
  const interfaces = Array.from({ length: 4 }, (_, index) => `IF-${index}`)
  const nodes = [
    ...subsystems.map((id, index) => ({
      id,
      label: `Subsystem ${index}`,
      kind: "subsystem",
      parent_id: "SYS",
      summary: "Subsystem summary.",
      confidence: "observed",
    })),
    ...components.map((id, index) => ({
      id,
      label: `Capability ${String(index).padStart(2, "0")}`,
      kind: "component",
      parent_id: subsystems[index % subsystems.length],
      summary: `Capability ${index} owns a bounded behavior and a documented responsibility.`,
      confidence: "observed",
    })),
    ...interfaces.map((id, index) => ({
      id,
      label: `Interface ${index}`,
      kind: "interface",
      parent_id: components[index % components.length],
      summary: null,
      confidence: "observed",
    })),
    ...dataStores.map((id, index) => ({
      id,
      label: `Data store ${index}`,
      kind: "data_store",
      parent_id: "SYS",
      summary: "Observed data boundary.",
      confidence: "inferred",
    })),
    ...externalSystems.map((id, index) => ({
      id,
      label: `External system ${index}`,
      kind: "external_system",
      parent_id: "SYS",
      summary: "Observed external dependency.",
      confidence: "observed",
    })),
    {
      id: "SYS",
      label: "System",
      kind: "system",
      parent_id: null,
      summary: "Large fixture.",
      confidence: "observed",
    },
  ]
  const edgeTypes = ["calls", "reads", "writes", "imports", "references"]
  const edges = Array.from({ length: 433 }, (_, index) => ({
    sourceId: components[index % components.length],
    targetId: components[(index * 7 + 1) % components.length],
    type: edgeTypes[index % edgeTypes.length],
    label: edgeTypes[index % edgeTypes.length],
    confidence: "observed",
  }))
  const findings = Array.from({ length: 7 }, (_, index) => ({
    id: `FIND-LARGE-${index + 1}`,
    rule_id: `ARC-00${index + 1}`,
    category: "logic_inefficiency",
    family: "deterministic",
    title: `Finding ${index + 1}`,
    severity: index === 0 ? "error" : "warning",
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
    affected_ids: components.slice(index, index + 21),
    evidence: Array.from({ length: 10 }, (_, evidenceIndex) => ({
      ref: `CMP-${(index + evidenceIndex) % components.length}`,
      anchor: { file: `src/file-${evidenceIndex}.ts`, line: evidenceIndex + 1 },
      note: `metric-${evidenceIndex}`,
    })),
    explanation: `Finding ${index + 1} explains a bounded diagnostic result.`,
    recommendation: `Recommendation ${index + 1}.`,
    unknowns: [],
    comparative: null,
  }))
  const groups = ["cli", "http", "library_api", "application_main", "event_handler"]
  const flows = Array.from({ length: 227 }, (_, index) => {
    const group = groups[index % groups.length]
    const steps = Array.from({ length: 10 }, (_, stepIndex) => ({
      nodeId: `IMP-${(index + stepIndex) % components.length}`,
      filePath: `src/step-${stepIndex}.ts`,
      line: stepIndex + 1,
      kind: stepIndex === 0 ? "entry" : "call",
    }))
    const firstNode = steps[0]?.nodeId ?? "IMP-0"
    const lastNode = steps.at(-1)?.nodeId ?? firstNode
    return {
      id: `FLOW-${group}-${index}`,
      entryPointId: `ENTRY-${group}-${index}`,
      steps,
      sources: [{ nodeId: firstNode, channel: "filesystem", source: "read", line: 1 }],
      sinks: [{ nodeId: lastNode, channel: "database", source: "write", line: 10 }],
      unknowns: [],
    }
  })
  const coverage = {
    mapped: components,
    partial: [],
    unmapped: [],
    unassigned: ["FILE-scripts/dev.ts", "FILE-scripts/validate-generated.ts"],
    stale: [],
    ambiguous: [],
    entryPointsWithoutSinks: Array.from({ length: 148 }, (_, index) => `ENTRY-missing-${index}`),
    behaviorWithoutImplementation: [],
    externalSystems,
  }
  await envelope(directory, "graph-depth-4.json", { nodes, edges })
  await envelope(directory, "findings.json", findings)
  await envelope(directory, "flows.json", flows)
  await envelope(directory, "architecture.json", {
    coverage,
    summary: { components: components.length, flows: flows.length },
    unknowns: [{ source: "import", reason: "Unresolved call target" }],
  })
  await writeFile(
    join(directory, "implementation.json"),
    JSON.stringify({
      data: {
        mappings: components.map((id, index) => ({
          conceptual_id: id,
          implementation_id: `IMP-${index}`,
        })),
      },
    }),
  )

  return packet
}

const questions = [
  { id: "purpose", prompt: "What is the system for?" },
  { id: "Q1", prompt: "How many capabilities exist?" },
]

function joined(presented: PresentedPacket | null): string {
  return (presented?.sections ?? [])
    .map((section) => `## ${section.title}\n\n${section.text}`)
    .join("\n\n")
}

type HiddenInformationInventory = {
  version: number
  packet_directory: string
  cases: Array<{
    id: string
    kind: string
    structured_output_file: string
    absent_from_packet_text?: string
    present_in_structured_output_text?: string
    present_in_packet_text?: string
    section_id: string
    expected_information_gap: {
      kind: string
      description: string
      surface_location: string
    } | null
    expected_outcome: string
  }>
}

describe("interview packet profile", () => {
  test("includes complete census, boundaries, findings, and pipeline summary", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("## System Purpose")
    expect(output).toContain("- id: SYS")
    expect(output).toContain("Purpose.")
    expect(output).toContain("## Element Census")
    expect(output).toContain("- system: 1")
    expect(output).toContain("- subsystem: 1")
    expect(output).toContain("- component: 2")
    expect(output).toContain("- interface: 1")
    expect(output).toContain("- data_store: 2")
    expect(output).toContain("- external_system: 1")
    expect(output).toContain("- edge.calls: 1")
    expect(output).toContain("- edge.exposes: 0")
    expect(output).toContain("- edge.implements: 0")
    expect(output).toContain("- edge.imports: 0")
    expect(output).toContain("- edge.inherits: 0")
    expect(output).toContain("- edge.references: 0")
    expect(output).toContain("- edge.uses_external: 1")
    expect(output).toContain("- components.Subsystem: 2")
    expect(output).toContain("### Element IDs")
    expect(output).toContain("- [system] System id=SYS")
    expect(output).toContain("- [subsystem] Subsystem id=SUB parent=System")
    expect(output).toContain("- [data_store] Database id=DATA-1")
    expect(output).toContain("- [external_system] Network id=EXT-1")
    expect(output).toContain("relation verbs are literal")
    expect(output).toContain("## Boundaries")
    expect(output).toContain("- boundary elements: 3 (data stores 2, external systems 1)")
    expect(output).toContain("Database")
    expect(output).toContain("Network")
    expect(output).toContain("reached by: Capability One (reads), Capability Two (reads, writes)")
    expect(output).toContain("reached by: Capability One (uses_external)")
    expect(output).toContain("Unused store")
    expect(output).toContain("reached by: none")
    expect(output).toContain("FIND-1")
    expect(output).toContain("FIND-2")
    expect(output).toContain("family=deterministic")
    expect(output).toContain("recommendation=Invert one dependency.")
    expect(output).toContain("#### CLI")
    expect(output).toContain("- flows: 2")
    expect(output).toContain("#### HTTP")
    expect(output).toContain("- steps: 5")
    expect(output).toContain("- steps per flow: 1=2, 2=0, 3=1, 4+=0")
    expect(output).toContain("- flows with reads: 1")
    expect(output).toContain("- flows with writes: 1")
    expect(output).toContain("- read channels: filesystem (1 flow)")
    expect(output).toContain("- write channels: database (1 flow)")
    expect(output).toContain("### Entry Point Census")
    expect(output).toContain("- FLOW-CLI-1 entry=ENTRY-cli-a")
    expect(output).toContain("1. [entry] src/a.ts:1")
    expect(output).toContain("coverage.unassigned: 2 ids (FILE-a, FILE-b)")
    const entryPoints = presented?.sections.find((section) => section.id === "entry-points")
    expect(entryPoints?.required).toBe(true)
    expect(entryPoints?.text).toContain("- flows: 3")
    expect(entryPoints?.text).toContain("ENTRY-cli-a flow=FLOW-CLI-1 trigger=CLI steps=3")
    expect(entryPoints?.text).toContain(
      "ENTRY-http-c flow=FLOW-HTTP-1 trigger=HTTP steps=1 no-downstream",
    )
    const directory = presented?.sections.find((section) => section.id === "directory")
    expect(directory?.text).toContain("id=CMP-1")
    expect(directory?.text).toContain("id=IF-1")
    expect(directory?.text).toContain("— Does one thing.")
    expect(directory?.text).toContain("— Does another thing.")
    expect(output).not.toContain("[packet truncated]")
  })

  test("prints zero counts for absent census kinds, edges, and subsystem components", async () => {
    const packet = await createPacket()
    await envelope(packet.directory, "graph-depth-4.json", {
      nodes: [
        {
          id: "SYS",
          label: "System",
          kind: "system",
          parent_id: null,
          summary: "Purpose.",
          confidence: "observed",
        },
        {
          id: "SUB",
          label: "Empty subsystem",
          kind: "subsystem",
          parent_id: "SYS",
          summary: null,
          confidence: "observed",
        },
      ],
      edges: [],
    })
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("- system: 1")
    expect(output).toContain("- subsystem: 1")
    expect(output).toContain("- component: 0")
    expect(output).toContain("- interface: 0")
    expect(output).toContain("- data_store: 0")
    expect(output).toContain("- external_system: 0")
    expect(output).toContain("- edge.calls: 0")
    expect(output).toContain("- edge.writes: 0")
    expect(output).toContain("- components.Empty subsystem: 0")
  })

  test("renders behavior contracts with anchors and redacted expressions", async () => {
    const packet = await createPacket()
    const anchor = {
      file: "src/a.ts",
      start_line: 2,
      start_column: 3,
      end_line: 2,
      end_column: 12,
    }
    const expression = {
      text: 'token === "[REDACTED]"',
      anchor,
      fingerprint: "hash",
      redacted: true,
    }
    await envelope(packet.directory, "behaviors.json", [
      {
        id: "BEH-1",
        symbol_id: "SYM-src/a.ts#run",
        owner: "CMP-1",
        entry_points: [],
        parameters: [
          { name: "input", type: "number", optional: false, rest: false, default_value: null },
        ],
        returns: [expression],
        throws: [expression],
        side_effects: [expression],
        data_access: [
          {
            kind: "read",
            channel: "filesystem",
            target: "src/a.ts",
            evidence: ["src/a.ts:1"],
          },
        ],
        external_calls: ["Node fs"],
        nodes: [
          { id: "BEH-1#0", kind: "entry", text: null, anchor },
          { id: "BEH-1#1", kind: "if", text: expression, anchor },
          { id: "BEH-1#2", kind: "loop", text: null, anchor },
        ],
        edges: [
          { source_id: "BEH-1#0", target_id: "BEH-1#1", label: null },
          { source_id: "BEH-1#1", target_id: "BEH-1#2", label: null },
        ],
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [],
      },
    ])
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("Behavior Capability One: SYM-src/a.ts#run")
    expect(output).toContain('token === "[REDACTED]" [redacted]')
    expect(output).toContain("src/a.ts:2:3")
    expect(output).toContain("- if:")
    expect(output).toContain("## Behavior Contracts")
    expect(output).toContain("- contracts: 1")
    const summary = presented?.sections.find((section) => section.id === "behavior-summary")
    expect(summary?.text).toContain("- contracts: 1")
    expect(summary?.text).toContain("- families: 1")
    expect(summary?.text).toContain("- branches: 1")
    expect(summary?.text).toContain("- loops: 1")
    expect(summary?.text).toContain("- parameters: 1")
    expect(summary?.text).toContain("- returns: 1")
    expect(summary?.text).toContain("- throws: 1")
    expect(summary?.text).toContain("- side effects: 1")
    expect(summary?.text).toContain("- data accesses: 1")
    expect(summary?.text).toContain("- external boundaries: 1")
    expect(summary?.text).toContain("- nodes 3, edges 2: Capability One — SYM-src/a.ts#run (BEH-1)")
    expect(output).toContain("- nodes: 3")
    expect(output).toContain("- edges: 2")
    const census = presented?.sections.find((section) => section.id === "behavior-census")
    expect(census?.required).toBe(true)
    expect(census?.text).toContain("- callables: 1")
    expect(census?.text).toContain("- members: SYM-src/a.ts#run")
    expect(census?.text).toContain("- anchor: src/a.ts:2:3")
    expect(census?.text).toContain("- data accesses: 1")
    expect(census?.text).toContain("- external boundaries: 1")
    expect(census?.text).toContain("data accesses: 1 (read:filesystem=1)")
    expect(census?.text).toContain("external boundaries: 1 (Node fs)")
    expect(census?.text).toContain("- branches: 1")
    expect(census?.text).toContain("- loops: 1")
    expect(census?.text).toContain("- parameters: 1")
    expect(census?.text).toContain("- returns: 1")
    expect(census?.text).toContain("- throws: 1")
    expect(census?.text).toContain("- side effects: 1")
    expect(census?.text).toContain("if token")
    const details = (presented?.sections ?? []).filter(
      (section) =>
        section.id.startsWith("behavior-") &&
        section.id !== "behavior-summary" &&
        section.id !== "behavior-census",
    )
    expect(details.length).toBeGreaterThan(0)
    expect(details.every((section) => section.required)).toBe(false)
  })

  test("ranks behavior contracts by node count in a summary", async () => {
    const packet = await createPacket()
    const anchor = {
      file: "src/a.ts",
      start_line: 1,
      start_column: 1,
      end_line: 1,
      end_column: 2,
    }
    const contract = (id: string, symbol: string, owner: string, nodes: number) => ({
      id,
      symbol_id: symbol,
      owner,
      entry_points: [],
      parameters: [],
      returns: [],
      throws: [],
      side_effects: [],
      data_access: [],
      external_calls: [],
      nodes: Array.from({ length: nodes }, (_, index) => ({
        id: `${id}#${index}`,
        kind: index === 0 ? "entry" : "call",
        text: null,
        anchor,
      })),
      edges: Array.from({ length: Math.max(0, nodes - 1) }, (_, index) => ({
        source_id: `${id}#${index}`,
        target_id: `${id}#${index + 1}`,
        label: null,
      })),
      tests: [],
      unknowns: [],
      confidence: "observed",
      evidence: [],
    })
    await envelope(packet.directory, "behaviors.json", [
      contract("BEH-A", "SYM-src/a.ts#alpha", "CMP-1", 3),
      contract("BEH-B", "SYM-src/b.ts#beta", "CMP-2", 3),
      contract("BEH-C", "SYM-src/z.ts#large", "CMP-2", 5),
    ])
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const summary = presented?.sections.find((section) => section.id === "behavior-summary")
    expect(summary?.title).toBe("Behavior Contracts")
    expect(summary?.text).toContain("- contracts: 3")
    const text = summary?.text ?? ""
    expect(text).toContain("- nodes 5, edges 4: Capability Two — SYM-src/z.ts#large (BEH-C)")
    expect(text.indexOf("SYM-src/z.ts#large")).toBeLessThan(text.indexOf("SYM-src/a.ts#alpha"))
    expect(text.indexOf("SYM-src/a.ts#alpha")).toBeLessThan(text.indexOf("SYM-src/b.ts#beta"))
  })

  test("aggregates global behavior totals across contracts", async () => {
    const packet = await createPacket()
    const anchor = {
      file: "src/a.ts",
      start_line: 1,
      start_column: 1,
      end_line: 1,
      end_column: 2,
    }
    const expression = (text: string) => ({ text, anchor, fingerprint: text, redacted: false })
    const parameter = (name: string) => ({
      name,
      type: "string",
      optional: false,
      rest: false,
      default_value: null,
    })
    const access = (target: string) => ({
      kind: "read" as const,
      channel: "filesystem",
      target,
      evidence: [target],
    })
    const contract = (
      id: string,
      symbol: string,
      owner: string,
      counts: {
        branches: number
        loops: number
        parameters: number
        returns: number
        throws: number
        sideEffects: number
        dataAccesses: number
        externalBoundaries: number
      },
    ) => {
      const nodes = [
        { id: `${id}#0`, kind: "entry", text: null, anchor },
        ...Array.from({ length: counts.branches }, (_, index) => ({
          id: `${id}#branch-${index}`,
          kind: "if",
          text: expression("condition"),
          anchor,
        })),
        ...Array.from({ length: counts.loops }, (_, index) => ({
          id: `${id}#loop-${index}`,
          kind: "loop",
          text: null,
          anchor,
        })),
      ]
      return {
        id,
        symbol_id: symbol,
        owner,
        entry_points: [],
        parameters: Array.from({ length: counts.parameters }, (_, index) =>
          parameter(`input${index}`),
        ),
        returns: Array.from({ length: counts.returns }, (_, index) =>
          expression(`return ${index}`),
        ),
        throws: Array.from({ length: counts.throws }, (_, index) => expression(`throw ${index}`)),
        side_effects: Array.from({ length: counts.sideEffects }, (_, index) =>
          expression(`effect ${index}`),
        ),
        data_access: Array.from({ length: counts.dataAccesses }, (_, index) =>
          access(`target-${index}`),
        ),
        external_calls: Array.from(
          { length: counts.externalBoundaries },
          (_, index) => `Boundary ${index}`,
        ),
        nodes,
        edges: nodes.slice(1).map((node, index) => ({
          source_id: nodes[index].id,
          target_id: node.id,
          label: null,
        })),
        tests: [],
        unknowns: [],
        confidence: "observed",
        evidence: [],
      }
    }
    await envelope(packet.directory, "behaviors.json", [
      contract("BEH-A", "SYM-src/a.ts#alpha", "CMP-1", {
        branches: 1,
        loops: 0,
        parameters: 1,
        returns: 1,
        throws: 0,
        sideEffects: 0,
        dataAccesses: 1,
        externalBoundaries: 1,
      }),
      contract("BEH-B", "SYM-src/b.ts#beta", "CMP-2", {
        branches: 0,
        loops: 1,
        parameters: 2,
        returns: 0,
        throws: 1,
        sideEffects: 1,
        dataAccesses: 2,
        externalBoundaries: 2,
      }),
    ])
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const summary = presented?.sections.find((section) => section.id === "behavior-summary")
    expect(summary?.text).toContain("- contracts: 2")
    expect(summary?.text).toContain("- families: 2")
    expect(summary?.text).toContain("- branches: 1")
    expect(summary?.text).toContain("- loops: 1")
    expect(summary?.text).toContain("- parameters: 3")
    expect(summary?.text).toContain("- returns: 1")
    expect(summary?.text).toContain("- throws: 1")
    expect(summary?.text).toContain("- side effects: 1")
    expect(summary?.text).toContain("- data accesses: 3")
    expect(summary?.text).toContain("- external boundaries: 3")
  })

  test("renders runtime evidence summary", async () => {
    const packet = await createPacket()
    await writeFile(
      join(packet.directory, "runtime.json"),
      JSON.stringify({
        version: 1,
        snapshot_id: "SNAP-1",
        source_hash: "source-hash",
        inventory_hash: "inventory-hash",
        scenario: {
          id: "tests",
          coverage_hash: "coverage-hash",
          hit_files: 1,
          hit_lines: 2,
        },
        files: [],
        callables: [],
        behavior_nodes: [],
        metrics: {
          callables_total: 10,
          callables_observed: 6,
          callables_unobserved: 4,
          behavior_nodes_total: 20,
          behavior_nodes_observed: 5,
          behavior_nodes_unobserved: 15,
        },
      }),
    )
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const summary = presented?.sections.find((section) => section.id === "runtime-summary")
    expect(summary?.title).toBe("Runtime Evidence")
    expect(summary?.required).toBe(true)
    expect(summary?.text).toContain("- scenario: tests")
    expect(summary?.text).toContain("- callables observed: 6")
    expect(summary?.text).toContain("- callables unobserved: 4")
    expect(summary?.text).toContain("- behavior nodes observed: 5")
    expect(summary?.text).toContain("- behavior nodes unobserved: 15")
  })

  test("groups unknowns by source category and shared reason", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("- total: 3")
    expect(output).toContain("- ai:diagnosis (1): Alpha — Unable to connect.")
    expect(output).toContain("- ai:hypothesis (1): Beta — Unable to connect.")
    expect(output).toContain("- import: Unresolved call target")
  })

  test("keeps every interview section inside the delivery budget", async () => {
    const packet = await createLargePacket()
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const built = PacketViewStore.build(presented ?? { version: 1, sections: [] })
    expect(built.manifest.sections.some((section) => section.id === "findings")).toBe(true)
    expect(built.manifest.sections.some((section) => section.required)).toBe(true)
    for (const section of built.manifest.sections) {
      expect(section.bytes).toBeLessThanOrEqual(24 * 1024)
    }
  })

  test("keeps priority sections and all findings inside the interview budget", async () => {
    const packet = await createLargePacket()
    const [presented, presentError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("## System Purpose")
    expect(output).toContain("Large fixture.")
    const order = [
      "## System Purpose",
      "## Element Census",
      "## Coverage",
      "## Flows",
      "## Findings",
      "## Unknowns",
      "## Key Component Relations",
      "## Boundaries",
      "## Component Directory",
    ]
    for (const [index, section] of order.entries()) {
      const position = output.indexOf(section)
      expect(position).toBeGreaterThan(-1)
      if (index > 0) expect(position).toBeGreaterThan(output.indexOf(order[index - 1] ?? ""))
    }
    for (let index = 1; index <= 7; index += 1) {
      expect(output).toContain(`FIND-LARGE-${index}`)
    }
    expect(output).toContain("- flows: 227")
    expect(output).toContain("- steps: 2270")
    expect(output).toContain("- steps per flow: 1=0, 2=0, 3=0, 4+=227")
    expect(output).toContain("affected=CMP-000, CMP-001, CMP-002, CMP-003, CMP-004 (+16 more)")
    expect(output).toContain("#### CLI")
    expect(output).toContain("### Entry Point Census")
    expect(output).toContain("- FLOW-cli-0 entry=ENTRY-cli-0")
    expect(output).toContain("import: Unresolved call target")
    expect(output).toContain("coverage.mapped: 30 ids")
    expect(output).toContain("components.Subsystem")
    expect(output).not.toContain("[packet truncated]\n\n## Findings")
  })

  test("keeps frozen hidden-information facts buried while displayed controls stay discoverable", async () => {
    const fixtureRoot = join(import.meta.dir, "fixtures", "interview", "hidden-information")
    const inventoryText = await readFile(
      join(fixtureRoot, "expected-hidden-information.json"),
      "utf8",
    )
    const inventory = JSON.parse(inventoryText) as HiddenInformationInventory
    expect(inventory.version).toBe(1)
    const packetDirectory = join(fixtureRoot, inventory.packet_directory)
    const packet: BlindPacket = {
      directory: packetDirectory,
      manifestPath: join(packetDirectory, "packet.json"),
      files: [],
      subjectName: "hidden-information-fixture",
      subjectCommit: "subject",
      toolCommit: "tool",
      specHash: "hidden-information-hash",
    }
    const [firstPresented, firstError] = await PacketPresenter.presentEvaluation(packet, questions)
    expect(firstError).toBeNull()
    if (firstPresented === null)
      throw new Error("hidden-information packet presentation unavailable")
    const [secondPresented, secondError] = await PacketPresenter.presentEvaluation(
      packet,
      questions,
    )
    expect(secondError).toBeNull()
    expect(JSON.stringify(secondPresented)).toBe(JSON.stringify(firstPresented))
    const presentedText = joined(firstPresented)
    const hiddenCases = inventory.cases.filter((testCase) => testCase.kind === "hidden")
    const displayedCases = inventory.cases.filter((testCase) => testCase.kind === "displayed")
    expect(hiddenCases.length).toBeGreaterThan(0)
    expect(displayedCases.length).toBeGreaterThan(0)
    for (const hiddenCase of hiddenCases) {
      if (hiddenCase.absent_from_packet_text === undefined) {
        throw new Error(`hidden case ${hiddenCase.id} has no absent packet text`)
      }
      if (hiddenCase.present_in_structured_output_text === undefined) {
        throw new Error(`hidden case ${hiddenCase.id} has no structured output text`)
      }
      const structuredText = await readFile(
        join(packetDirectory, hiddenCase.structured_output_file),
        "utf8",
      )
      expect(structuredText).toContain(hiddenCase.present_in_structured_output_text)
      expect(presentedText).not.toContain(hiddenCase.absent_from_packet_text)
      const section = firstPresented.sections.find(
        (candidate) => candidate.id === hiddenCase.section_id,
      )
      if (section === undefined)
        throw new Error(`hidden case section unavailable ${hiddenCase.section_id}`)
      expect(section.text).not.toContain(hiddenCase.absent_from_packet_text)
      expect(hiddenCase.expected_information_gap?.kind).toBe("hidden")
      expect(hiddenCase.expected_information_gap?.surface_location).toBe(
        `packet:${hiddenCase.section_id}`,
      )
      expect(hiddenCase.expected_outcome).toBe("not_completed")
    }
    for (const displayedCase of displayedCases) {
      if (displayedCase.present_in_packet_text === undefined) {
        throw new Error(`displayed case ${displayedCase.id} has no packet text`)
      }
      const section = firstPresented.sections.find(
        (candidate) => candidate.id === displayedCase.section_id,
      )
      if (section === undefined) {
        throw new Error(`displayed case section unavailable ${displayedCase.section_id}`)
      }
      expect(section.text).toContain(displayedCase.present_in_packet_text)
      expect(displayedCase.expected_outcome).toBe("completed")
      expect(displayedCase.expected_information_gap).toBeNull()
    }
  })

  test("keeps the refinement profile complete and paged", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.present(packet, questions)
    expect(presentError).toBeNull()
    const output = (presented?.sections ?? [])
      .map((section) => `## ${section.title}\n\n${section.text}`)
      .join("\n\n")
    expect(output).not.toContain("## Element Census")
    expect(output).toContain("## Flows")
    expect(output).not.toContain("[packet truncated]")
  })
})
