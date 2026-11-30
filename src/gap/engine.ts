import type { GeneratedConceptualElement, GeneratedSpec } from "../spec"
import type { TargetDesign, TargetElement, TargetElementKind } from "../design"

export type GapFindingKind = "unimplemented_target" | "unplanned_behavior" | "unplanned_connection"

export interface GapFinding {
  id: string
  kind: GapFindingKind
  statement: string
  target_element_id: string | null
  derived_element_id: string | null
}

export interface GapSummary {
  unimplemented: number
  unplanned: number
  connections: number
}

export interface GapReport {
  design_ready: boolean
  summary: GapSummary
  findings: GapFinding[]
}

const COMPARED_KINDS: TargetElementKind[] = [
  "component",
  "interface",
  "data_store",
  "external_system",
]
const MINIMUM_TOKEN_LENGTH = 3

export class GapEngine {
  report(spec: GeneratedSpec, design: TargetDesign): GapReport {
    const findings = this.compare(spec, design)

    return {
      design_ready: design.elements.length > 0,
      summary: {
        unimplemented: findings.filter((item) => item.kind === "unimplemented_target").length,
        unplanned: findings.filter((item) => item.kind === "unplanned_behavior").length,
        connections: findings.filter((item) => item.kind === "unplanned_connection").length,
      },
      findings,
    }
  }

  compare(spec: GeneratedSpec, design: TargetDesign): GapFinding[] {
    if (design.elements.length === 0) return []
    const derived = derivedElements(spec)
    const targets = design.elements.filter((element) => COMPARED_KINDS.includes(element.kind))
    const derivedToTarget = new Map<string, TargetElement>()
    for (const element of derived) {
      const match = targets
        .filter((target) => matches(element, target))
        .sort((left, right) => left.id.localeCompare(right.id))[0]
      if (match !== undefined) derivedToTarget.set(element.id, match)
    }
    const covered = new Set([...derivedToTarget.values()].map((target) => target.id))

    return [
      ...targets
        .filter((target) => !covered.has(target.id))
        .sort((left, right) => left.id.localeCompare(right.id))
        .map((target) => unimplemented(target)),
      ...derived
        .filter((element) => element.type === "component" && !derivedToTarget.has(element.id))
        .map((element) => unplanned(element)),
      ...connections(spec, design, derivedToTarget),
    ]
  }
}

function derivedElements(spec: GeneratedSpec): GeneratedConceptualElement[] {
  return [
    ...spec.architecture.components,
    ...spec.architecture.interfaces,
    ...spec.architecture.data_stores,
    ...spec.architecture.external_systems,
  ]
}

function matches(element: GeneratedConceptualElement, target: TargetElement): boolean {
  if (element.type !== target.kind) return false
  const derivedAnchor = normalize(element.label_anchor)
  const anchors = target.anchors.map(normalize).filter((anchor) => anchor !== "")
  if (
    anchors.some(
      (anchor) =>
        anchor === derivedAnchor ||
        derivedAnchor.includes(anchor) ||
        anchor.includes(derivedAnchor),
    )
  ) {
    return true
  }

  const derivedTokens = tokens(element.label_anchor)
  const targetTokens = tokens(target.name)

  return targetTokens.some((token) => derivedTokens.includes(token))
}

function normalize(value: string): string {
  return value.trim().toLowerCase()
}

function tokens(value: string): string[] {
  return normalize(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= MINIMUM_TOKEN_LENGTH)
}

function connections(
  spec: GeneratedSpec,
  design: TargetDesign,
  derivedToTarget: Map<string, TargetElement>,
): GapFinding[] {
  const labels = new Map(
    derivedElements(spec)
      .filter((element) => element.type === "component")
      .map((element) => [element.id, element.label] as const),
  )

  return spec.architecture.relationships.flatMap((relationship) => {
    const source = derivedToTarget.get(relationship.source_id)
    const target = derivedToTarget.get(relationship.target_id)
    if (source === undefined || target === undefined || source.id === target.id) return []
    if (source.kind !== "component" || target.kind !== "component") return []
    const designed = design.relations.some(
      (relation) =>
        (relation.source_id === source.id && relation.target_id === target.id) ||
        (relation.source_id === target.id && relation.target_id === source.id),
    )
    if (designed) return []

    return [
      {
        id: `GAP-CONNECTION-${slug(relationship.source_id)}-${slug(relationship.target_id)}`,
        kind: "unplanned_connection",
        statement: `The code connects ${labels.get(relationship.source_id)} to ${labels.get(relationship.target_id)}, but the design does not connect ${source.name} and ${target.name}.`,
        target_element_id: target.id,
        derived_element_id: relationship.source_id,
      },
    ]
  })
}

function unimplemented(target: TargetElement): GapFinding {
  return {
    id: `GAP-UNIMPLEMENTED-${slug(target.id)}`,
    kind: "unimplemented_target",
    statement: `The design includes ${target.name}, but nothing in the code provides it yet.`,
    target_element_id: target.id,
    derived_element_id: null,
  }
}

function unplanned(element: GeneratedConceptualElement): GapFinding {
  return {
    id: `GAP-UNPLANNED-${slug(element.id)}`,
    kind: "unplanned_behavior",
    statement: `The code shows ${element.label}, but the design does not give it a place.`,
    target_element_id: null,
    derived_element_id: element.id,
  }
}

function slug(value: string): string {
  return value.replaceAll(/[^a-zA-Z0-9]+/g, "-")
}
