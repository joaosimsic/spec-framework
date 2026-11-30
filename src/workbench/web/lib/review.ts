import type { GapFinding } from "../../../gap"
import { HumanLabel } from "./human-label"
import type {
  WorkbenchDesignProposal,
  WorkbenchFinding,
  WorkbenchSystemNode,
  WorkbenchTargetDesign,
} from "../../types"

export type ReviewSelection =
  { kind: "proposal"; id: string } | { kind: "gap"; id: string } | { kind: "finding"; id: string }

export interface ReviewQueue {
  proposals: WorkbenchDesignProposal[]
  gaps: GapFinding[]
  findings: WorkbenchFinding[]
}

export interface ReviewRow {
  selection: ReviewSelection
  title: string
  subtitle: string
}

export interface GapCard {
  label: string
  summary: string
  path: string
}

export interface GapDetail {
  title: string
  subtitle: string
  statement: string
  guidance: string
  derived: GapCard | null
  target: GapCard | null
  derivedElementId: string | null
}

export class ReviewQueueModel {
  static build(
    proposals: WorkbenchDesignProposal[],
    gaps: GapFinding[],
    findings: WorkbenchFinding[],
  ): ReviewQueue {
    return {
      proposals: proposals.filter((proposal) => proposal.status === "pending"),
      gaps,
      findings: findings.filter(
        (finding) => finding.status === "open" || finding.status === "needs_investigation",
      ),
    }
  }

  static firstSelection(queue: ReviewQueue): ReviewSelection | null {
    const proposal = queue.proposals[0]
    if (proposal !== undefined) return { kind: "proposal", id: proposal.id }
    const gap = queue.gaps[0]
    if (gap !== undefined) return { kind: "gap", id: gap.id }
    const finding = queue.findings[0]
    if (finding !== undefined) return { kind: "finding", id: finding.id }

    return null
  }

  static resolveSelection(
    queue: ReviewQueue,
    selection: ReviewSelection | null,
  ): ReviewSelection | null {
    if (selection !== null && ReviewQueueModel.find(queue, selection) !== null) return selection

    return ReviewQueueModel.firstSelection(queue)
  }

  static find(
    queue: ReviewQueue,
    selection: ReviewSelection,
  ): WorkbenchDesignProposal | GapFinding | WorkbenchFinding | null {
    switch (selection.kind) {
      case "proposal":
        return queue.proposals.find((proposal) => proposal.id === selection.id) ?? null
      case "gap":
        return queue.gaps.find((gap) => gap.id === selection.id) ?? null
      case "finding":
        return queue.findings.find((finding) => finding.id === selection.id) ?? null
    }
  }
}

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
      ...queue.findings.map((finding) => ({
        selection: { kind: "finding" as const, id: finding.id },
        title: finding.title,
        subtitle: `${finding.family === "deterministic" ? "Deterministic" : "AI-assisted"} · ${finding.severity}${ReviewPresentation.locationSuffix(finding)}`,
      })),
    ]
  }

  static selectionTitle(
    selection: ReviewSelection,
    queue: ReviewQueue,
    nodes: WorkbenchSystemNode[],
    design: WorkbenchTargetDesign,
  ): string {
    switch (selection.kind) {
      case "proposal": {
        const proposal = queue.proposals.find((item) => item.id === selection.id)
        return proposal === undefined ? "Review" : ReviewPresentation.proposalTitle(proposal)
      }
      case "gap": {
        const gap = queue.gaps.find((item) => item.id === selection.id)
        if (gap === undefined) return "Review"
        return ReviewPresentation.gapDetail(
          gap,
          new Map(nodes.map((node) => [node.id, node] as const)),
          new Map(design.elements.map((element) => [element.id, element] as const)),
        ).title
      }
      case "finding":
        return queue.findings.find((item) => item.id === selection.id)?.title ?? "Review"
    }
  }

  private static locationSuffix(finding: WorkbenchFinding): string {
    const evidence = finding.evidence[0]
    if (evidence === undefined) return ""

    return ` · ${evidence.file}`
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
    targets: Map<string, WorkbenchTargetDesign["elements"][number]>,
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

  private static targetCard(element: WorkbenchTargetDesign["elements"][number]): GapCard {
    return {
      label: element.name,
      summary: element.responsibility,
      path: "design/architecture.json",
    }
  }
}
