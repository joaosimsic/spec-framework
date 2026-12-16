import { createHash } from "node:crypto"
import type {
  IrBoundaries,
  IrBoundaryResolution,
  IrBoundaryRole,
  IrBoundaryTarget,
} from "./boundary-types"
import type { IrLineage } from "./lineage-types"
import type { IrFinding, IrFindingScope } from "./finding-types"
export type {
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
} from "./finding-types"

export const IR_VERSION = 8

export type IrElementType =
  | "module"
  | "class"
  | "interface"
  | "function"
  | "method"
  | "property"
  | "constant"
  | "type_alias"
  | "enum"

export type IrVisibility = "public" | "protected" | "private" | "internal"
export type IrResolution = "resolved" | "ambiguous" | "unresolved" | "external"
export type IrConfidence = "observed" | "inferred" | "ambiguous" | "unknown"
export type IrRelationshipType =
  | "contains"
  | "imports"
  | "exports"
  | "calls"
  | "references"
  | "inherits"
  | "implements"
  | "reads"
  | "writes"

export type DataChannel =
  | "filesystem"
  | "network"
  | "environment"
  | "database"
  | "queue"
  | "event_stream"
  | "standard_stream"
  | "external"

export interface IrCall {
  target: string | null
  name: string
  state: IrResolution
  confidence: IrConfidence
  provenance: string
}

export interface IrImport {
  specifier: string
  target: string
  external: boolean
  line: number
}

export interface IrInheritance {
  kind: "extends" | "implements"
  target: string | null
  name: string
}

export interface IrDataAccess {
  kind: "read" | "write"
  channel: DataChannel
  source: string
  target?: string
  line: number
}

export interface IrElement {
  id: string
  type: IrElementType
  language: string
  name: string
  qualifiedName: string
  filePath: string
  startLine: number
  endLine: number
  parentId: string | null
  signature: string
  visibility: IrVisibility
  exported: boolean
  references: string[]
  calls: IrCall[]
  imports: IrImport[]
  inheritance: IrInheritance[]
  dataAccess: IrDataAccess[]
  confidence: IrConfidence
  provenance: string
}

export interface IrRelationship {
  id: string
  sourceId: string
  targetId: string
  type: IrRelationshipType
  resolution: IrResolution
  confidence: IrConfidence
  provenance: string
  resolvedBy: string
}

export type IrEntryPointKind =
  "cli" | "http_route" | "application_main" | "library_api" | "event_handler"

export interface IrEntryPoint {
  id: string
  nodeId: string
  kind: IrEntryPointKind
  label: string
  provenance: string
  confidence: IrConfidence
  metadata: Record<string, string>
}

export type FlowEvidence = "static" | "runtime" | "test" | "ai_inferred" | "human_verified"

export interface IrFlowStep {
  nodeId: string
  filePath: string
  line: number
  resolution: IrResolution
  confidence: IrConfidence
  kind: "entry" | "call" | "read" | "write" | "return" | "external" | "unknown"
}

export interface IrFlowAccess {
  nodeId: string
  channel: DataChannel
  source: string
  target?: string
  line: number
}

export interface IrFlowPath {
  id: string
  steps: IrFlowStep[]
}

export interface IrFlow {
  id: string
  entryPointId: string
  steps: IrFlowStep[]
  paths?: IrFlowPath[]
  sources: IrFlowAccess[]
  sinks: IrFlowAccess[]
  returns: string[]
  errors: string[]
  evidence: FlowEvidence
  confidence: IrConfidence
  unknowns: string[]
  limitsReached: string[]
}

export interface IrSourceAnchor {
  filePath: string
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
}

export interface IrParameter {
  name: string
  type: string
  optional: boolean
  rest: boolean
  defaultValue: string | null
}

export interface IrExpression {
  text: string
  anchor: IrSourceAnchor
  fingerprint: string
  redacted: boolean
}

export const IR_BEHAVIOR_NODE_KINDS = [
  "entry",
  "block",
  "statement",
  "declaration",
  "if",
  "switch",
  "loop",
  "break",
  "continue",
  "try",
  "catch",
  "throw",
  "return",
  "await",
  "call",
  "read",
  "write",
  "external",
  "unknown",
  "exit",
] as const

export type IrBehaviorNodeKind = (typeof IR_BEHAVIOR_NODE_KINDS)[number]

export interface IrBehaviorNode {
  id: string
  kind: IrBehaviorNodeKind
  text: IrExpression | null
  anchor: IrSourceAnchor
  calleeId?: string | null
}

export interface IrBehaviorEdge {
  sourceId: string
  targetId: string
  label: string | null
}

