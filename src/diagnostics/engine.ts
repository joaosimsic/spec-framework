import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrBoundaries,
  type IrFinding,
  type IrFindingEvidence,
  type IrLineage,
} from "../analysis"
import { IrIdentity, type IrElement, type IrEntryPoint, type IrRelationship } from "../analysis/ir"
import {
  type GeneratedArchitecture,
  type GeneratedConceptualElement,
  type GeneratedCoverage,
  type GeneratedImplementation,
  type GeneratedMapping,
  type GeneratedRelationship,
} from "../spec"

import type { DiagnosticsConfig } from "./config"
import { DEFAULT_DIAGNOSTICS } from "./config"
import { ReviewSignalEngine } from "./review-engine"

const CYCLE_RELATIONSHIP_TYPES = new Set(["calls"])
const CAPABILITY_RELATIONSHIP_TYPES = new Set(["calls", "reads", "writes", "uses_external"])
const TYPE_DECLARATION_TYPES = new Set(["interface", "type_alias"])

export interface DiagnosticsInput {
  elements: IrElement[]
  relationships: IrRelationship[]
  entryPoints: IrEntryPoint[]
  coverage: GeneratedCoverage
  components?: GeneratedConceptualElement[]
  architecture?: GeneratedArchitecture
  implementation?: GeneratedImplementation
  mappings?: GeneratedMapping[]
  behaviors?: IrBehaviorContract[]
  boundaries?: IrBoundaries
  lineage?: IrLineage
  config?: DiagnosticsConfig
}

export class DiagnosticsEngine {
  private readonly findings = new Map<string, IrFinding>()

  run(input: DiagnosticsInput): IrFinding[] {
    const config = input.config ?? DEFAULT_DIAGNOSTICS
    if (input.architecture !== undefined) {
      this.cycles(input.architecture)
      this.fan(input.architecture, config)
      this.large(input.architecture, input.implementation, input.mappings, config)
    }
    this.unused(input.elements, input.relationships, input.entryPoints)
    this.directions(input.elements, input.relationships, config)
    this.coverage(input.coverage)
    this.missingTests(input)
    const review = new ReviewSignalEngine().run({
      elements: input.elements,
      entryPoints: input.entryPoints,
      behaviors: input.behaviors,
      boundaries: input.boundaries,
      lineage: input.lineage,
      components: input.components,
      mappings: input.mappings,
      coverage: input.coverage,
      boundaryOwnership: config.boundaryOwnership,
      sourceSinkPolicy: config.sourceSinkPolicy,
    })
    for (const finding of review) this.findings.set(finding.id, finding)

    return [...this.findings.values()].sort((left, right) => left.id.localeCompare(right.id))
  }

  private cycles(architecture: GeneratedArchitecture): void {
    const components = new Map(
      architecture.components.map((component) => [component.id, component] as const),
    )
    const dependencies = this.componentDependencies(architecture.relationships, components)
    const seen = new Set<string>()
    for (const start of [...components.keys()].sort()) {
      const queue = (dependencies.get(start) ?? []).map((id) => [start, id])
      for (let index = 0; index < queue.length && index < 200; index++) {
        const path = queue[index]
        if (path === undefined) continue
        const current = path.at(-1)
        if (current === undefined) continue
        if (current === start && path.length > 1) {
          this.recordCycle(architecture, components, path, seen)
          continue
        }
        this.extendCycleQueue(queue, path, dependencies.get(current) ?? [], start)
      }
    }
  }

  private componentDependencies(
    relationships: GeneratedRelationship[],
    components: Map<string, GeneratedConceptualElement>,
  ): Map<string, string[]> {
    const dependencies = new Map<string, string[]>()
    for (const relationship of relationships) {
      if (!CYCLE_RELATIONSHIP_TYPES.has(relationship.type)) continue
      if (!components.has(relationship.source_id) || !components.has(relationship.target_id)) {
        continue
      }
      const targets = dependencies.get(relationship.source_id) ?? []
      targets.push(relationship.target_id)
      dependencies.set(relationship.source_id, [...new Set(targets)].sort())
    }

    return dependencies
  }

