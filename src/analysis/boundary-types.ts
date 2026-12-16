import type { IrConfidence } from "./ir"

export type IrBoundaryEndpointKind =
  "storage" | "network" | "platform" | "process" | "configuration" | "stream" | "unknown"

export type IrBoundaryChannel =
  | "database"
  | "filesystem"
  | "http"
  | "https"
  | "environment"
  | "queue"
  | "cli"
  | "stdin"
  | "stdout"
  | "stderr"
  | "process"
  | "library"
  | "unknown"

export type IrBoundaryTargetStatus = "resolved" | "unresolved" | "ambiguous"

export type IrBoundaryTargetReason =
  "dynamic" | "unknown-source" | "ambiguous-target" | "not-observed" | "redacted"

export type IrBoundaryRole = "source" | "sink"
export type IrBoundaryDirection = "in" | "out"
export type IrBoundaryOperation = "read" | "write" | "send" | "receive" | "exec" | "return"
export type IrBoundaryBasis = "static-inferred" | "observed"
export type IrBoundaryResolution = "resolved" | "unresolved" | "ambiguous"

export interface IrBoundaryTarget {
  status: IrBoundaryTargetStatus
  identity: string | null
  reason: IrBoundaryTargetReason | null
}

export interface IrBoundaryEndpoint {
  id: string
  kind: IrBoundaryEndpointKind
  channel: IrBoundaryChannel
  target: IrBoundaryTarget
  roles: IrBoundaryRole[]
  label: string
  evidence: string[]
  confidence: IrConfidence
  unknowns: string[]
  expressionFingerprint: string | null
}

export interface IrBoundaryOwner {
  implementationId: string
  symbolId: string | null
}

export interface IrBoundaryCrossing {
  id: string
  endpointId: string
  role: IrBoundaryRole
  direction: IrBoundaryDirection
  owner: IrBoundaryOwner
  operation: IrBoundaryOperation
  resolution: IrBoundaryResolution
  basis: IrBoundaryBasis
  evidence: string[]
  confidence: IrConfidence
  unknowns: string[]
  source: string
  provenance: string
  line: number
  expressionFingerprint: string
}

export interface IrBoundaries {
  endpoints: IrBoundaryEndpoint[]
  crossings: IrBoundaryCrossing[]
}