export type IrCallableKind =
  "function" | "method" | "constructor" | "getter" | "setter" | "function_expression" | "arrow"

export type IrCallableScope = "production" | "test" | "fixture"

export interface IrCallable {
  id: string
  symbolId: string | null
  ownerId: string | null
  name: string | null
  qualifiedName: string | null
  kind: IrCallableKind
  scope: IrCallableScope
  filePath: string
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
}

export interface IrBehaviorContract {
  id: string
  symbolId: string
  ownerId: string | null
  entryPointIds: string[]
  parameters: IrParameter[]
  returns: IrExpression[]
  throws: IrExpression[]
  sideEffects: IrExpression[]
  dataAccess: IrDataAccess[]
  externalCalls: string[]
  nodes: IrBehaviorNode[]
  edges: IrBehaviorEdge[]
  tests: string[]
  unknowns: string[]
  confidence: IrConfidence
  evidence: IrSourceAnchor[]
}

export interface IrSnapshot {
  version: typeof IR_VERSION
  elements: IrElement[]
  relationships: IrRelationship[]
  entryPoints: IrEntryPoint[]
  findings: IrFinding[]
  callables: IrCallable[]
  behaviors: IrBehaviorContract[]
  boundaries: IrBoundaries
  lineage: IrLineage
}

export class IrIdentity {
  static file(path: string): string {
    return `FILE-${path}`
  }

  static symbol(path: string, qualifiedName: string): string {
    return `SYM-${path}#${qualifiedName}`
  }

  static entry(kind: string, key: string): string {
    return `ENTRY-${kind}-${key}`
  }

  static relationship(source: string, type: string, target: string): string {
    return `REL-${source}->${type}->${target}`
  }

  static finding(
    ruleId: string,
    category: string,
    scope: IrFindingScope,
    affectedIds: string[],
  ): string {
    const material = [
      ruleId,
      category,
      scope.entry_point_id ?? "",
      scope.component_id ?? "",
      scope.symbol_id ?? "",
      scope.lineage_path_id ?? "",
      scope.scenario_id ?? "",
      scope.session_id ?? "",
      ...[...new Set(affectedIds)].sort(),
    ].join("\u0000")
    return `FIND-${ruleId}-${this.shortHash(material)}`
  }

  static reviewHypothesis(
    ruleId: string,
    category: string,
    scope: IrFindingScope,
    affectedIds: string[],
    provider: string,
    model: string,
    promptVersion: string,
  ): string {
    const material = [
      "review",
      ruleId,
      category,
      scope.entry_point_id ?? "",
      scope.component_id ?? "",
      scope.symbol_id ?? "",
      scope.lineage_path_id ?? "",
      scope.scenario_id ?? "",
      scope.session_id ?? "",
      ...[...new Set(affectedIds)].sort(),
      provider,
      model,
      promptVersion,
    ].join("\u0000")
    return `HYP-${this.shortHash(material)}`
  }

  static boundaryEndpoint(
    kind: string,
    channel: string,
    target: IrBoundaryTarget,
    fingerprint: string | null,
  ): string {
    const material =
      target.status === "resolved" && target.identity !== null
        ? [kind, channel, target.status, target.identity]
        : [kind, channel, target.status, target.reason ?? "unknown-source", fingerprint ?? ""]

    return `BND-${this.shortHash(material.join("\u0000"))}`
  }

  static boundaryCrossing(
    endpointId: string,
    role: IrBoundaryRole,
    ownerId: string,
    symbolId: string | null,
    operation: string,
    fingerprint: string,
  ): string {
    return `CROSS-${this.shortHash(
      [endpointId, role, ownerId, symbolId ?? "", operation, fingerprint].join("\u0000"),
    )}`
  }

  static boundaryResolution(target: IrBoundaryTarget): IrBoundaryResolution {
    if (target.status === "resolved") return "resolved"
    if (target.status === "ambiguous") return "ambiguous"

    return "unresolved"
  }

  static lineageNode(kind: string, ref: string | null, label: string): string {
    const material = [kind, ref ?? "", ref === null ? label : ""].join("\u0000")
    return `LN-${this.shortHash(material)}`
  }

  static lineagePath(
    entryPointId: string,
    sourceCrossingId: string,
    sinkCrossingId: string | null,
    nodeRefs: string[],
  ): string {
    return `LIN-${this.shortHash(
      [entryPointId, sourceCrossingId, sinkCrossingId ?? "", ...nodeRefs].join("\u0000"),
    )}`
  }

  private static shortHash(value: string): string {
    return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 16)
  }
}
