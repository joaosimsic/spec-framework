import type { GeneratedConfidence } from "./types"

export const GENERATED_BOUNDARY_ENDPOINT_KINDS = [
  "storage",
  "network",
  "platform",
  "process",
  "configuration",
  "stream",
  "unknown",
] as const

export type GeneratedBoundaryEndpointKind = (typeof GENERATED_BOUNDARY_ENDPOINT_KINDS)[number]

export const GENERATED_BOUNDARY_CHANNELS = [
  "database",
  "filesystem",
  "http",
  "https",
  "environment",
  "queue",
  "cli",
  "stdin",
  "stdout",
  "stderr",
  "process",
  "library",
  "unknown",
] as const

export type GeneratedBoundaryChannel = (typeof GENERATED_BOUNDARY_CHANNELS)[number]

export const GENERATED_BOUNDARY_TARGET_STATUSES = ["resolved", "unresolved", "ambiguous"] as const

export type GeneratedBoundaryTargetStatus = (typeof GENERATED_BOUNDARY_TARGET_STATUSES)[number]

export const GENERATED_BOUNDARY_TARGET_REASONS = [
  "dynamic",
  "unknown-source",
  "ambiguous-target",
  "not-observed",
  "redacted",
] as const

export type GeneratedBoundaryTargetReason = (typeof GENERATED_BOUNDARY_TARGET_REASONS)[number]

export const GENERATED_BOUNDARY_ROLES = ["source", "sink"] as const
export type GeneratedBoundaryRole = (typeof GENERATED_BOUNDARY_ROLES)[number]
export const GENERATED_BOUNDARY_DIRECTIONS = ["in", "out"] as const
export type GeneratedBoundaryDirection = (typeof GENERATED_BOUNDARY_DIRECTIONS)[number]
export const GENERATED_BOUNDARY_OPERATIONS = [
  "read",
  "write",
  "send",
  "receive",
  "exec",
  "return",
] as const
export type GeneratedBoundaryOperation = (typeof GENERATED_BOUNDARY_OPERATIONS)[number]
export const GENERATED_BOUNDARY_RESOLUTIONS = ["resolved", "unresolved", "ambiguous"] as const
export type GeneratedBoundaryResolution = (typeof GENERATED_BOUNDARY_RESOLUTIONS)[number]
export const GENERATED_BOUNDARY_BASES = ["static-inferred", "observed"] as const
export type GeneratedBoundaryBasis = (typeof GENERATED_BOUNDARY_BASES)[number]

export interface GeneratedBoundaryTarget {
  status: GeneratedBoundaryTargetStatus
  identity: string | null
  reason: GeneratedBoundaryTargetReason | null
}

export interface GeneratedBoundaryEndpoint {
  id: string
  kind: GeneratedBoundaryEndpointKind
  channel: GeneratedBoundaryChannel
  target: GeneratedBoundaryTarget
  roles: GeneratedBoundaryRole[]
  label: string
  evidence: string[]
  confidence: GeneratedConfidence
  unknowns: string[]
}

export interface GeneratedBoundaryOwner {
  component_id: string | null
  symbol_id: string | null
  interface_id: string | null
}

export interface GeneratedBoundaryCrossing {
  id: string
  endpoint_id: string
  role: GeneratedBoundaryRole
  direction: GeneratedBoundaryDirection
  owner: GeneratedBoundaryOwner
  operation: GeneratedBoundaryOperation
  resolution: GeneratedBoundaryResolution
  basis: GeneratedBoundaryBasis
  evidence: string[]
  confidence: GeneratedConfidence
  unknowns: string[]
}

export interface GeneratedBoundaries {
  endpoints: GeneratedBoundaryEndpoint[]
  crossings: GeneratedBoundaryCrossing[]
}
