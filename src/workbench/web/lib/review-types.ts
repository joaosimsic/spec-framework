import type { GapFinding } from "../../../gap"
import type { WorkbenchDesignProposal, WorkbenchFinding, WorkbenchTargetDesign } from "../../types"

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

export interface FindingEvidenceRow {
  location: string | null
  reference: string | null
  note: string
  detail: string
}

export interface ProposalChange {
  action: "ADD" | "UPDATE" | "REMOVE"
  kind: string
  label: string
  detail: string
  reference: string | null
}

export type TargetDesignElement = WorkbenchTargetDesign["elements"][number]