  private extendCycleQueue(
    queue: string[][],
    path: string[],
    targets: string[],
    start: string,
  ): void {
    for (const next of targets) {
      if (path.includes(next) && next !== start) continue
      queue.push([...path, next])
    }
  }

  private recordCycle(
    architecture: GeneratedArchitecture,
    components: Map<string, GeneratedConceptualElement>,
    path: string[],
    seen: Set<string>,
  ): void {
    const unique = [...new Set(path)]
    const key = [...unique].sort().join("|")
    if (seen.has(key)) return
    seen.add(key)
    const evidence = path.slice(0, -1).map((id, index) => {
      const target = path[index + 1] ?? path[0] ?? id
      const relationship = this.findRelationship(architecture.relationships, id, target)
      const anchor = relationship?.evidence[0]
      return {
        ref: relationship?.id ?? null,
        anchor: anchor === undefined ? null : { file: anchor.file, line: anchor.line },
        note: `edge ${id} -> ${target}`,
      }
    })
    const labels = unique.map((id) => components.get(id)?.label ?? id)
    this.add(
      "ARC-001",
      "logic_inefficiency",
      "Circular component dependency",
      unique,
      evidence,
      `A dependency cycle connects ${labels.join(", ")}.`,
      "Introduce a shared boundary or invert one dependency.",
      "inferred",
    )
  }

  private fan(architecture: GeneratedArchitecture, config: DiagnosticsConfig): void {
    const components = architecture.components
    const componentIds = new Set(components.map((component) => component.id))
    const incoming = new Map<string, GeneratedRelationship[]>()
    const outgoing = new Map<string, GeneratedRelationship[]>()
    for (const relationship of architecture.relationships) {
      if (!CAPABILITY_RELATIONSHIP_TYPES.has(relationship.type)) continue
      if (!componentIds.has(relationship.source_id) || !componentIds.has(relationship.target_id)) {
        continue
      }
      this.collectRelationship(outgoing, relationship.source_id, relationship)
      this.collectRelationship(incoming, relationship.target_id, relationship)
    }
    for (const component of components) {
      this.fanFinding(
        component,
        "ARC-002",
        "High fan-in",
        incoming.get(component.id) ?? [],
        config.fanInThreshold,
        "incoming",
        "Review whether the component has too many responsibilities.",
      )
      this.fanFinding(
        component,
        "ARC-003",
        "High fan-out",
        outgoing.get(component.id) ?? [],
        config.fanOutThreshold,
        "outgoing",
        "Review whether the component should be split or its dependencies narrowed.",
      )
    }
  }

  private collectRelationship(
    values: Map<string, GeneratedRelationship[]>,
    componentId: string,
    relationship: GeneratedRelationship,
  ): void {
    const current = values.get(componentId) ?? []
    current.push(relationship)
    values.set(componentId, current)
  }

  private fanFinding(
    component: GeneratedConceptualElement,
    ruleId: string,
    title: string,
    relationships: GeneratedRelationship[],
    threshold: number,
    direction: "incoming" | "outgoing",
    recommendation: string,
  ): void {
    if (relationships.length <= threshold) return
    const sourceEvidence = relationships.find((relationship) => relationship.evidence.length > 0)
    const evidence = sourceEvidence?.evidence[0]
    this.add(
      ruleId,
      "logic_inefficiency",
      title,
      [component.id],
      [
        {
          ref: sourceEvidence?.id ?? component.id,
          anchor: evidence === undefined ? null : { file: evidence.file, line: evidence.line },
          note: `${relationships.length} ${direction} architectural relationships`,
        },
      ],
      `${component.label} has ${relationships.length} ${direction} architectural relationships.`,
      recommendation,
      "inferred",
    )
  }

