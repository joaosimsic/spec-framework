import type { WorkbenchDesignProposal, WorkbenchTargetDesign } from "../../types"
import { HumanLabel } from "./human-label"
import type { ProposalChange, TargetDesignElement } from "./review-types"

const KIND_LABELS: Record<string, string> = {
  system: "System",
  component: "Component",
  interface: "Interface",
  data_store: "Data store",
  external_system: "External system",
}

export class ProposalChanges {
  static of(proposal: WorkbenchDesignProposal, design: WorkbenchTargetDesign): ProposalChange[] {
    const designElements = new Map(design.elements.map((element) => [element.id, element] as const))
    switch (proposal.operation.kind) {
      case "add_element":
        return [ProposalChanges.elementChange("ADD", proposal.operation.element)]
      case "update_element":
        return [ProposalChanges.elementChange("UPDATE", proposal.operation.element)]
      case "remove_element":
        return [ProposalChanges.removedElement(proposal.operation.element_id, designElements)]
      case "add_relation": {
        const relation = proposal.operation.relation
        return [
          {
            action: "ADD",
            kind: "Relation",
            label: ProposalChanges.relationLabel(
              relation.source_id,
              relation.kind,
              relation.target_id,
              designElements,
            ),
            detail: relation.note,
            reference: relation.id,
          },
        ]
      }
      case "update_relation": {
        const relation = proposal.operation.relation
        return [
          {
            action: "UPDATE",
            kind: "Relation",
            label: ProposalChanges.relationLabel(
              relation.source_id,
              relation.kind,
              relation.target_id,
              designElements,
            ),
            detail: relation.note,
            reference: proposal.operation.relation_id,
          },
        ]
      }
      case "remove_relation":
        return [
          {
            action: "REMOVE",
            kind: "Relation",
            label: HumanLabel.fromId(proposal.operation.relation_id, "Unknown relation"),
            detail: "Remove this relation from the target design.",
            reference: proposal.operation.relation_id,
          },
        ]
    }
  }

  private static elementChange(
    action: "ADD" | "UPDATE",
    element: TargetDesignElement,
  ): ProposalChange {
    return {
      action,
      kind: KIND_LABELS[element.kind] ?? element.kind.replaceAll("_", " "),
      label: element.name,
      detail: element.responsibility,
      reference: element.id,
    }
  }

  private static removedElement(
    elementId: string,
    designElements: Map<string, TargetDesignElement>,
  ): ProposalChange {
    const element = designElements.get(elementId)

    return {
      action: "REMOVE",
      kind:
        element === undefined
          ? "Element"
          : (KIND_LABELS[element.kind] ?? element.kind.replaceAll("_", " ")),
      label: element?.name ?? HumanLabel.fromId(elementId, "Unknown element"),
      detail: "Remove this element from the target design.",
      reference: elementId,
    }
  }

  private static relationLabel(
    sourceId: string,
    kind: string,
    targetId: string,
    designElements: Map<string, TargetDesignElement>,
  ): string {
    const source =
      designElements.get(sourceId)?.name ?? HumanLabel.fromId(sourceId, "Unknown element")
    const target =
      designElements.get(targetId)?.name ?? HumanLabel.fromId(targetId, "Unknown element")

    return `${source} ${kind.replaceAll("_", " ")} ${target}`
  }
}
