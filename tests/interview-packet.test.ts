import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { InterviewPacketView } from "../src/interview"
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
      ruleId: "ARC-001",
      family: "deterministic",
      title: "Circular dependency",
      severity: "warning",
      status: "open",
      affectedElements: ["CMP-1", "CMP-2"],
      evidence: [{ kind: "edge", reference: "call", file: "src/a.ts", line: 1 }],
      explanation: "Two capabilities depend on each other.",
      recommendation: "Invert one dependency.",
    },
    {
      id: "FIND-2",
      ruleId: "ARC-002",
      family: "deterministic",
      title: "High fan-in",
      severity: "warning",
      status: "open",
      affectedElements: ["CMP-1"],
      evidence: [{ kind: "metric", reference: "16", file: "src/a.ts", line: 1 }],
      explanation: "Capability has many callers.",
      recommendation: "Split the capability.",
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
    ruleId: `ARC-00${index + 1}`,
    family: "deterministic",
    title: `Finding ${index + 1}`,
    severity: index === 0 ? "error" : "warning",
    status: "open",
    affectedElements: components.slice(index, index + 21),
    evidence: Array.from({ length: 10 }, (_, evidenceIndex) => ({
      kind: "metric",
      reference: `metric-${evidenceIndex}`,
      file: `src/file-${evidenceIndex}.ts`,
      line: evidenceIndex + 1,
    })),
    explanation: `Finding ${index + 1} explains a bounded diagnostic result.`,
    recommendation: `Recommendation ${index + 1}.`,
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

describe("interview packet profile", () => {
  test("includes complete census, boundaries, findings, and pipeline summary", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.presentInterview(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("## System Purpose")
    expect(output).toContain("Purpose.")
    expect(output).toContain("## Element Census")
    expect(output).toContain("- component: 2")
    expect(output).toContain("- data_store: 2")
    expect(output).toContain("- external_system: 1")
    expect(output).toContain("## Boundaries")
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
    expect(output).toContain("- CLI: 2")
    expect(output).toContain("- HTTP: 1")
    expect(output).toContain("### Representative Flows")
    expect(output).toContain("#### CLI: FLOW-CLI-1")
    expect(output).toContain("1. [entry] src/a.ts:1")
    expect(output).toContain("coverage.unassigned: 2 ids (FILE-a, FILE-b)")
    expect(output).not.toContain("[packet truncated]")
  })

  test("groups unknowns by source category and shared reason", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.presentInterview(packet, questions)
    expect(presentError).toBeNull()
    const output = joined(presented)
    expect(output).toContain("- total: 3")
    expect(output).toContain("- ai:diagnosis (1): Alpha — Unable to connect.")
    expect(output).toContain("- ai:hypothesis (1): Beta — Unable to connect.")
    expect(output).toContain("- import: Unresolved call target")
  })

  test("keeps every interview section inside the delivery budget", async () => {
    const packet = await createLargePacket()
    const [presented, presentError] = await PacketPresenter.presentInterview(packet, questions)
    expect(presentError).toBeNull()
    const built = InterviewPacketView.build(presented ?? { version: 1, sections: [] })
    expect(built.manifest.sections.some((section) => section.id === "findings")).toBe(true)
    expect(built.manifest.sections.some((section) => section.required)).toBe(true)
    for (const section of built.manifest.sections) {
      expect(section.bytes).toBeLessThanOrEqual(24 * 1024)
    }
  })

  test("keeps priority sections and all findings inside the interview budget", async () => {
    const packet = await createLargePacket()
    const [presented, presentError] = await PacketPresenter.presentInterview(packet, questions)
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
    expect(output).toContain("- total: 227")
    expect(output).toContain("- CLI: ")
    expect(output).toContain("### Representative Flows")
    expect(output).toContain("import: Unresolved call target")
    expect(output).toContain("coverage.mapped: 30 ids")
    expect(output).toContain("components.Subsystem")
    expect(output).not.toContain("[packet truncated]\n\n## Findings")
  })

  test("keeps the refinement profile bounded and unchanged", async () => {
    const packet = await createPacket()
    const [presented, presentError] = await PacketPresenter.present(packet, questions)
    expect(presentError).toBeNull()
    const output = presented?.output ?? ""
    expect(output).not.toContain("## Element Census")
    expect(output).not.toContain("### Representative Flows")
    expect(output.length).toBeLessThanOrEqual(40100)
  })
})
