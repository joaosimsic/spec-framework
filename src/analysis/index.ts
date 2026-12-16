export { TypeScriptAdapter } from "./adapters/typescript"
export { BoundaryAnalyzer } from "./boundary-analyzer"
export { LineageAnalyzer } from "./lineage-analyzer"
export { TypeScriptAnalysisExecutor } from "./executor"
export { RepositoryScanner } from "./scanner"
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
  IrFinding,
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
