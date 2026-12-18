import { BehaviorOutline } from "../comprehension"
import type { GeneratedBehaviorContract } from "../spec/types"
import type {
  Flow,
  GraphData,
  GraphDataAccess,
  GraphEdge,
  GraphNode,
  ImplementationData,
  ImplementationSymbol,
} from "./packet-data"

export interface DossierTypeDefinition {
  id: string
  kind: string
  title: string
  owner: string | null
  surface: string[]
}

export interface DossierSupplement {
  behaviors?: GeneratedBehaviorContract[]
  types?: DossierTypeDefinition[]
}

export interface DossierSection {
  id: string
  title: string
  text: string
  required: boolean
}

interface DossierContext {
  byId: Map<string, GraphNode>
  edges: GraphEdge[]
  files: Map<string, string[]>
  symbols: Map<string, ImplementationSymbol[]>
  symbolsById: Map<string, ImplementationSymbol>
  symbolsByLabel: Map<string, ImplementationSymbol>
  entryAnchors: Map<string, string>
  entrySurfaces: Map<string, string>
  behaviorsByOwner: Map<string, GeneratedBehaviorContract[]>
  typesByOwner: Map<string, DossierTypeDefinition[]>
  supplementProvided: boolean
}

export class ComponentDossiers {
  private static readonly partCharacters = 23_000
  private static readonly blockCharacters = 20_000
  private static readonly indexSummaryCharacters = 120

  static sections(
    graph: GraphData,
    implementation: ImplementationData | null,
    flows: Flow[],
    supplement: DossierSupplement = {},
  ): DossierSection[] {
    const context = this.context(graph, implementation, flows, supplement)
    return graph.nodes
      .filter((node) => node.kind === "component" || node.kind === "interface")
      .sort((left, right) => {
        const kind = left.kind.localeCompare(right.kind)
        return kind === 0 ? left.label.localeCompare(right.label) : kind
      })
      .flatMap((node) => {
        const parts = this.packBlocks(this.dossierBlocks(node, context), this.partCharacters)
        return parts.map((part, index) => {
          const first = index === 0
          return {
            id: first ? `directory-${node.id}` : `directory-${node.id}-${index + 1}`,
            title: first
              ? `Component Dossier: ${node.label}`
              : `Component Dossier: ${node.label} (part ${index + 1}/${parts.length})`,
            text: [...(first ? [] : [`# ${node.label} (continued)`, ""]), ...part].join("\n"),
            required: true,
          }
        })
      })
  }

  static indexLines(graph: GraphData, implementation: ImplementationData | null): string[] {
    const context = this.context(graph, implementation, [])
    const order = new Map([
      ["system", 0],
      ["subsystem", 1],
      ["component", 2],
      ["interface", 3],
    ])
    const lines = graph.nodes
      .filter((node) => order.has(node.kind))
      .sort((left, right) => {
        const kind = (order.get(left.kind) ?? 0) - (order.get(right.kind) ?? 0)
        return kind === 0 ? left.label.localeCompare(right.label) : kind
      })
      .map((node) => {
        const parent =
          node.parent_id === null
            ? ""
            : ` parent=${context.byId.get(node.parent_id)?.label ?? node.parent_id}`
        const counts = this.counts(node, context)
        const dossier =
          node.kind === "component" || node.kind === "interface"
            ? ` dossier=directory-${node.id}`
            : ""
        const summary = this.indexSummary(node.summary)
        return `- [${node.kind}] ${node.label} id=${node.id} (${node.confidence})${parent} — ${counts}${dossier}${summary}`
      })

    return lines.length === 0 ? ["- none"] : lines
  }

  private static indexSummary(summary: string | null): string {
    if (summary === null) return ""
    const text = summary.trim().replace(/\s+/g, " ")
    if (text === "") return ""
    if (text.length <= this.indexSummaryCharacters) return ` — ${text}`
    const clipped = text.slice(0, this.indexSummaryCharacters - 1)
    const boundary = clipped.lastIndexOf(" ")
    return ` — ${boundary > 0 ? clipped.slice(0, boundary) : clipped}…`
  }

