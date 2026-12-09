export { TypeScriptAdapter } from "./adapters/typescript"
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
export type { ScannedFile, ScanResult, ScanWarning } from "./types"
