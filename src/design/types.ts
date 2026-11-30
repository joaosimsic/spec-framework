export const TARGET_DESIGN_VERSION = 1
export const DESIGN_PROPOSAL_VERSION = 1

export const TARGET_ELEMENT_KINDS = [
  "system",
  "component",
  "interface",
  "data_store",
  "external_system",
] as const

export type TargetElementKind = (typeof TARGET_ELEMENT_KINDS)[number]

export const TARGET_RELATION_KINDS = ["uses", "owns", "reads", "writes", "sends"] as const

export type TargetRelationKind = (typeof TARGET_RELATION_KINDS)[number]

export interface TargetElement {
  id: string
  name: string
  kind: TargetElementKind
  parent_id: string | null
  responsibility: string
  notes: string
  anchors: string[]
}

export interface TargetRelation {
  id: string
  source_id: string
  target_id: string
  kind: TargetRelationKind
  note: string
}

export interface TargetDesign {
  version: number
  name: string
  elements: TargetElement[]
  relations: TargetRelation[]
}

export type DesignOperation =
  | { kind: "add_element"; element: TargetElement }
  | { kind: "update_element"; element_id: string; element: TargetElement }
  | { kind: "remove_element"; element_id: string }
  | { kind: "add_relation"; relation: TargetRelation }
  | { kind: "update_relation"; relation_id: string; relation: TargetRelation }
  | { kind: "remove_relation"; relation_id: string }

export type DesignProposalStatus = "pending" | "accepted" | "rejected"

export interface DesignProposal {
  id: string
  title?: string
  operation: DesignOperation
  rationale: string
  status: DesignProposalStatus
  created_at: string
  decided_at: string | null
}

export interface DesignProposalFile {
  version: number
  proposals: DesignProposal[]
}

export interface DesignProposalPreview {
  path: string
  proposal: DesignProposal
  before: TargetDesign
  after: TargetDesign
}

export function emptyTargetDesign(name: string): TargetDesign {
  return { version: TARGET_DESIGN_VERSION, name, elements: [], relations: [] }
}