  private static context(
    graph: GraphData,
    implementation: ImplementationData | null,
    flows: Flow[],
    supplement: DossierSupplement = {},
  ): DossierContext {
    const byId = new Map(graph.nodes.map((node) => [node.id, node] as const))
    const fileById = new Map((implementation?.files ?? []).map((file) => [file.id, file] as const))
    const symbolById = new Map(
      (implementation?.symbols ?? []).map((symbol) => [symbol.id, symbol] as const),
    )
    const files = new Map<string, Set<string>>()
    const symbols = new Map<string, ImplementationSymbol[]>()
    const symbolsByLabel = new Map<string, ImplementationSymbol>()
    for (const symbol of implementation?.symbols ?? []) {
      if (!symbolsByLabel.has(symbol.label)) symbolsByLabel.set(symbol.label, symbol)
    }
    for (const mapping of implementation?.mappings ?? []) {
      const file = fileById.get(mapping.implementation_id)
      if (file !== undefined) {
        const values = files.get(mapping.conceptual_id) ?? new Set<string>()
        values.add(file.path)
        files.set(mapping.conceptual_id, values)
      }
      const symbol = symbolById.get(mapping.implementation_id)
      if (symbol !== undefined) {
        const values = symbols.get(mapping.conceptual_id) ?? []
        if (!values.some((candidate) => candidate.id === symbol.id)) values.push(symbol)
        symbols.set(mapping.conceptual_id, values)
        const paths = files.get(mapping.conceptual_id) ?? new Set<string>()
        paths.add(symbol.file_path)
        files.set(mapping.conceptual_id, paths)
      }
    }
    const entryAnchors = new Map<string, string>()
    for (const flow of flows) {
      const step = flow.steps[0]
      if (step !== undefined) entryAnchors.set(flow.entryPointId, `${step.filePath}:${step.line}`)
    }
    const entrySurfaces = new Map<string, string>()
    for (const node of graph.nodes) {
      for (const entry of node.entry_points ?? []) {
        const anchor = entryAnchors.get(entry)
        if (anchor === undefined) continue
        const route = /#([A-Z]+):(.+)$/.exec(entry)
        if (route !== null) entrySurfaces.set(`${route[1]} ${route[2]}`, anchor)
        const library = /\.:(.+)$/.exec(entry)
        if (library !== null) entrySurfaces.set(library[1], anchor)
      }
    }

    const behaviorsByOwner = new Map<string, GeneratedBehaviorContract[]>()
    for (const behavior of supplement.behaviors ?? []) {
      if (behavior.owner === null) continue
      const owned = behaviorsByOwner.get(behavior.owner) ?? []
      owned.push(behavior)
      behaviorsByOwner.set(behavior.owner, owned)
    }
    for (const owned of behaviorsByOwner.values()) {
      owned.sort((left, right) => left.symbol_id.localeCompare(right.symbol_id))
    }
    const typesByOwner = new Map<string, DossierTypeDefinition[]>()
    const nodesByFile = new Map<string, string[]>()
    for (const [nodeId, paths] of files.entries()) {
      for (const path of paths) {
        const owners = nodesByFile.get(path) ?? []
        owners.push(nodeId)
        nodesByFile.set(path, owners)
      }
    }
    for (const definition of supplement.types ?? []) {
      if (definition.owner === null) continue
      const ownerIds = byId.has(definition.owner)
        ? [definition.owner]
        : (nodesByFile.get(definition.owner) ?? [])
      for (const ownerId of ownerIds) {
        const owned = typesByOwner.get(ownerId) ?? []
        if (!owned.some((candidate) => candidate.id === definition.id)) owned.push(definition)
        typesByOwner.set(ownerId, owned)
      }
    }
    for (const owned of typesByOwner.values()) {
      owned.sort((left, right) => left.title.localeCompare(right.title))
    }

    return {
      byId,
      edges: graph.edges,
      files: new Map([...files.entries()].map(([id, values]) => [id, [...values].sort()])),
      symbols,
      symbolsById: symbolById,
      symbolsByLabel,
      entryAnchors,
      entrySurfaces,
      behaviorsByOwner,
      typesByOwner,
      supplementProvided: supplement.behaviors !== undefined || supplement.types !== undefined,
    }
  }

  private static dossierBlocks(node: GraphNode, context: DossierContext): string[][] {
    return [
      [
        `# ${node.label}`,
        "",
        `- kind: ${node.kind}`,
        `- confidence: ${node.confidence}`,
        `- parent: ${node.parent_id === null ? "none" : (context.byId.get(node.parent_id)?.label ?? node.parent_id)}`,
        "",
        "## Summary",
        "",
        node.summary === null || node.summary.trim() === "" ? "No summary." : node.summary.trim(),
        "",
        ...this.countsLines(node, context),
      ],
      this.publicSurfaceLines(node, context),
      this.fileLines(node, context),
      this.testLines(node),
      this.dataAccessLines(node, context),
      ...(context.supplementProvided ? [this.behaviorOutlineLines(node, context)] : []),
      ...(context.supplementProvided ? [this.typeDefinitionLines(node, context)] : []),
      this.relationLines(node, context),
      this.entryPointLines(node, context),
      this.unknownLines(node),
    ]
  }

