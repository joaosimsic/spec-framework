export { TypeScriptAdapter } from "./adapters/typescript"
export { BoundaryAnalyzer } from "./boundary-analyzer"
export { LineageAnalyzer } from "./lineage-analyzer"
export { TypeScriptAnalysisExecutor, type TypeScriptExecutorOptions } from "./executor"
export { RepositoryScanner, type RepositoryScannerOptions } from "./scanner"
export { LanguageAdapterRegistry } from "./language-adapter-registry"
export type {
  LanguageAdapter,
  LanguageAnalysisOptions,
  LanguageEntryPointOptions,
  LanguageEntryPointOverride,
} from "./language-adapter"
export { IrIdentity, IR_BEHAVIOR_NODE_KINDS, IR_VERSION } from "./ir"
export { IrValidator } from "./ir-validator"
export { SnapshotComparator, type SnapshotComparison, type SnapshotData } from "./comparison"
export type {
  DataChannel,
  IrBehaviorContract,
  IrBehaviorEdge,
  IrCallable,
  IrCallableKind,
  IrCallableScope,
  IrBehaviorNode,
  IrBehaviorNodeKind,
  IrCall,
  IrConfidence,
  IrDataAccess,
  IrElement,
  IrElementType,
  IrEntryPoint,
  IrEntryPointKind,
  IrFlow,
  IrFlowAccess,
  IrFlowStep,
  IrExpression,
  IrImport,
  IrInheritance,
  IrRelationship,
  IrRelationshipType,
  IrResolution,
  IrSnapshot,
  IrSourceAnchor,
  IrVisibility,
} from "./ir"
export {
  IR_FINDING_CATEGORIES,
  IR_FINDING_CHANGES,
  IR_FINDING_FAMILIES,
  IR_FINDING_SCOPE_KEYS,
  IR_FINDING_SEVERITIES,
  FindingScopeFactory,
} from "./finding-types"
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
  IrFindingScopeKey,
  IrFindingSeverity,
} from "./finding-types"
export {
  IR_LINEAGE_NODE_KINDS,
  IR_LINEAGE_PATH_STATUSES,
  IR_LINEAGE_STATE_OPERATIONS,
  IR_LINEAGE_UNKNOWN_KINDS,
} from "./lineage-types"
export type {
  IrLineage,
  IrLineageBranch,
  IrLineageNode,
  IrLineageNodeKind,
  IrLineagePath,
  IrLineagePathStatus,
  IrLineageState,
  IrLineageStateOperation,
  IrLineageStep,
  IrLineageUnknown,
  IrLineageUnknownKind,
} from "./lineage-types"
export type {
  IrBoundaries,
  IrBoundaryBasis,
  IrBoundaryChannel,
  IrBoundaryCrossing,
  IrBoundaryDirection,
  IrBoundaryEndpoint,
  IrBoundaryEndpointKind,
  IrBoundaryOperation,
  IrBoundaryOwner,
  IrBoundaryResolution,
  IrBoundaryRole,
  IrBoundaryTarget,
  IrBoundaryTargetReason,
  IrBoundaryTargetStatus,
} from "./boundary-types"
export type { ScannedFile, ScanResult, ScanWarning } from "./types"