  private large(
    architecture: GeneratedArchitecture,
    implementation: GeneratedImplementation | undefined,
    mappings: GeneratedMapping[] | undefined,
    config: DiagnosticsConfig,
  ): void {
    if (implementation === undefined || mappings === undefined) return
    const components = new Map(
      architecture.components.map((component) => [component.id, component] as const),
    )
    const counts = this.runtimeSymbolCounts(components, implementation, mappings)
    for (const component of architecture.components) {
      const count = counts.get(component.id)
      if (count === undefined || count.runtime <= config.maxSymbols) continue
      this.add(
        "ARC-004",
        "logic_inefficiency",
        "Large component",
        [component.id],
        [
          {
            ref: component.id,
            anchor: { file: count.file, line: count.line },
            note: `${count.runtime} runtime symbols, ${count.types} type declarations`,
          },
        ],
        `${component.label} maps ${count.runtime} runtime symbols and ${count.types} type declarations, above the ${config.maxSymbols}-symbol budget.`,
        "Split the component or narrow its responsibilities.",
        "inferred",
      )
    }
  }

  private runtimeSymbolCounts(
    components: Map<string, GeneratedConceptualElement>,
    implementation: GeneratedImplementation,
    mappings: GeneratedMapping[],
  ): Map<string, { runtime: number; types: number; file: string; line: number }> {
    const symbols = new Map(implementation.symbols.map((symbol) => [symbol.id, symbol] as const))
    const files = new Map(implementation.files.map((file) => [file.id, file] as const))
    const counts = new Map<string, { runtime: number; types: number; file: string; line: number }>()
    for (const mapping of mappings) {
      if (!components.has(mapping.conceptual_id)) continue
      const symbol = symbols.get(mapping.implementation_id)
      if (symbol === undefined) continue
      const existing = counts.get(mapping.conceptual_id) ?? {
        runtime: 0,
        types: 0,
        file: files.get(symbol.file_id)?.path ?? "spec/generated/spec.gen.json",
        line: symbol.start_line,
      }
      if (TYPE_DECLARATION_TYPES.has(symbol.type)) existing.types++
      else existing.runtime++
      counts.set(mapping.conceptual_id, existing)
    }

    return counts
  }

  private findRelationship(
    relationships: GeneratedRelationship[],
    sourceId: string,
    targetId: string,
  ): GeneratedRelationship | undefined {
    return relationships.find(
      (relationship) =>
        relationship.source_id === sourceId &&
        relationship.target_id === targetId &&
        CYCLE_RELATIONSHIP_TYPES.has(relationship.type),
    )
  }

  private unused(
    elements: IrElement[],
    relationships: IrRelationship[],
    entryPoints: IrEntryPoint[],
  ): void {
    const referenced = new Set(
      relationships
        .filter((relationship) =>
          ["calls", "references", "imports", "implements", "inherits"].includes(relationship.type),
        )
        .map((relationship) => relationship.targetId),
    )
    const entries = new Set(entryPoints.map((entry) => entry.nodeId))
    for (const element of elements) {
      if (element.type === "module" || element.exported || entries.has(element.id)) continue
      if (["method", "property"].includes(element.type) || element.name === "constructor") continue
      if (referenced.has(element.id) || element.id.startsWith("FILE-")) continue
      this.add(
        "ARC-007",
        "logic_inefficiency",
        "Unused code",
        [element.id],
        [
          {
            ref: element.id,
            anchor: { file: element.filePath, line: element.startLine },
            note: `reference ${element.qualifiedName}`,
          },
        ],
        `${element.name} has no incoming references in the analyzed snapshot.`,
        "Remove the symbol or mark it as an intentional entry point.",
        "inferred",
      )
    }
  }