  private static packBlocks(blocks: string[][], maximum: number): string[][] {
    const parts: string[][] = []
    let current: string[] = []
    let length = 0
    for (const block of blocks) {
      for (const chunk of this.chunkBlock(block, this.blockCharacters)) {
        const chunkLength = chunk.join("\n").length + 2
        if (current.length > 0 && length + chunkLength > maximum) {
          parts.push(current)
          current = []
          length = 0
        }
        current.push(...chunk, "")
        length += chunkLength
      }
    }
    if (current.length > 0) parts.push(current)
    return parts.length === 0 ? [["- none"]] : parts
  }

  private static chunkBlock(block: string[], maximum: number): string[][] {
    if (block.join("\n").length <= maximum) return [block]
    const heading = block[0]?.startsWith("## ") === true ? block[0] : null
    const lines = heading === null ? block : block.slice(1)
    const chunks: string[][] = []
    let current: string[] = []
    let length = 0
    for (const line of lines) {
      const lineLength = line.length + 1
      if (current.length > 0 && length + lineLength > maximum - (heading?.length ?? 0) - 1) {
        chunks.push(heading === null ? current : [heading, "", ...current])
        current = []
        length = 0
      }
      current.push(line)
      length += lineLength
    }
    if (current.length > 0) chunks.push(heading === null ? current : [heading, "", ...current])
    return chunks
  }

  private static countsLines(node: GraphNode, context: DossierContext): string[] {
    return ["## Counts", "", `- ${this.counts(node, context)}`]
  }

  private static publicSurfaceLines(node: GraphNode, context: DossierContext): string[] {
    const values = [...(node.public_surface ?? [])].sort()
    if (values.length === 0) return ["## Public Surface", "", "- none"]
    return [
      "## Public Surface",
      "",
      `- count: ${values.length}`,
      ...values.map((value) => `- ${value} — ${this.publicSurfaceAnchor(node, value, context)}`),
    ]
  }

  private static fileLines(node: GraphNode, context: DossierContext): string[] {
    const values = context.files.get(node.id) ?? []
    if (values.length === 0) return ["## Files", "", "- none"]
    return ["## Files", "", `- count: ${values.length}`, ...values.map((value) => `- ${value}`)]
  }

  private static testLines(node: GraphNode): string[] {
    const values = [...(node.tests ?? [])].sort()
    if (values.length === 0) return ["## Tests", "", "- none"]
    return ["## Tests", "", `- count: ${values.length}`, ...values.map((value) => `- ${value}`)]
  }

  private static dataAccessLines(node: GraphNode, context: DossierContext): string[] {
    const values = [...(node.data_access ?? [])].sort((left, right) =>
      `${left.kind}:${left.channel}:${left.target}`.localeCompare(
        `${right.kind}:${right.channel}:${right.target}`,
      ),
    )
    if (values.length === 0) return ["## Data Access", "", "- none"]
    return [
      "## Data Access",
      "",
      `- count: ${values.length}`,
      ...values.map(
        (value) =>
          `- ${value.kind} ${value.channel} ${value.target} — ${this.dataAccessAnchor(value, context)}`,
      ),
    ]
  }

  private static behaviorOutlineLines(node: GraphNode, context: DossierContext): string[] {
    const values = context.behaviorsByOwner.get(node.id) ?? []
    if (values.length === 0) return ["## Behavior Outlines", "", "- none"]
    const lines = ["## Behavior Outlines", "", `- count: ${values.length}`]
    for (const behavior of values) {
      lines.push("", `- ${behavior.symbol_id} (${behavior.id})`, ...BehaviorOutline.lines(behavior))
    }
    return lines
  }

  private static typeDefinitionLines(node: GraphNode, context: DossierContext): string[] {
    const values = context.typesByOwner.get(node.id) ?? []
    if (values.length === 0) return ["## Type and Value Definitions", "", "- none"]
    const lines = ["## Type and Value Definitions", "", `- count: ${values.length}`]
    for (const definition of values) {
      lines.push(
        "",
        `- [${definition.kind}] ${definition.title} id=${definition.id}`,
        ...definition.surface.map((line) => `  ${line}`),
      )
    }
    return lines
  }

  private static relationLines(node: GraphNode, context: DossierContext): string[] {
    const outgoing = context.edges
      .filter((edge) => edge.sourceId === node.id)
      .sort((left, right) => this.relationSort(left, right, true, context))
      .map((edge) => this.relationLine(edge, true, context))
    const incoming = context.edges
      .filter((edge) => edge.targetId === node.id)
      .sort((left, right) => this.relationSort(left, right, false, context))
      .map((edge) => this.relationLine(edge, false, context))
    return [
      "## Relations",
      "",
      `- outgoing: ${outgoing.length}`,
      ...outgoing,
      "",
      `- incoming: ${incoming.length}`,
      ...incoming,
    ]
  }

