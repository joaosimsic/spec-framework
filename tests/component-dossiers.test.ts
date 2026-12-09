import { describe, expect, test } from "bun:test"
import { ComponentDossiers } from "../src/refinement/component-dossiers"
import type { Flow, GraphData, ImplementationData } from "../src/refinement/packet-data"

const publicSurface = Array.from({ length: 30 }, (_, index) => `Surface${index}`)
const libraryEntries = Array.from(
  { length: 12 },
  (_, index) => `ENTRY-library_api-package:item-${index}`,
)

const graph: GraphData = {
  nodes: [
    {
      id: "CMP-1",
      label: "Capability",
      kind: "component",
      parent_id: "SUB",
      summary:
        "This is a deliberately long component summary that exceeds the old one hundred eighty character directory limit and still needs to remain visible in full.",
      confidence: "observed",
      public_surface: publicSurface,
      data_access: [{ kind: "read", channel: "filesystem", target: "config", evidence: ["SYM-1"] }],
      tests: ["tests/capability.test.ts"],
      entry_points: ["ENTRY-cli-a", "ENTRY-http-b", ...libraryEntries],
      unknowns: [],
    },
    {
      id: "CMP-2",
      label: "Other",
      kind: "component",
      parent_id: "SUB",
      summary: "Other behavior.",
      confidence: "inferred",
    },
    {
      id: "IFACE-1",
      label: "Endpoint",
      kind: "interface",
      parent_id: "CMP-1",
      summary: "Endpoint surface.",
      confidence: "observed",
      public_surface: ["GET /api/items"],
      entry_points: ["ENTRY-http-b"],
    },
    {
      id: "SUB",
      label: "Subsystem",
      kind: "subsystem",
      parent_id: null,
      summary: "Subsystem.",
      confidence: "observed",
    },
  ],
  edges: [
    {
      sourceId: "CMP-1",
      targetId: "CMP-2",
      type: "calls",
      label: "calls",
      confidence: "observed",
      evidence: [{ kind: "source", reference: "call", file: "src/capability.ts", line: 11 }],
    },
    {
      sourceId: "CMP-2",
      targetId: "CMP-1",
      type: "imports",
      label: "imports",
      confidence: "observed",
      evidence: [{ kind: "source", reference: "import", file: "src/other.ts", line: 3 }],
    },
  ],
}

const implementation: ImplementationData = {
  mappings: [
    { conceptual_id: "CMP-1", implementation_id: "SYM-1" },
    { conceptual_id: "CMP-2", implementation_id: "SYM-2" },
  ],
  files: [
    { id: "FILE-src/capability.ts", path: "src/capability.ts" },
    { id: "FILE-src/other.ts", path: "src/other.ts" },
  ],
  symbols: [
    { id: "SYM-1", label: "Surface0", file_path: "src/capability.ts", start_line: 7 },
    { id: "SYM-2", label: "Other", file_path: "src/other.ts", start_line: 2 },
  ],
}

const flows: Flow[] = [
  {
    id: "FLOW-CLI",
    entryPointId: "ENTRY-cli-a",
    steps: [{ nodeId: "SYM-1", filePath: "src/capability.ts", line: 1, kind: "entry" }],
    sources: [],
    sinks: [],
    unknowns: [],
  },
  {
    id: "FLOW-HTTP",
    entryPointId: "ENTRY-http-b",
    steps: [{ nodeId: "SYM-1", filePath: "src/capability.ts", line: 2, kind: "entry" }],
    sources: [],
    sinks: [],
    unknowns: [],
  },
]

describe("component dossiers", () => {
  test("keeps full summary, public surface, anchors, relations, and entry policy", () => {
    const sections = ComponentDossiers.sections(graph, implementation, flows)
    expect(sections.map((section) => section.id)).toEqual([
      "directory-CMP-1",
      "directory-CMP-2",
      "directory-IFACE-1",
    ])
    const capability = sections.find((section) => section.id === "directory-CMP-1")
    const text = capability?.text ?? ""
    expect(text).toContain("deliberately long component summary")
    expect(text).toContain("## Public Surface")
    expect(text).toContain("- count: 30")
    for (const name of publicSurface) expect(text).toContain(name)
    expect(text).toContain("Surface0 — src/capability.ts:7")
    expect(text).toContain("- tests/capability.test.ts")
    expect(text).toContain("read filesystem config — src/capability.ts:7")
    expect(text).toContain("-> Other: calls (observed) — src/capability.ts:11")
    expect(text).toContain("<- Other: imports (observed) — src/other.ts:3")
    expect(text).toContain("ENTRY-cli-a — src/capability.ts:1")
    expect(text).toContain("ENTRY-http-b — src/capability.ts:2")
    expect(text).toContain(`- library API: ${libraryEntries.length}`)
    expect(text).toContain("ENTRY-library_api-package:item-1")
    expect(text).not.toContain("ENTRY-library_api-package:item-9")
    expect(text).toContain("library API remainder: 2")
    expect(text).not.toContain("[packet truncated]")
  })

  test("splits oversized dossiers without losing or truncating content", () => {
    const values = Array.from({ length: 900 }, (_, index) => `LargeSurface${index}`)
    const largeGraph: GraphData = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === "CMP-1" ? { ...node, public_surface: values } : node,
      ),
    }
    const sections = ComponentDossiers.sections(largeGraph, implementation, flows)
    const parts = sections.filter((section) => section.id.startsWith("directory-CMP-1"))
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(part.text.length).toBeLessThan(24 * 1024)
    const combined = parts.map((part) => part.text).join("\n")
    expect(combined).toContain("LargeSurface0")
    expect(combined).toContain("LargeSurface899")
    expect(combined).not.toContain("[packet truncated]")
  })

  test("keeps a compact index with responsibility excerpts, dossier pointers, and counts", () => {
    const lines = ComponentDossiers.indexLines(graph, implementation)
    const index = lines.join("\n")
    expect(index).toContain("dossier=directory-CMP-1")
    expect(index).toContain("files=1, symbols=1, tests=1, relations=2")
    expect(index).toContain("dossier=directory-IFACE-1")
    expect(index).toContain("— This is a deliberately long component summary")
    expect(index).toContain("— Other behavior.")
    expect(index).toContain("— Endpoint surface.")
    expect(index).not.toContain("still needs to remain visible in full.")
  })
})
