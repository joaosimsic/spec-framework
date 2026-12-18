export {
  DESIGN_PROPOSAL_VERSION,
  TARGET_DESIGN_VERSION,
  TARGET_ELEMENT_KINDS,
  TARGET_RELATION_KINDS,
  emptyTargetDesign,
  type DesignOperation,
  type DesignProposal,
  type DesignProposalFile,
  type DesignProposalPreview,
  type DesignProposalStatus,
  type TargetDesign,
  type TargetElement,
  type TargetElementKind,
  type TargetRelation,
  type TargetRelationKind,
} from "./types"
export {
  DesignOperationValidator,
  DesignProposalFileValidator,
  TargetDesignValidator,
} from "./schema"
export { DesignStore } from "./store"
export { DesignService, type DesignServiceOptions } from "./service"
