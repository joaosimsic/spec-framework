import { fail, ok, type Result } from "../core/result"
import { DesignOperationValidator, TargetDesignValidator } from "./schema"
import { DesignStore } from "./store"
import type {
  DesignOperation,
  DesignProposal,
  DesignProposalFile,
  DesignProposalPreview,
  TargetDesign,
} from "./types"

export interface DesignServiceOptions {
  now?: () => string
}

export class DesignService {
  private readonly validator = new TargetDesignValidator()
  private readonly operationValidator = new DesignOperationValidator()

  constructor(
    private readonly root: string,
    private readonly options: DesignServiceOptions = {},
  ) {}

  private get store(): DesignStore {
    return new DesignStore(this.root)
  }

  async target(): Promise<Result<TargetDesign, string>> {
    return this.store.loadDesign()
  }

  async proposals(): Promise<Result<DesignProposal[], string>> {
    const [file, loadError] = await this.store.loadProposals()
    if (loadError !== null || file === null) return fail(loadError ?? "proposals unavailable")

    return ok(file.proposals)
  }

  async propose(
    operation: DesignOperation,
    rationale: string,
    title?: string,
  ): Promise<Result<DesignProposal, string>> {
    if (rationale.trim().length === 0) return fail("a proposal needs a rationale")
    const [validatedOperation, operationError] = this.operationValidator.check(operation)
    if (operationError !== null || validatedOperation === null)
      return fail(operationError ?? "proposal operation is invalid")
    const [design, designError] = await this.store.loadDesign()
    if (designError !== null || design === null) return fail(designError ?? "design unavailable")
    const semanticError = this.checkOperation(validatedOperation, design)
    if (semanticError !== null) return fail(semanticError)
    const nextDesign = this.nextDesign(design, validatedOperation)
    if (nextDesign === null) return fail("proposal no longer fits the design")
    const [, resultingDesignError] = this.validator.check(nextDesign)
    if (resultingDesignError !== null) return fail(resultingDesignError)

    const [file, loadError] = await this.store.loadProposals()
    if (loadError !== null || file === null) return fail(loadError ?? "proposals unavailable")
    const proposalTitle = title?.trim() ?? ""
    const proposal: DesignProposal = {
      id: `PROP-${file.proposals.length + 1}`,
      ...(proposalTitle === "" ? {} : { title: proposalTitle }),
      operation: validatedOperation,
      rationale,
      status: "pending",
      created_at: this.timestamp(),
      decided_at: null,
    }
    const nextFile: DesignProposalFile = {
      ...file,
      proposals: [...file.proposals, proposal],
    }
    const [, saveError] = await this.store.saveProposals(nextFile)
    if (saveError !== null) return fail(saveError)

    return ok(proposal)
  }

  async preview(proposalId: string): Promise<Result<DesignProposalPreview, string>> {
    const [file, fileError] = await this.store.loadProposals()
    if (fileError !== null || file === null) return fail(fileError ?? "proposals unavailable")
    const proposal = file.proposals.find((item) => item.id === proposalId)
    if (proposal === undefined) return fail(`proposal ${proposalId} does not exist`)
    const [design, designError] = await this.store.loadDesign()
    if (designError !== null || design === null) return fail(designError ?? "design unavailable")
    const next = this.nextDesign(design, proposal.operation)
    if (next === null) return fail("proposal no longer fits the design")
    const [validated, validationError] = this.validator.check(next)
    if (validationError !== null || validated === null)
      return fail(validationError ?? "resulting design is invalid")

    return ok({
      path: "design/architecture.json",
      proposal,
      before: design,
      after: validated,
    })
  }

  async decide(proposalId: string, accept: boolean): Promise<Result<DesignProposal, string>> {
    const [file, loadError] = await this.store.loadProposals()
    if (loadError !== null || file === null) return fail(loadError ?? "proposals unavailable")
    const proposal = file.proposals.find((item) => item.id === proposalId)
    if (proposal === undefined) return fail(`proposal ${proposalId} does not exist`)
    if (proposal.status !== "pending") return fail(`proposal ${proposalId} is already decided`)

    if (accept) {
      const [applied, applyError] = await this.apply(proposal.operation)
      if (applyError !== null || applied === null) return fail(applyError ?? "proposal failed")
    }

    const decided: DesignProposal = {
      ...proposal,
      status: accept ? "accepted" : "rejected",
      decided_at: this.timestamp(),
    }
    const nextFile: DesignProposalFile = {
      ...file,
      proposals: file.proposals.map((item) => (item.id === proposalId ? decided : item)),
    }
    const [, saveError] = await this.store.saveProposals(nextFile)
    if (saveError !== null) return fail(saveError)

    return ok(decided)
  }

