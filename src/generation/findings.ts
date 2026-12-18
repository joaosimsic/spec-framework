import { SecretRedactor } from "../ai/redaction"
import type {
  IrBehaviorContract,
  IrFinding,
  IrFindingComparative,
  IrFindingEvidence,
} from "../analysis"
import type { ConceptualArchitecture } from "../architecture"
import { GeneratedSpecIdentity, type GeneratedFinding } from "../spec"
import { GeneratedBoundaryFactory } from "./boundaries"
import type { GeneratedLineageIdentities } from "./lineage"

export interface GeneratedFindingContext {
  architecture: ConceptualArchitecture
  boundaries: Parameters<typeof GeneratedBoundaryFactory.identities>[0]
  lineage: GeneratedLineageIdentities
  behaviors: IrBehaviorContract[]
  knownIds: Set<string>
}

export class GeneratedFindingFactory {
  static build(findings: IrFinding[], context: GeneratedFindingContext): GeneratedFinding[] {
    const mapRef = this.refMapper(context)
    const values: GeneratedFinding[] = []
    for (const finding of findings) {
      const value = this.finding(finding, mapRef, context.knownIds)
      if (value !== null) values.push(value)
    }

    return [...new Map(values.map((finding) => [finding.id, finding])).values()].sort(
      (left, right) => left.id.localeCompare(right.id),
    )
  }

  private static refMapper(
    context: GeneratedFindingContext,
  ): (ref: string | null) => string | null {
    const boundaryIds = GeneratedBoundaryFactory.identities(
      context.boundaries,
      context.architecture,
    )
    const behaviorIds = new Map(
      context.behaviors.map((behavior) => [
        behavior.id,
        GeneratedSpecIdentity.behaviorContract(behavior.id),
      ]),
    )
    return (ref) => {
      if (ref === null) return null
      if (boundaryIds.endpointIds.has(ref)) return boundaryIds.endpointIds.get(ref) ?? ref
      if (boundaryIds.crossingIds.has(ref)) return boundaryIds.crossingIds.get(ref) ?? ref
      if (context.lineage.nodeIds.has(ref)) return context.lineage.nodeIds.get(ref) ?? ref
      if (context.lineage.pathIds.has(ref)) return context.lineage.pathIds.get(ref) ?? ref
      if (behaviorIds.has(ref)) return behaviorIds.get(ref) ?? ref
      return ref
    }
  }

  private static finding(
    finding: IrFinding,
    mapRef: (ref: string | null) => string | null,
    knownIds: Set<string>,
  ): GeneratedFinding | null {
    const scope = {
      entry_point_id: mapRef(finding.scope.entry_point_id),
      component_id: mapRef(finding.scope.component_id),
      symbol_id: mapRef(finding.scope.symbol_id),
      lineage_path_id: mapRef(finding.scope.lineage_path_id),
      scenario_id: finding.scope.scenario_id,
      session_id: finding.scope.session_id,
    }
    if (
      [scope.entry_point_id, scope.component_id, scope.symbol_id, scope.lineage_path_id].some(
        (id) => id !== null && !knownIds.has(id),
      )
    ) {
      return null
    }
    const affectedIds = finding.affected_ids
      .map((id) => mapRef(id) ?? id)
      .filter((id): id is string => id !== null)
      .sort()
    if (affectedIds.length === 0 || affectedIds.some((id) => !knownIds.has(id))) return null
    const evidence = finding.evidence
      .map((item) => this.evidence(item, mapRef, knownIds))
      .filter((item): item is IrFindingEvidence => item !== null)
    if (evidence.length === 0) return null
    const comparative = this.comparative(finding.comparative, mapRef, knownIds)
    const base = {
      rule_id: finding.rule_id,
      category: finding.category,
      family: finding.family,
      title: SecretRedactor.redactText(finding.title),
      severity: finding.severity,
      scope,
      affected_ids: affectedIds,
      evidence,
      explanation: SecretRedactor.redactText(finding.explanation),
      recommendation: SecretRedactor.redactText(finding.recommendation),
      confidence: finding.confidence,
      unknowns: [
        ...new Set(finding.unknowns.map((unknown) => SecretRedactor.redactText(unknown))),
      ].sort(),
      comparative,
    }
    if (finding.family === "ai_hypothesis") {
      const provider = finding.provider ?? ""
      const model = finding.model ?? ""
      const promptVersion = finding.prompt_version ?? ""
      if (provider === "" || model === "" || promptVersion === "") return null

      return {
        ...base,
        id: GeneratedSpecIdentity.reviewHypothesis(
          finding.rule_id,
          finding.category,
          scope,
          affectedIds,
          provider,
          model,
          promptVersion,
        ),
        family: "ai_hypothesis",
        provider,
        model,
        prompt_version: promptVersion,
        input_hashes: [...new Set(finding.input_hashes ?? [])].sort(),
      }
    }

    return {
      ...base,
      id: GeneratedSpecIdentity.finding(finding.rule_id, finding.category, scope, affectedIds),
      family: "deterministic",
    }
  }

  private static evidence(
    item: IrFindingEvidence,
    mapRef: (ref: string | null) => string | null,
    knownIds: Set<string>,
  ): IrFindingEvidence | null {
    const mapped = mapRef(item.ref)
    const ref = mapped !== null && knownIds.has(mapped) ? mapped : null
    const anchor = item.anchor === null ? null : { ...item.anchor }
    if (ref === null && anchor === null) return null

    return { ref, anchor, note: SecretRedactor.redactText(item.note) }
  }

  private static comparative(
    comparative: IrFindingComparative | null,
    mapRef: (ref: string | null) => string | null,
    knownIds: Set<string>,
  ): IrFindingComparative | null {
    if (comparative === null) return null

    return {
      ...comparative,
      evidence_delta: comparative.evidence_delta.flatMap((delta) => {
        const evidence = this.evidence(delta.evidence, mapRef, knownIds)
        return evidence === null ? [] : [{ ...delta, evidence }]
      }),
    }
  }
}
