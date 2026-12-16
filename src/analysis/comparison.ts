import type { IrElement, IrEntryPoint, IrFlow, IrRelationship } from "./ir"
import type {
  GeneratedBoundaries,
  GeneratedCoverage,
  GeneratedFinding,
  GeneratedFindingEvidence,
  GeneratedFindingEvidenceDelta,
  GeneratedLineage,
} from "../spec"

export interface SnapshotData {
  id: string
  commit: string
  elements: IrElement[]
  relationships: IrRelationship[]
  flows: IrFlow[]
  findings: GeneratedFinding[]
  entryPoints: IrEntryPoint[]
  coverage: GeneratedCoverage
  boundaries: GeneratedBoundaries
  lineage: GeneratedLineage
}

export interface ComparisonChangeSet {
  added: string[]
  removed: string[]
  changed: string[]
}

export interface SnapshotComparison {
  from: string
  to: string
  elements: ComparisonChangeSet
  relationships: {
    added: string[]
    removed: string[]
  }
  flows: {
    added: string[]
    removed: string[]
    changed: string[]
  }
  findings: {
    added: string[]
    resolved: string[]
    changed: string[]
    persisted: string[]
    comparative: GeneratedFinding[]
  }
  boundaries: {
    endpoints: ComparisonChangeSet
    crossings: ComparisonChangeSet
  }
  lineage: {
    paths: ComparisonChangeSet
  }
  entryPoints: {
    added: string[]
    removed: string[]
  }
  coverage: {
    newlyMapped: string[]
    newlyUnmapped: string[]
    newlyStale: string[]
  }
}

export class SnapshotComparator {
  static compare(from: SnapshotData, to: SnapshotData): SnapshotComparison {
    const fromElements = new Map(from.elements.map((element) => [element.id, element]))
    const toElements = new Map(to.elements.map((element) => [element.id, element]))
    const fromRelationships = new Set(from.relationships.map((relationship) => relationship.id))
    const toRelationships = new Set(to.relationships.map((relationship) => relationship.id))
    const fromFlows = new Map(from.flows.map((flow) => [flow.id, flow]))
    const toFlows = new Map(to.flows.map((flow) => [flow.id, flow]))
    const fromEntries = new Set(from.entryPoints.map((entry) => entry.id))
    const toEntries = new Set(to.entryPoints.map((entry) => entry.id))
    const findings = this.findings(from, to)

    return {
      from: from.id,
      to: to.id,
      elements: {
        added: [...toElements.keys()].filter((id) => !fromElements.has(id)).sort(),
        removed: [...fromElements.keys()].filter((id) => !toElements.has(id)).sort(),
        changed: [...toElements.keys()]
          .filter((id) => {
            const before = fromElements.get(id)
            const after = toElements.get(id)
            return before !== undefined && after !== undefined && this.elementChanged(before, after)
          })
          .sort(),
      },
      relationships: {
        added: [...toRelationships].filter((id) => !fromRelationships.has(id)).sort(),
        removed: [...fromRelationships].filter((id) => !toRelationships.has(id)).sort(),
      },
      flows: {
        added: [...toFlows.keys()].filter((id) => !fromFlows.has(id)).sort(),
        removed: [...fromFlows.keys()].filter((id) => !toFlows.has(id)).sort(),
        changed: [...toFlows.keys()]
          .filter((id) => {
            const before = fromFlows.get(id)
            const after = toFlows.get(id)
            if (before === undefined || after === undefined) return false
            return (
              JSON.stringify(before.steps.map((step) => step.nodeId)) !==
              JSON.stringify(after.steps.map((step) => step.nodeId))
            )
          })
          .sort(),
      },
      findings,
      boundaries: {
        endpoints: this.changeSet(from.boundaries.endpoints, to.boundaries.endpoints),
        crossings: this.changeSet(from.boundaries.crossings, to.boundaries.crossings),
      },
      lineage: {
        paths: this.changeSet(from.lineage.paths, to.lineage.paths),
      },
      entryPoints: {
        added: [...toEntries].filter((id) => !fromEntries.has(id)).sort(),
        removed: [...fromEntries].filter((id) => !toEntries.has(id)).sort(),
      },
      coverage: {
        newlyMapped: to.coverage.mapped.filter((id) => !from.coverage.mapped.includes(id)).sort(),
        newlyUnmapped: to.coverage.unmapped
          .filter((id) => !from.coverage.unmapped.includes(id))
          .sort(),
        newlyStale: to.coverage.stale.filter((id) => !from.coverage.stale.includes(id)).sort(),
      },
    }
  }