  private directions(
    elements: IrElement[],
    relationships: IrRelationship[],
    config: DiagnosticsConfig,
  ): void {
    for (const relationship of relationships) {
      const source = elements.find((element) => element.id === relationship.sourceId)
      const target = elements.find((element) => element.id === relationship.targetId)
      if (source === undefined || target === undefined) continue
      for (const boundary of config.boundaries) {
        if (!this.glob(boundary.from, source.filePath)) continue
        if (!boundary.forbid.some((pattern) => this.glob(pattern, target.filePath))) continue
        this.add(
          "ARC-008",
          "boundary_violation",
          "Dependency direction violation",
          [source.id, target.id],
          [
            {
              ref: source.id,
              anchor: { file: source.filePath, line: source.startLine },
              note: `dependency on ${target.id} via ${relationship.id}`,
            },
          ],
          `${source.filePath} depends on forbidden boundary ${target.filePath}.`,
          "Move the shared contract to an allowed layer or remove the dependency.",
          "observed",
        )
      }
    }
  }

  private coverage(coverage: GeneratedCoverage): void {
    for (const element of coverage.unmapped) {
      this.add(
        "ARC-012",
        "unknown_boundary",
        "Unclear architectural ownership",
        [element],
        [
          {
            ref: element,
            anchor: null,
            note: "no resolved implementation mapping",
          },
        ],
        `${element} has no resolved implementation mapping.`,
        "Review behavior anchors and implementation reachability, then add or correct evidence for this conceptual element.",
        "unknown",
      )
    }
  }

  private missingTests(input: DiagnosticsInput): void {
    const mapped = new Set(input.coverage.mapped)
    for (const component of input.components ?? []) {
      if (!mapped.has(component.id)) continue
      if (component.entry_points.length === 0 && component.public_surface.length === 0) continue
      if (component.tests.length > 0) continue
      this.add(
        "ARC-011",
        "consistency_drift",
        "Missing test coverage",
        [component.id],
        [
          {
            ref: component.id,
            anchor: null,
            note: "no test evidence in this snapshot",
          },
        ],
        `${component.label} has observed behavior but no test evidence in this snapshot.`,
        "Add a test that reaches this component or record the coverage gap as unknown.",
        "inferred",
      )
    }
  }

  private add(
    ruleId: string,
    category: IrFinding["category"],
    title: string,
    affected: string[],
    evidence: IrFindingEvidence[],
    explanation: string,
    recommendation: string,
    confidence: IrFinding["confidence"],
  ): void {
    if (evidence.length === 0) return
    const affectedIds = this.unique(affected).sort()
    const scope = FindingScopeFactory.forAffected(affectedIds)
    const key = `${ruleId}\u0000${title}\u0000${affectedIds.join("|")}`
    const id = IrIdentity.finding(ruleId, category, scope, affectedIds)
    this.findings.set(key, {
      id,
      rule_id: ruleId,
      category,
      family: "deterministic",
      title,
      severity: "warning",
      scope,
      affected_ids: affectedIds,
      evidence: this.evidence(evidence),
      explanation,
      recommendation,
      confidence,
      unknowns: [],
      comparative: null,
    })
  }

  private unique(values: string[]): string[] {
    return [...new Set(values)]
  }

  private evidence(values: IrFindingEvidence[]): IrFindingEvidence[] {
    const byKey = new Map<string, IrFindingEvidence>()
    for (const item of values) {
      byKey.set(
        `${item.ref ?? ""}\u0000${item.anchor?.file ?? ""}\u0000${item.anchor?.line ?? 0}\u0000${item.note}`,
        item,
      )
    }

    return [...byKey.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, item]) => item)
  }

  private slug(value: string): string {
    const slug = value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)

    return slug === "" ? "finding" : slug
  }

  private glob(pattern: string, path: string): boolean {
    const source = pattern
      .split("**")
      .map((part) => part.replace(/[.+^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*"))
      .join(".*")

    return new RegExp(`^${source}$`).test(path)
  }
}
