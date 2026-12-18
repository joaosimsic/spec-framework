import { EvidenceLabels } from "../../../evidence"
import type { WorkbenchSnapshotComparison, WorkbenchSnapshotSummary } from "../../types"

export type ComparisonFinding = WorkbenchSnapshotComparison["findings"]["comparative"][number]
export type ComparisonChange = NonNullable<ComparisonFinding["comparative"]>["change"]

export interface ComparisonEvidenceLine {
  change: "added" | "removed"
  label: string
  detail: string
  reference: string | null
}

export interface ComparisonFindingRow {
  id: string
  title: string
  change: ComparisonChange
  changeLabel: string
  note: string
  confidence: string
  evidenceLabel: string
  evidence: ComparisonEvidenceLine[]
}

export interface ComparisonImpactRow {
  label: string
  added: number
  removed: number
  changed: number
  ids: { added: string[]; removed: string[]; changed: string[] }
}

export interface ComparisonSummary {
  findings: Record<ComparisonChange, number>
  impact: ComparisonImpactRow[]
  findingChanges: number
  boundaryAndLineageChanges: number
  hasChanges: boolean
}

const CHANGE_LABELS: Record<ComparisonChange, string> = {
  new: "New",
  persisted: "Persisted",
  changed: "Changed",
  resolved: "Resolved",
}

const CHANGE_NOTES: Record<ComparisonChange, string> = {
  new: "Introduced in this snapshot.",
  persisted: "Unchanged from the base snapshot.",
  changed: "Finding details changed.",
  resolved: "No longer present in the current snapshot.",
}

export class ComparisonPresentation {
  static snapshotLabel(snapshot: WorkbenchSnapshotSummary): string {
    const commit = snapshot.commit.trim().slice(0, 7) || "Snapshot"
    return snapshot.dirty ? `${commit} (dirty)` : commit
  }

  static findingRows(comparison: WorkbenchSnapshotComparison): ComparisonFindingRow[] {
    return comparison.findings.comparative.map((finding) => {
      const change = finding.comparative?.change ?? "persisted"
      const evidence = this.evidenceLines(finding)
      const note =
        change === "changed" && evidence.length === 0
          ? "Details changed; evidence is unchanged."
          : CHANGE_NOTES[change]
      return {
        id: finding.id,
        title: finding.title,
        change,
        changeLabel: CHANGE_LABELS[change],
        note,
        confidence: finding.confidence,
        evidenceLabel: EvidenceLabels.display(
          EvidenceLabels.forFinding(finding.family, finding.confidence),
        ),
        evidence,
      }
    })
  }

  static summary(comparison: WorkbenchSnapshotComparison): ComparisonSummary {
    const findings: Record<ComparisonChange, number> = {
      new: comparison.findings.added.length,
      persisted: comparison.findings.persisted.length,
      changed: comparison.findings.changed.length,
      resolved: comparison.findings.resolved.length,
    }
    const impact = [
      this.impactRow("Boundary endpoints", comparison.boundaries.endpoints),
      this.impactRow("Boundary crossings", comparison.boundaries.crossings),
      this.impactRow("Lineage paths", comparison.lineage.paths),
    ]
    const findingChanges = findings.new + findings.changed + findings.resolved
    const boundaryAndLineageChanges = impact.reduce(
      (total, row) => total + row.added + row.removed + row.changed,
      0,
    )
    return {
      findings,
      impact,
      findingChanges,
      boundaryAndLineageChanges,
      hasChanges: findingChanges > 0 || boundaryAndLineageChanges > 0,
    }
  }

  private static impactRow(
    label: string,
    changes: { added: string[]; removed: string[]; changed: string[] },
  ): ComparisonImpactRow {
    return {
      label,
      added: changes.added.length,
      removed: changes.removed.length,
      changed: changes.changed.length,
      ids: {
        added: [...changes.added],
        removed: [...changes.removed],
        changed: [...changes.changed],
      },
    }
  }

  private static evidenceLines(finding: ComparisonFinding): ComparisonEvidenceLine[] {
    const delta = finding.comparative?.evidence_delta ?? []
    return delta.map((item) => ({
      change: item.change,
      label: item.change === "added" ? "Added evidence" : "Removed evidence",
      detail: this.evidenceDetail(item.evidence),
      reference: item.evidence.ref,
    }))
  }

  private static evidenceDetail(
    evidence: NonNullable<ComparisonFinding["comparative"]>["evidence_delta"][number]["evidence"],
  ): string {
    const location =
      evidence.anchor !== null ? `${evidence.anchor.file}:${evidence.anchor.line}` : ""
    if (location === "") return evidence.note
    if (evidence.note === "") return location
    return `${location} — ${evidence.note}`
  }
}