  private static changeSet<T extends { id: string }>(from: T[], to: T[]): ComparisonChangeSet {
    const before = new Map(from.map((item) => [item.id, item]))
    const after = new Map(to.map((item) => [item.id, item]))
    return {
      added: [...after.keys()].filter((id) => !before.has(id)).sort(),
      removed: [...before.keys()].filter((id) => !after.has(id)).sort(),
      changed: [...after.keys()]
        .filter((id) => {
          const left = before.get(id)
          const right = after.get(id)
          return (
            left !== undefined &&
            right !== undefined &&
            JSON.stringify(left) !== JSON.stringify(right)
          )
        })
        .sort(),
    }
  }

  private static findings(from: SnapshotData, to: SnapshotData): SnapshotComparison["findings"] {
    const before = new Map(from.findings.map((finding) => [finding.id, finding]))
    const after = new Map(to.findings.map((finding) => [finding.id, finding]))
    const added: string[] = []
    const resolved: string[] = []
    const changed: string[] = []
    const persisted: string[] = []
    const comparative: GeneratedFinding[] = []
    for (const finding of to.findings) {
      const base = before.get(finding.id)
      if (base === undefined) {
        added.push(finding.id)
        comparative.push({
          ...finding,
          comparative: {
            base_snapshot_id: from.id,
            base_finding_id: finding.id,
            change: "new",
            evidence_delta: [],
          },
        })
        continue
      }
      const delta = this.evidenceDelta(base.evidence, finding.evidence)
      if (!this.sameFinding(base, finding) || delta.length > 0) {
        changed.push(finding.id)
        comparative.push({
          ...finding,
          comparative: {
            base_snapshot_id: from.id,
            base_finding_id: base.id,
            change: "changed",
            evidence_delta: delta,
          },
        })
        continue
      }
      persisted.push(finding.id)
      comparative.push({
        ...finding,
        comparative: {
          base_snapshot_id: from.id,
          base_finding_id: base.id,
          change: "persisted",
          evidence_delta: [],
        },
      })
    }
    for (const finding of from.findings) {
      if (after.has(finding.id)) continue
      resolved.push(finding.id)
      comparative.push({
        ...finding,
        comparative: {
          base_snapshot_id: from.id,
          base_finding_id: finding.id,
          change: "resolved",
          evidence_delta: finding.evidence.map((evidence) => ({
            change: "removed" as const,
            evidence,
          })),
        },
      })
    }

    return {
      added: added.sort(),
      resolved: resolved.sort(),
      changed: changed.sort(),
      persisted: persisted.sort(),
      comparative: comparative.sort((left, right) => left.id.localeCompare(right.id)),
    }
  }

  private static sameFinding(left: GeneratedFinding, right: GeneratedFinding): boolean {
    return (
      JSON.stringify({ ...left, comparative: null, evidence: [] }) ===
      JSON.stringify({ ...right, comparative: null, evidence: [] })
    )
  }

  private static evidenceDelta(
    before: GeneratedFindingEvidence[],
    after: GeneratedFindingEvidence[],
  ): GeneratedFindingEvidenceDelta[] {
    const left = new Map(before.map((item) => [this.evidenceKey(item), item]))
    const right = new Map(after.map((item) => [this.evidenceKey(item), item]))
    const delta: GeneratedFindingEvidenceDelta[] = []
    for (const [key, item] of right) {
      if (!left.has(key)) delta.push({ change: "added", evidence: item })
    }
    for (const [key, item] of left) {
      if (!right.has(key)) delta.push({ change: "removed", evidence: item })
    }

    return delta.sort((a, b) =>
      `${a.change}\u0000${this.evidenceKey(a.evidence)}`.localeCompare(
        `${b.change}\u0000${this.evidenceKey(b.evidence)}`,
      ),
    )
  }

  private static evidenceKey(item: GeneratedFindingEvidence): string {
    return [
      item.ref ?? "",
      item.anchor?.file ?? "",
      String(item.anchor?.line ?? 0),
      item.note,
    ].join("\u0000")
  }

  private static elementChanged(before: IrElement, after: IrElement): boolean {
    return (
      before.type !== after.type ||
      before.signature !== after.signature ||
      before.visibility !== after.visibility ||
      before.exported !== after.exported ||
      before.parentId !== after.parentId ||
      JSON.stringify(before.dataAccess) !== JSON.stringify(after.dataAccess)
    )
  }
}
