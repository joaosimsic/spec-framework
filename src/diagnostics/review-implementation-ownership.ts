import { FindingScopeFactory, type IrFinding, type IrFindingEvidence } from "../analysis"
import { OwnershipSignalEvidence } from "./review-ownership-evidence"
import type { OwnershipSignalInput } from "./review-ownership-types"

type CoverageOwnershipKind = "unassigned" | "ambiguous" | "entry"

interface CoverageOwnershipTarget {
  kind: CoverageOwnershipKind
  identifier: string
}

interface CoverageFindingDescription {
  identifier: string
  anchor: IrFindingEvidence["anchor"]
  label: string
  note: string
  subject: string
  confidence: IrFinding["confidence"]
  unknown: string
}

export class ImplementationOwnershipSignal {
  run(input: OwnershipSignalInput): IrFinding[] {
    const coverage = input.coverage
    if (coverage === undefined) return []
    const evidence = new OwnershipSignalEvidence(input)
    const covered = this.behaviorCoveredIdentifiers(input, evidence)
    const targets: CoverageOwnershipTarget[] = [
      ...coverage.unassigned
        .filter((identifier) => !covered.has(identifier))
        .map((identifier) => ({ kind: "unassigned" as const, identifier })),
      ...coverage.ambiguous.map((identifier) => ({ kind: "ambiguous" as const, identifier })),
      ...coverage.behavior_without_implementation.map((identifier) => ({
        kind: "entry" as const,
        identifier,
      })),
    ]
    return targets
      .map((target) => this.finding(target, evidence))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private behaviorCoveredIdentifiers(
    input: OwnershipSignalInput,
    evidence: OwnershipSignalEvidence,
  ): Set<string> {
    const covered = new Set<string>()
    if (!evidence.hasOwnershipDomain()) return covered
    for (const behavior of input.behaviors ?? []) {
      if (behavior.tests.length > 0) continue
      if (!evidence.isUnowned(behavior)) continue
      covered.add(behavior.symbolId)
      if (behavior.ownerId !== null) covered.add(behavior.ownerId)
    }
    return covered
  }

  private finding(target: CoverageOwnershipTarget, evidence: OwnershipSignalEvidence): IrFinding {
    switch (target.kind) {
      case "unassigned":
        return this.unassignedFinding(target.identifier, evidence)
      case "ambiguous":
        return this.ambiguousFinding(target.identifier, evidence)
      case "entry":
        return this.entryFinding(target.identifier, evidence)
      default: {
        const exhaustive: never = target.kind
        return exhaustive
      }
    }
  }

  private unassignedFinding(identifier: string, evidence: OwnershipSignalEvidence): IrFinding {
    return this.coverageFinding(evidence, {
      identifier,
      anchor: evidence.implementationAnchor(identifier),
      label: evidence.label(identifier),
      note: "no derived component mapping",
      subject: "Unassigned implementation ownership",
      confidence: "inferred",
      unknown:
        "Unassigned implementation ownership is generated coverage evidence and may reflect support files or incomplete analysis coverage rather than a confirmed ownership defect.",
    })
  }

  private ambiguousFinding(identifier: string, evidence: OwnershipSignalEvidence): IrFinding {
    return this.coverageFinding(evidence, {
      identifier,
      anchor: evidence.implementationAnchor(identifier),
      label: evidence.label(identifier),
      note: "ambiguous derived component ownership",
      subject: "Ambiguous implementation ownership",
      confidence: "ambiguous",
      unknown:
        "Ambiguous implementation ownership is generated coverage evidence and may reflect shared behavior or ownership ties between anchor groups.",
    })
  }

  private entryFinding(identifier: string, evidence: OwnershipSignalEvidence): IrFinding {
    return this.coverageFinding(evidence, {
      identifier,
      anchor: evidence.entryAnchor(identifier),
      label: evidence.entryLabel(identifier),
      note: "entry point has no derived implementation ownership",
      subject: "Unowned entry point",
      confidence: "unknown",
      unknown:
        "Entry points without implementation ownership may come from configured or unsupported paths and do not prove a runtime ownership defect.",
    })
  }

  private coverageFinding(
    evidence: OwnershipSignalEvidence,
    description: CoverageFindingDescription,
  ): IrFinding {
    return evidence.finding({
      ruleId: "REV-022",
      title: "Unclear implementation ownership",
      scope: FindingScopeFactory.forAffected([description.identifier]),
      affected: [description.identifier],
      evidence: [
        { ref: description.identifier, anchor: description.anchor, note: description.note },
      ],
      explanation: `${description.subject}: ${description.label}.`,
      recommendation:
        "Assign the implementation or entry point to an owned capability component, or exclude intentionally unowned support code from the analyzed scope.",
      confidence: description.confidence,
      unknowns: [
        description.unknown,
        "Component ownership is derived from generated mappings and does not prove intended human ownership.",
      ],
    })
  }
}
