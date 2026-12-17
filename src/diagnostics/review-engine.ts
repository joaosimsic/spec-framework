import {
  FindingScopeFactory,
  type IrBehaviorContract,
  type IrBoundaries,
  type IrBoundaryCrossing,
  type IrConfidence,
  type IrElement,
  type IrEntryPoint,
  type IrFinding,
  type IrFindingEvidence,
  type IrLineage,
  type IrLineagePath,
} from "../analysis"
import { IrIdentity } from "../analysis/ir"
import type { GeneratedConceptualElement, GeneratedCoverage, GeneratedMapping } from "../spec"
import type { BoundaryOwnershipRule, SourceSinkPolicyRule } from "./config"
import { BehaviorOwnershipSignal } from "./review-behavior-ownership"
import { BypassedBoundarySignal } from "./review-boundary-bypass"
import { LeakedBoundarySignal } from "./review-boundary-leak"
import { MixedBoundarySignal } from "./review-boundary-mixing"
import { BoundaryOwnershipSignal } from "./review-boundary-ownership"
import { ConfigurationConsistencySignal } from "./review-config-consistency"
import { DataConsistencySignal } from "./review-data-consistency"
import { ErrorConsistencySignal } from "./review-error-consistency"
import { ImplementationOwnershipSignal } from "./review-implementation-ownership"
import { IndirectionSignal } from "./review-indirection"
import { RedundantBranchSignal } from "./review-redundant-branch"
import { RepeatedConditionSignal } from "./review-repeated-condition"
import { RepeatedWorkSignal } from "./review-repeated-work"
import { SharedBoundarySignal } from "./review-shared-boundary"
import { SourceSinkPolicySignal } from "./review-source-sink-policy"
import { StateConsistencySignal } from "./review-state-consistency"
import { TypeConsistencySignal } from "./review-type-consistency"

const NON_TRIVIAL_NODE_KINDS = new Set([
  "call",
  "if",
  "switch",
  "loop",
  "try",
  "catch",
  "throw",
  "read",
  "write",
  "external",
])

const CONFIDENCE_RANK: Record<IrConfidence, number> = {
  observed: 0,
  inferred: 1,
  ambiguous: 2,
  unknown: 3,
}

export interface ReviewSignalInput {
  elements?: IrElement[]
  entryPoints?: IrEntryPoint[]
  behaviors?: IrBehaviorContract[]
  boundaries?: IrBoundaries
  lineage?: IrLineage
  components?: GeneratedConceptualElement[]
  mappings?: GeneratedMapping[]
  coverage?: GeneratedCoverage
  boundaryOwnership?: BoundaryOwnershipRule[]
  sourceSinkPolicy?: SourceSinkPolicyRule[]
}

interface UnresolvedBoundaryGroup {
  componentId: string | null
  symbolId: string | null
  key: string
  channel: string
  role: string
  crossings: IrBoundaryCrossing[]
  unknowns: string[]
}

interface UnresolvedLineageGroup {
  entryPointId: string
  paths: IrLineagePath[]
  unknowns: string[]
}

