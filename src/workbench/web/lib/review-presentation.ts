import { EvidenceLabels } from "../../../evidence"
import type { GapFinding } from "../../../gap"
import type {
  WorkbenchDesignProposal,
  WorkbenchFinding,
  WorkbenchSystemNode,
  WorkbenchTargetDesign,
} from "../../types"
import { HumanLabel } from "./human-label"
import type {
  FindingEvidenceRow,
  GapCard,
  GapDetail,
  ReviewQueue,
  ReviewRow,
  TargetDesignElement,
} from "./review-types"

export class ReviewPresentation {
  static rows(
    queue: ReviewQueue,
    nodes: WorkbenchSystemNode[],
    design: WorkbenchTargetDesign,
  ): ReviewRow[] {
    const byId = new Map(nodes.map((node) => [node.id, node] as const))
    const targets = new Map(design.elements.map((element) => [element.id, element] as const))

    return [
      ...queue.proposals.map((proposal) => ({
        selection: { kind: "proposal" as const, id: proposal.id },
        title: ReviewPresentation.proposalTitle(proposal),
        subtitle: "Target design change",
      })),
      ...queue.gaps.map((gap) => {
        const detail = ReviewPresentation.gapDetail(gap, byId, targets)
        return {
          selection: { kind: "gap" as const, id: gap.id },
          title: detail.title,
          subtitle: detail.subtitle,
        }
      }),
      ...queue.findings.map((finding) => {
        const capture = finding.capture
        const evidenceLabel = EvidenceLabels.display(
          EvidenceLabels.forFinding(finding.family, finding.confidence),
        )
        const subtitle =
          capture === undefined
            ? `${evidenceLabel} · ${finding.severity}${ReviewPresentation.locationSuffix(finding)}`
            : `${EvidenceLabels.display(EvidenceLabels.forObservation())} capture · ${capture.scenario_name} · ${finding.severity}`
        return {
          selection: { kind: "finding" as const, id: finding.id },
          title: finding.title,
          subtitle,
        }
      }),
    ]
  }

  static findingEvidence(finding: WorkbenchFinding): FindingEvidenceRow[] {
    return finding.evidence.map((item) => {
      const location = item.anchor === null ? null : `${item.anchor.file}:${item.anchor.line}`
      const parts = [location, item.ref, item.note].filter(
        (part): part is string => part !== null && part.trim() !== "",
      )
      return {
        location,
        reference: item.ref,
        note: item.note,
        detail: [...new Set(parts)].join(" — "),
      }
    })
  }

  static findingPrimaryEvidence(finding: WorkbenchFinding): FindingEvidenceRow[] {
    return finding.evidence.flatMap((item) => {
      const location = item.anchor === null ? null : `${item.anchor.file}:${item.anchor.line}`
      const note = item.note.trim() === "" ? "" : item.note
      if (location === null && note === "") return []
      const detail =
        location !== null && note !== "" && note !== location
          ? `${location} — ${note}`
          : (location ?? note)

      return [{ location, reference: null, note: item.note, detail }]
    })
  }

  static findingUnknowns(finding: WorkbenchFinding): string[] {
    return finding.unknowns.map(HumanLabel.unknown)
  }

  static findingEvidenceNotes(finding: WorkbenchFinding): string[] {
    const notes = finding.evidence.map((item) => item.note).filter((note) => note.trim() !== "")
    return [...new Set(notes)]
  }

  static proposalTitle(proposal: WorkbenchDesignProposal): string {
    const title = proposal.title?.trim() ?? ""
    if (title !== "") return title

    return ReviewPresentation.describeOperation(proposal)
  }

  static describeOperation(proposal: WorkbenchDesignProposal): string {
    switch (proposal.operation.kind) {
      case "add_element":
        return `Add ${proposal.operation.element.name} component`
      case "update_element":
        return `Update ${proposal.operation.element.name} responsibility`
      case "remove_element":
        return "Remove design element"
      case "add_relation":
        return "Add design relation"
      case "update_relation":
        return "Update design relation"
      case "remove_relation":
        return "Remove design relation"
    }
  }

  static gapDetail(
    gap: GapFinding,
    nodes: Map<string, WorkbenchSystemNode>,
    targets: Map<string, TargetDesignElement>,
  ): GapDetail {
    const derived = gap.derived_element_id === null ? null : nodes.get(gap.derived_element_id)
    const target = gap.target_element_id === null ? null : targets.get(gap.target_element_id)

    switch (gap.kind) {
      case "unimplemented_target": {
        const name = target?.name ?? "A designed element"
        return {
          title: `${name} has no implementation`,
          subtitle: "Designed but not built · element",
          statement: gap.statement,
          guidance: "Build it, or remove it from the design.",
          derived: null,
          target:
            target === null || target === undefined ? null : ReviewPresentation.targetCard(target),
          derivedElementId: null,
        }
      }
      case "unplanned_behavior": {
        const name =
          derived === null || derived === undefined
            ? "A code element"
            : HumanLabel.of(derived.label)
        return {
          title: `${name} has no target element`,
          subtitle: `Built but not designed · ${derived?.kind_label.toLowerCase() ?? "element"}`,
          statement: gap.statement,
          guidance: "Add it to the design, or remove it from the code.",
          derived:
            derived === null || derived === undefined
              ? null
              : ReviewPresentation.derivedCard(derived, nodes),
          target: null,
          derivedElementId: gap.derived_element_id,
        }
      }
      case "unplanned_connection": {
        const source =
          derived === null || derived === undefined
            ? "A code element"
            : HumanLabel.of(derived.label)
        const destination = target?.name ?? "another component"
        return {
          title: `${source} lacks a designed connection to ${destination}`,
          subtitle: "Missing connection · relation",
          statement: gap.statement,
          guidance: "Decide whether the design needs this connection.",
          derived:
            derived === null || derived === undefined
              ? null
              : ReviewPresentation.derivedCard(derived, nodes),
          target:
            target === null || target === undefined ? null : ReviewPresentation.targetCard(target),
          derivedElementId: gap.derived_element_id,
        }
      }
    }
  }

  private static derivedCard(
    node: WorkbenchSystemNode,
    nodes: Map<string, WorkbenchSystemNode>,
  ): GapCard {
    const parent = node.parent_id === null ? null : nodes.get(node.parent_id)
    const summary =
      parent === undefined || parent === null
        ? (node.summary ?? `${node.kind_label} in the code architecture.`)
        : `${node.kind_label} under ${HumanLabel.of(parent.label)}.`

    return {
      label: HumanLabel.of(node.label),
      summary,
      path: node.file_path ?? "No mapped file",
    }
  }

  private static targetCard(element: TargetDesignElement): GapCard {
    return {
      label: element.name,
      summary: element.responsibility,
      path: "design/architecture.json",
    }
  }

  private static locationSuffix(finding: WorkbenchFinding): string {
    const evidence = finding.evidence[0]
    if (evidence === undefined) return ""
    if (evidence.anchor !== null) return ` · ${evidence.anchor.file}`

    return ""
  }
}