  private static relationLine(edge: GraphEdge, outgoing: boolean, context: DossierContext): string {
    const otherId = outgoing ? edge.targetId : edge.sourceId
    const other = context.byId.get(otherId)?.label ?? otherId
    return `- ${outgoing ? "->" : "<-"} ${other}: ${edge.type} (${edge.confidence}) — ${this.relationEvidence(edge)}`
  }

  private static relationSort(
    left: GraphEdge,
    right: GraphEdge,
    outgoing: boolean,
    context: DossierContext,
  ): number {
    const leftId = outgoing ? left.targetId : left.sourceId
    const rightId = outgoing ? right.targetId : right.sourceId
    return `${context.byId.get(leftId)?.label ?? leftId}:${left.type}`.localeCompare(
      `${context.byId.get(rightId)?.label ?? rightId}:${right.type}`,
    )
  }

  private static entryPointLines(node: GraphNode, context: DossierContext): string[] {
    const values = [...(node.entry_points ?? [])].sort()
    if (values.length === 0) return ["## Entry Points", "", "- none"]
    const routes = values.filter((value) => !this.isLibraryEntry(value))
    const library = values.filter((value) => this.isLibraryEntry(value))
    const lines = [
      "## Entry Points",
      "",
      `- count: ${values.length}`,
      `- routes and commands: ${routes.length}`,
      ...routes.map((value) => `- ${value} — ${this.entryAnchor(value, context)}`),
    ]
    if (library.length > 0) {
      lines.push(
        "",
        `- library API: ${library.length}`,
        ...library.slice(0, 10).map((value) => `- ${value} — ${this.entryAnchor(value, context)}`),
      )
      if (library.length > 10) lines.push(`- library API remainder: ${library.length - 10}`)
    }
    return lines
  }

  private static unknownLines(node: GraphNode): string[] {
    const values = [...(node.unknowns ?? [])].sort()
    if (values.length === 0) return ["## Unknowns", "", "- none"]
    return ["## Unknowns", "", ...values.map((value) => `- ${value}`)]
  }

  private static counts(node: GraphNode, context: DossierContext): string {
    const files = context.files.get(node.id)?.length ?? 0
    const symbols = context.symbols.get(node.id)?.length ?? 0
    const tests = node.tests?.length ?? 0
    const relations = context.edges.filter(
      (edge) => edge.sourceId === node.id || edge.targetId === node.id,
    ).length
    const base = `files=${files}, symbols=${symbols}, tests=${tests}, relations=${relations}`
    if (!context.supplementProvided) return base
    const behaviors = context.behaviorsByOwner.get(node.id)?.length ?? 0
    const types = context.typesByOwner.get(node.id)?.length ?? 0
    return `${base}, behaviors=${behaviors}, types=${types}`
  }

  private static publicSurfaceAnchor(
    node: GraphNode,
    value: string,
    context: DossierContext,
  ): string {
    const symbol =
      (context.symbols.get(node.id) ?? []).find((candidate) => candidate.label === value) ??
      context.symbolsByLabel.get(value)
    if (symbol !== undefined) return `${symbol.file_path}:${symbol.start_line}`
    const compact = value.replaceAll(" ", "").replaceAll(":", "")
    const entry = (node.entry_points ?? []).find((candidate) =>
      candidate.replaceAll(":", "").includes(`#${compact}`),
    )
    if (entry !== undefined) return this.entryAnchor(entry, context)
    return context.entrySurfaces.get(value) ?? "anchor unavailable"
  }

  private static dataAccessAnchor(value: GraphDataAccess, context: DossierContext): string {
    for (const evidence of value.evidence) {
      const symbol = context.symbolsById.get(evidence)
      if (symbol !== undefined) return `${symbol.file_path}:${symbol.start_line}`
    }
    return "anchor unavailable"
  }

  private static entryAnchor(entry: string, context: DossierContext): string {
    return context.entryAnchors.get(entry) ?? "anchor unavailable"
  }

  private static isLibraryEntry(value: string): boolean {
    return value.startsWith("ENTRY-library_api-")
  }

  private static relationEvidence(edge: GraphEdge): string {
    const evidence = edge.evidence?.[0]
    return evidence === undefined ? "anchor unavailable" : `${evidence.file}:${evidence.line}`
  }
}