export class ReviewSignalEngine {
  run(input: ReviewSignalInput): IrFinding[] {
    const findings = [
      ...this.duplicatedBehavior(input),
      ...this.unresolvedBoundaries(input),
      ...new BoundaryOwnershipSignal().run({
        elements: input.elements,
        boundaries: input.boundaries,
        components: input.components,
        mappings: input.mappings,
        rules: input.boundaryOwnership,
      }),
      ...new SourceSinkPolicySignal().run({
        elements: input.elements,
        entryPoints: input.entryPoints,
        boundaries: input.boundaries,
        lineage: input.lineage,
        rules: input.sourceSinkPolicy,
      }),
      ...this.unresolvedLineage(input),
      ...new RepeatedWorkSignal().run({
        elements: input.elements,
        behaviors: input.behaviors,
      }),
      ...new IndirectionSignal().run({
        elements: input.elements,
        behaviors: input.behaviors,
      }),
      ...new RepeatedConditionSignal().run({
        elements: input.elements,
        behaviors: input.behaviors,
      }),
      ...new RedundantBranchSignal().run({
        elements: input.elements,
        behaviors: input.behaviors,
      }),
      ...new SharedBoundarySignal().run({
        elements: input.elements,
        boundaries: input.boundaries,
        components: input.components,
        mappings: input.mappings,
      }),
      ...new MixedBoundarySignal().run({
        elements: input.elements,
        boundaries: input.boundaries,
        components: input.components,
        mappings: input.mappings,
      }),
      ...new BypassedBoundarySignal().run({
        elements: input.elements,
        entryPoints: input.entryPoints,
        behaviors: input.behaviors,
        boundaries: input.boundaries,
        lineage: input.lineage,
        components: input.components,
        mappings: input.mappings,
      }),
      ...new LeakedBoundarySignal().run({
        elements: input.elements,
        entryPoints: input.entryPoints,
        behaviors: input.behaviors,
        boundaries: input.boundaries,
        lineage: input.lineage,
        components: input.components,
        mappings: input.mappings,
      }),
      ...new BehaviorOwnershipSignal().run(input),
      ...new ImplementationOwnershipSignal().run(input),
      ...new ErrorConsistencySignal().run(input),
      ...new StateConsistencySignal().run(input),
      ...new TypeConsistencySignal().run(input),
      ...new ConfigurationConsistencySignal().run(input),
      ...new DataConsistencySignal().run(input),
    ]
    return [...new Map(findings.map((finding) => [finding.id, finding])).values()].sort(
      (left, right) => left.id.localeCompare(right.id),
    )
  }

  private duplicatedBehavior(input: ReviewSignalInput): IrFinding[] {
    const components = this.componentMap(input.components)
    const mappings = this.componentOwnershipMap(input.mappings, components)
    const elements = this.elementMap(input.elements)
    const groups = new Map<string, IrBehaviorContract[]>()
    for (const behavior of input.behaviors ?? []) {
      const signature = this.behaviorSignature(behavior)
      if (signature === null) continue
      const current = groups.get(signature) ?? []
      current.push(behavior)
      groups.set(signature, current)
    }
    const findings: IrFinding[] = []
    for (const signature of [...groups.keys()].sort()) {
      const members = (groups.get(signature) ?? [])
        .filter((behavior) => behavior.tests.length === 0)
        .sort((left, right) =>
          `${left.symbolId}\u0000${left.id}`.localeCompare(`${right.symbolId}\u0000${right.id}`),
        )
      const symbols = [...new Set(members.map((behavior) => behavior.symbolId))].sort()
      if (symbols.length < 2) continue
      const component = this.sharedComponent(symbols, mappings)
      const ownedComponents = [
        ...new Set(
          symbols
            .map((symbol) => mappings.get(symbol) ?? null)
            .filter((componentId): componentId is string => componentId !== null),
        ),
      ].sort()
      const scattered = ownedComponents.length >= 2
      const scope = FindingScopeFactory.empty(
        scattered || component === null ? {} : { component_id: component },
      )
      const evidence: IrFindingEvidence[] = members.flatMap((behavior) => {
        const anchor = behavior.evidence[0] ?? behavior.nodes[0]?.anchor ?? null
        const owner = mappings.get(behavior.symbolId) ?? null
        const note = scattered
          ? owner === null
            ? "normalized behavior structure matches this group; owner is unmapped"
            : `normalized behavior structure matches this group in ${this.componentLabel(owner, components)}`
          : "normalized behavior structure matches this group"
        return [
          {
            ref: behavior.id,
            anchor: anchor === null ? null : { file: anchor.filePath, line: anchor.startLine },
            note,
          },
        ]
      })
      const names = symbols.map((symbol) => this.label(symbol, elements))
      if (scattered) {
        const ownerLabels = ownedComponents.map((id) => this.componentLabel(id, components))
        const unknownMappings = symbols.some((symbol) => !mappings.has(symbol))
        const unknowns = [
          "Normalized structural similarity does not prove identical intent.",
          "Separate component ownership is inferred from the derived architecture and does not prove unrelated human ownership.",
        ]
        if (unknownMappings) {
          unknowns.push("Some duplicated symbols have no conceptual component mapping.")
        }
        findings.push(
          this.finding(
            "REV-005",
            "scattered_behavior",
            "Scattered behavior",
            scope,
            symbols,
            evidence,
            `${names.join(", ")} implement the same normalized behavior structure in separate components: ${ownerLabels.join(", ")}.`,
            "Consolidate the repeated behavior under one owner or route both components through a shared capability.",
            "inferred",
            unknowns,
          ),
        )
        continue
      }
      findings.push(
        this.finding(
          "REV-001",
          "duplicate_behavior",
          "Duplicated behavior",
          scope,
          symbols,
          evidence,
          `${names.join(", ")} share the same normalized behavior structure.`,
          "Confirm whether the duplication is intentional. Extract a shared implementation or differentiate the behaviors.",
          "inferred",
          ["Normalized structural similarity does not prove identical intent."],
        ),
      )
    }
    return findings
  }

