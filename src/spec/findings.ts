import {
  IR_FINDING_CATEGORIES,
  IR_FINDING_CHANGES,
  IR_FINDING_FAMILIES,
  IR_FINDING_SEVERITIES,
} from "../analysis/finding-types"
import type {
  IrFinding,
  IrFindingCategory,
  IrFindingChange,
  IrFindingComparative,
  IrFindingEvidence,
  IrFindingEvidenceAnchor,
  IrFindingEvidenceDelta,
  IrFindingFamily,
  IrFindingScope,
  IrFindingSeverity,
} from "../analysis/finding-types"

export const GENERATED_FINDING_CATEGORIES = IR_FINDING_CATEGORIES
export type GeneratedFindingCategory = IrFindingCategory

export const GENERATED_FINDING_FAMILIES = IR_FINDING_FAMILIES
export type GeneratedFindingFamily = IrFindingFamily

export const GENERATED_FINDING_CHANGES = IR_FINDING_CHANGES
export type GeneratedFindingChange = IrFindingChange

export const GENERATED_FINDING_SEVERITIES = IR_FINDING_SEVERITIES
export type GeneratedFindingSeverity = IrFindingSeverity

export type GeneratedFinding = IrFinding
export type GeneratedFindingScope = IrFindingScope
export type GeneratedFindingEvidence = IrFindingEvidence
export type GeneratedFindingEvidenceAnchor = IrFindingEvidenceAnchor
export type GeneratedFindingEvidenceDelta = IrFindingEvidenceDelta
export type GeneratedFindingComparative = IrFindingComparative