  private async apply(operation: DesignOperation): Promise<Result<TargetDesign, string>> {
    const [design, designError] = await this.store.loadDesign()
    if (designError !== null || design === null) return fail(designError ?? "design unavailable")
    const next = this.nextDesign(design, operation)
    if (next === null) return fail("proposal no longer fits the design")
    const [validated, validationError] = this.validator.check(next)
    if (validationError !== null || validated === null)
      return fail(validationError ?? "resulting design is invalid")
    const [, saveError] = await this.store.saveDesign(validated)
    if (saveError !== null) return fail(saveError)

    return ok(validated)
  }
  private nextDesign(design: TargetDesign, operation: DesignOperation): TargetDesign | null {
    switch (operation.kind) {
      case "add_element":
        return {
          ...design,
          elements: [...design.elements, operation.element],
        }
      case "update_element":
        if (!design.elements.some((item) => item.id === operation.element_id)) return null
        return {
          ...design,
          elements: design.elements.map((item) =>
            item.id === operation.element_id ? operation.element : item,
          ),
        }
      case "remove_element":
        if (!design.elements.some((item) => item.id === operation.element_id)) return null
        return {
          ...design,
          elements: design.elements.filter((item) => item.id !== operation.element_id),
          relations: design.relations.filter(
            (item) =>
              item.source_id !== operation.element_id && item.target_id !== operation.element_id,
          ),
        }
      case "add_relation":
        return {
          ...design,
          relations: [...design.relations, operation.relation],
        }
      case "update_relation":
        if (!design.relations.some((item) => item.id === operation.relation_id)) return null
        return {
          ...design,
          relations: design.relations.map((item) =>
            item.id === operation.relation_id ? operation.relation : item,
          ),
        }
      case "remove_relation":
        if (!design.relations.some((item) => item.id === operation.relation_id)) return null
        return {
          ...design,
          relations: design.relations.filter((item) => item.id !== operation.relation_id),
        }
      default:
        return null
    }
  }

  private checkOperation(operation: DesignOperation, design: TargetDesign): string | null {
    const elementIds = new Set(design.elements.map((item) => item.id))
    const relationIds = new Set(design.relations.map((item) => item.id))

    switch (operation.kind) {
      case "add_element":
        if (elementIds.has(operation.element.id)) return `element ${operation.element.id} exists`
        if (operation.element.parent_id !== null && !elementIds.has(operation.element.parent_id))
          return `element parent ${operation.element.parent_id} does not exist`
        return null
      case "update_element":
        if (!elementIds.has(operation.element_id)) return `element ${operation.element_id} missing`
        if (operation.element_id !== operation.element.id)
          return "an update cannot change an element id"
        return null
      case "remove_element":
        if (!elementIds.has(operation.element_id)) return `element ${operation.element_id} missing`
        return null
      case "add_relation":
        if (relationIds.has(operation.relation.id))
          return `relation ${operation.relation.id} exists`
        if (!elementIds.has(operation.relation.source_id))
          return `relation source ${operation.relation.source_id} does not exist`
        if (!elementIds.has(operation.relation.target_id))
          return `relation target ${operation.relation.target_id} does not exist`
        return null
      case "update_relation":
        if (!relationIds.has(operation.relation_id))
          return `relation ${operation.relation_id} missing`
        if (operation.relation_id !== operation.relation.id)
          return "an update cannot change a relation id"
        if (!elementIds.has(operation.relation.source_id))
          return `relation source ${operation.relation.source_id} does not exist`
        if (!elementIds.has(operation.relation.target_id))
          return `relation target ${operation.relation.target_id} does not exist`
        return null
      case "remove_relation":
        if (!relationIds.has(operation.relation_id))
          return `relation ${operation.relation_id} missing`
        return null
      default:
        return "unknown proposal operation kind"
    }
  }

  private timestamp(): string {
    return this.options.now?.() ?? new Date().toISOString()
  }
}