  private behaviorSignature(behavior: IrBehaviorContract): string | null {
    if (behavior.tests.length > 0) return null
    if (!this.nontrivialBehavior(behavior)) return null
    const parameterNames = behavior.parameters.map((parameter) => parameter.name)
    const normalize = (text: string | null | undefined): string | null =>
      text === undefined || text === null ? null : this.normalizeText(text, parameterNames)
    const nodeIndex = new Map(behavior.nodes.map((node, index) => [node.id, String(index)]))
    const pure = behavior.nodes.some((node) => NON_TRIVIAL_NODE_KINDS.has(node.kind))
    const signature = {
      pure,
      parameters: behavior.parameters.map((parameter) => ({
        type: parameter.type,
        optional: parameter.optional,
        rest: parameter.rest,
        defaultValue: normalize(parameter.defaultValue),
      })),
      nodes: behavior.nodes.map((node) => ({
        kind: node.kind,
        text: normalize(node.text?.text),
        calleeId: node.calleeId ?? null,
      })),
      edges: behavior.edges
        .map((edge) => ({
          source: nodeIndex.get(edge.sourceId) ?? edge.sourceId,
          target: nodeIndex.get(edge.targetId) ?? edge.targetId,
          label: edge.label,
        }))
        .sort((left, right) =>
          `${left.source}\u0000${left.target}\u0000${left.label ?? ""}`.localeCompare(
            `${right.source}\u0000${right.target}\u0000${right.label ?? ""}`,
          ),
        ),
      returns: behavior.returns.map((expression) => normalize(expression.text)),
      throws: behavior.throws.map((expression) => normalize(expression.text)),
      sideEffects: behavior.sideEffects.map((expression) => normalize(expression.text)),
      dataAccess: behavior.dataAccess
        .map((access) => ({
          kind: access.kind,
          channel: access.channel,
          source: normalize(access.source),
          target: normalize(access.target),
        }))
        .sort((left, right) =>
          `${left.kind}\u0000${left.channel}\u0000${left.source ?? ""}\u0000${left.target ?? ""}`.localeCompare(
            `${right.kind}\u0000${right.channel}\u0000${right.source ?? ""}\u0000${right.target ?? ""}`,
          ),
        ),
      externalCalls: [...behavior.externalCalls].sort(),
    }
    return JSON.stringify(signature)
  }

  private nontrivialBehavior(behavior: IrBehaviorContract): boolean {
    if (behavior.dataAccess.length > 0 || behavior.externalCalls.length > 0) return true
    if (behavior.nodes.some((node) => NON_TRIVIAL_NODE_KINDS.has(node.kind))) return true
    return false
  }

  private normalizeText(text: string, parameterNames: string[]): string {
    let normalized = text
    const ordered = [...new Set(parameterNames)]
      .filter((name) => name.trim() !== "")
      .sort((left, right) => right.length - left.length)
    for (const [index, name] of ordered.entries()) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      normalized = normalized.replace(new RegExp(`\\b${escaped}\\b`, "g"), `$p${index}`)
    }
    return normalized
  }

  private unresolvedBoundaries(input: ReviewSignalInput): IrFinding[] {
    const boundaries = input.boundaries
    if (boundaries === undefined) return []
    const endpoints = new Map(
      boundaries.endpoints.map((endpoint) => [endpoint.id, endpoint] as const),
    )
    const components = this.componentMap(input.components)
    const mappings = this.componentOwnershipMap(input.mappings, components)
    const elements = this.elementMap(input.elements)
    const groups = new Map<string, UnresolvedBoundaryGroup>()
    for (const crossing of boundaries.crossings) {
      const endpoint = endpoints.get(crossing.endpointId)
      if (crossing.resolution === "resolved" && endpoint?.target.status === "resolved") continue
      const ownerComponent =
        mappings.get(crossing.owner.symbolId ?? "") ??
        mappings.get(crossing.owner.implementationId) ??
        null
      const ownerSymbol = crossing.owner.symbolId
      const ownerKey = ownerComponent ?? ownerSymbol ?? crossing.owner.implementationId
      const channel = endpoint?.channel ?? "unknown"
      const key = `${ownerKey}\u0000${channel}\u0000${crossing.role}`
      const existing = groups.get(key) ?? {
        componentId: ownerComponent,
        symbolId: ownerSymbol,
        key,
        channel,
        role: crossing.role,
        crossings: [],
        unknowns: [],
      }
      existing.componentId = existing.componentId === ownerComponent ? ownerComponent : null
      existing.symbolId = existing.symbolId === ownerSymbol ? ownerSymbol : null
      existing.crossings.push(crossing)
      const endpointUnknowns =
        endpoint === undefined
          ? []
          : [
              ...endpoint.unknowns,
              ...(endpoint.target.reason === null
                ? []
                : [`target ${endpoint.target.status}: ${endpoint.target.reason}`]),
            ]
      existing.unknowns.push(...crossing.unknowns, ...endpointUnknowns)
      groups.set(key, existing)
    }
    const findings: IrFinding[] = []
    for (const key of [...groups.keys()].sort()) {
      const group = groups.get(key)
      if (group === undefined) continue
      const crossings = [...group.crossings].sort((left, right) => left.id.localeCompare(right.id))
      const affected = [...new Set(crossings.map((crossing) => crossing.id))].sort()
      const scope = FindingScopeFactory.empty(
        group.componentId !== null
          ? { component_id: group.componentId }
          : group.symbolId !== null
            ? { symbol_id: group.symbolId }
            : {},
      )
      const evidence: IrFindingEvidence[] = crossings.map((crossing) => {
        const ownerId = crossing.owner.symbolId ?? crossing.owner.implementationId
        const element = elements.get(ownerId) ?? elements.get(crossing.owner.implementationId)
        return {
          ref: crossing.id,
          anchor: element === undefined ? null : { file: element.filePath, line: crossing.line },
          note: `${crossing.resolution} ${group.channel} ${group.role} crossing`,
        }
      })
      const unknowns = [...new Set(group.unknowns)].sort()
      if (unknowns.length === 0) unknowns.push("Boundary target is not statically resolved.")
      const ownerLabel =
        group.symbolId !== null
          ? this.label(group.symbolId, elements)
          : group.componentId !== null
            ? this.label(group.componentId, elements)
            : "an unmapped owner"
      const confidence = this.combineConfidence(crossings.map((crossing) => crossing.confidence))
      findings.push(
        this.finding(
          "REV-002",
          "unknown_boundary",
          "Unresolved boundary access",
          scope,
          affected,
          evidence,
          `${ownerLabel} has ${crossings.length} unresolved ${group.channel} ${group.role} boundary crossing${crossings.length === 1 ? "" : "s"}.`,
          "Make the boundary target explicit in code, or inspect the access with runtime capture.",
          confidence,
          unknowns,
        ),
      )
    }
    return findings
  }

  private unresolvedLineage(input: ReviewSignalInput): IrFinding[] {
    const lineage = input.lineage
    if (lineage === undefined) return []
    const entryPoints = new Map(
      (input.entryPoints ?? []).map((entryPoint) => [entryPoint.id, entryPoint] as const),
    )
    const groups = new Map<string, UnresolvedLineageGroup>()
    for (const path of lineage.paths) {
      const unresolved =
        path.status !== "complete" ||
        path.unknowns.some(
          (unknown) =>
            unknown.kind === "unresolved-call" ||
            unknown.kind === "unresolved-target" ||
            unknown.kind === "unresolved-branch",
        )
      if (!unresolved) continue
      const existing = groups.get(path.entry_point_id) ?? {
        entryPointId: path.entry_point_id,
        paths: [],
        unknowns: [],
      }
      existing.paths.push(path)
      existing.unknowns.push(
        ...path.unknowns.map((unknown) => `${unknown.kind}: ${unknown.detail}`),
      )
      groups.set(path.entry_point_id, existing)
    }
    const findings: IrFinding[] = []
    for (const entryPointId of [...groups.keys()].sort()) {
      const group = groups.get(entryPointId)
      if (group === undefined) continue
      const paths = [...group.paths].sort((left, right) => left.id.localeCompare(right.id))
      const affected = [...new Set(paths.map((path) => path.id))].sort()
      const evidence: IrFindingEvidence[] = paths.map((path) => ({
        ref: path.id,
        anchor: null,
        note: `lineage path status ${path.status}`,
      }))
      const unknowns = [...new Set(group.unknowns)].sort()
      if (unknowns.length === 0) unknowns.push("Lineage path did not resolve completely.")
      const entryPoint = entryPoints.get(entryPointId)
      const label = entryPoint === undefined ? "this entry flow" : entryPoint.label
      const confidence = this.combineConfidence(paths.map((path) => path.confidence))
      findings.push(
        this.finding(
          "REV-003",
          "unknown_boundary",
          "Unresolved lineage path",
          FindingScopeFactory.empty({ entry_point_id: entryPointId }),
          affected,
          evidence,
          `${label} has ${paths.length} lineage path${paths.length === 1 ? "" : "s"} with unresolved or truncated steps.`,
          "Resolve the dynamic call or target, or capture a runtime scenario to inspect the path.",
          confidence,
          unknowns,
        ),
      )
    }
    return findings
  }

  private finding(
    ruleId: string,
    category: IrFinding["category"],
    title: string,
    scope: IrFinding["scope"],
    affected: string[],
    evidence: IrFindingEvidence[],
    explanation: string,
    recommendation: string,
    confidence: IrFinding["confidence"],
    unknowns: string[],
  ): IrFinding {
    const affectedIds = [...new Set(affected)].sort()
    return {
      id: IrIdentity.finding(ruleId, category, scope, affectedIds),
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
      unknowns: [...new Set(unknowns)].sort(),
      comparative: null,
    }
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

  private combineConfidence(values: IrConfidence[]): IrConfidence {
    if (values.length === 0) return "unknown"
    return values.reduce((highest, current) =>
      CONFIDENCE_RANK[current] > CONFIDENCE_RANK[highest] ? current : highest,
    )
  }

  private componentOwnershipMap(
    mappings: GeneratedMapping[] | undefined,
    components: Map<string, GeneratedConceptualElement>,
  ): Map<string, string> {
    const ownership = new Map<string, string>()
    for (const mapping of mappings ?? []) {
      if (components.size > 0) {
        if (!components.has(mapping.conceptual_id)) continue
      } else if (!mapping.conceptual_id.startsWith("CMP-")) {
        continue
      }
      ownership.set(mapping.implementation_id, mapping.conceptual_id)
    }
    return ownership
  }

  private componentMap(
    components: GeneratedConceptualElement[] | undefined,
  ): Map<string, GeneratedConceptualElement> {
    return new Map(
      (components ?? [])
        .filter((component) => component.type === "component")
        .map((component) => [component.id, component] as const),
    )
  }

  private componentLabel(
    componentId: string,
    components: Map<string, GeneratedConceptualElement>,
  ): string {
    return components.get(componentId)?.label ?? componentId
  }

  private elementMap(elements: IrElement[] | undefined): Map<string, IrElement> {
    return new Map((elements ?? []).map((element) => [element.id, element]))
  }

  private sharedComponent(symbols: string[], mappings: Map<string, string>): string | null {
    let component: string | null = null
    for (const symbol of symbols) {
      const mapped = mappings.get(symbol) ?? null
      if (mapped === null) return null
      if (component === null) component = mapped
      else if (component !== mapped) return null
    }
    return component
  }

  private label(id: string, elements: Map<string, IrElement>): string {
    const element = elements.get(id)
    return element?.name ?? element?.qualifiedName ?? id
  }
}
