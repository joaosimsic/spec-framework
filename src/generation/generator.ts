import { IrIdentity } from "../analysis/ir"
import type {
  IrBehaviorContract,
  IrBoundaries,
  IrCallable,
  IrElement,
  IrEntryPoint,
  IrFinding,
  IrFlow,
  IrLineage,
  IrRelationship,
} from "../analysis"
import type { ConceptualArchitecture } from "../architecture"
import type { SpecFrameworkConfig } from "../config"
import type { ProjectRecord, SnapshotRecord } from "../persistence"
import {
  GENERATED_SPEC_VERSION,
  GeneratedSpecOrder,
  type GeneratedHypothesis,
  type GeneratedSpec,
} from "../spec"
import { GeneratedBoundaryFactory } from "./boundaries"
import { GeneratedFindingFactory } from "./findings"
import { GeneratedLineageFactory } from "./lineage"
import { GeneratedRecordFactory } from "./records"
import { GeneratedUnknownFactory } from "./unknowns"

export interface GeneratedSpecInput {
  root: string
  config: SpecFrameworkConfig
  project: ProjectRecord
  snapshot: SnapshotRecord
  elements: IrElement[]
  relationships: IrRelationship[]
  entryPoints: IrEntryPoint[]
  files: Array<{ path: string }>
  flows: IrFlow[]
  callables: IrCallable[]
  behaviors: IrBehaviorContract[]
  findings: IrFinding[]
  boundaries: IrBoundaries
  lineage: IrLineage
  architecture: ConceptualArchitecture
  hypotheses?: GeneratedHypothesis[]
}

export class GeneratedSpecBuilder {
  async build(input: GeneratedSpecInput): Promise<GeneratedSpec> {
    const factory = new GeneratedRecordFactory(input.root, input.config)
    const architecture = input.architecture.architecture
    const behavior = factory.behavior(
      input.elements,
      input.entryPoints,
      input.flows,
      input.architecture.component_by_entry,
    )
    const contracts = await factory.contracts(input.elements, input.entryPoints, input.files)
    const behaviors = factory.behaviorContracts(
      input.behaviors,
      input.architecture.component_by_implementation,
    )
    const implementation = this.implementation(input.architecture.implementation, input.callables)
    const verification = factory.verification(input.elements)
    const boundaries = GeneratedBoundaryFactory.build(input.boundaries, input.architecture)
    const lineage = GeneratedLineageFactory.build(
      input.lineage,
      input.boundaries,
      input.architecture,
      input.behaviors,
    )
    const evidence = this.dedupe([
      ...behavior.evidence,
      ...behaviors.evidence,
      ...contracts.evidence,
      ...verification.evidence,
      ...boundaries.evidence,
      ...lineage.evidence,
    ])
    const hypotheses = input.hypotheses ?? []
    const knownIds = new Set([
      architecture.system.id,
      ...architecture.subsystems.map((element) => element.id),
      ...architecture.components.map((element) => element.id),
      ...architecture.interfaces.map((element) => element.id),
      ...architecture.data_stores.map((element) => element.id),
      ...architecture.external_systems.map((element) => element.id),
      ...architecture.relationships.map((relationship) => relationship.id),
      ...implementation.files.map((file) => file.id),
      ...implementation.symbols.map((symbol) => symbol.id),
      ...input.architecture.mappings.map((mapping) => mapping.id),
      ...hypotheses.map((hypothesis) => hypothesis.id),
      ...behavior.records.map((record) => record.id),
      ...behavior.records.flatMap((record) =>
        record.entry_point === null ? [] : [record.entry_point],
      ),
      ...behaviors.records.map((record) => record.id),
      ...contracts.records.map((record) => record.id),
      ...verification.records.map((record) => record.id),
      ...input.entryPoints.map((entry) => entry.id),
      ...input.flows.map((flow) => flow.id),
      ...boundaries.boundaries.endpoints.map((endpoint) => endpoint.id),
      ...boundaries.boundaries.crossings.map((crossing) => crossing.id),
      ...lineage.lineage.nodes.map((node) => node.id),
      ...lineage.lineage.paths.map((path) => path.id),
      ...evidence.map((item) => item.id),
    ])
    const findings = GeneratedFindingFactory.build(input.findings, {
      architecture: input.architecture,
      boundaries: input.boundaries,
      lineage: lineage.identities,
      behaviors: input.behaviors,
      knownIds,
    })

    return GeneratedSpecOrder.apply({
      version: GENERATED_SPEC_VERSION,
      snapshot: {
        id: input.snapshot.id,
        project_id: input.snapshot.projectId,
        commit: input.snapshot.commit,
        dirty: input.snapshot.dirty,
        analyzer: input.snapshot.analyzer,
        analyzer_version: input.snapshot.analyzerVersion,
        schema_version: input.snapshot.schemaVersion,
      },
      project: {
        id: input.project.id,
        name: input.project.name,
        root: ".",
        language: this.language(input.elements),
      },
      architecture,
      boundaries: boundaries.boundaries,
      lineage: lineage.lineage,
      implementation,
      mappings: input.architecture.mappings,
      hypotheses,
      requirements: behavior.records,
      behaviors: behaviors.records,
      contracts: contracts.records,
      verification: verification.records,
      flows: input.flows,
      findings,
      evidence,
      unknowns: GeneratedUnknownFactory.build({
        findings,
        flows: input.flows,
        architecture,
        boundaries: boundaries.boundaries,
        lineage: lineage.lineage,
        behaviors: behaviors.records,
        requirements: behavior.records,
        contracts: contracts.records,
      }),
    })
  }

  private implementation(
    implementation: GeneratedSpec["implementation"],
    callables: IrCallable[],
  ): GeneratedSpec["implementation"] {
    const files = [...implementation.files]
    const fileByPath = new Map(files.map((file) => [file.path, file.id]))
    const symbols = [...implementation.symbols]
    const ids = new Set(symbols.map((symbol) => symbol.id))
    for (const callable of callables) {
      const id = callable.symbolId ?? callable.id
      if (ids.has(id)) continue
      let fileId = fileByPath.get(callable.filePath)
      if (fileId === undefined) {
        fileId = IrIdentity.file(callable.filePath)
        fileByPath.set(callable.filePath, fileId)
        files.push({ id: fileId, path: callable.filePath, language: "typescript" })
      }
      symbols.push({
        id,
        file_id: fileId,
        type: callable.kind,
        name: callable.name ?? "anonymous",
        qualified_name:
          callable.qualifiedName ??
          `${callable.filePath}#anonymous:${callable.startLine}:${callable.startColumn}`,
        signature: "",
        start_line: callable.startLine,
        end_line: callable.endLine,
        visibility: "internal",
        exported: false,
      })
      ids.add(id)
    }

    return {
      files: files.sort((left, right) => left.id.localeCompare(right.id)),
      symbols: symbols.sort((left, right) => left.id.localeCompare(right.id)),
    }
  }

  private language(elements: IrElement[]): string {
    return [...new Set(elements.map((element) => element.language))].sort()[0] ?? "unknown"
  }

  private dedupe<T extends { id: string }>(items: T[]): T[] {
    return [...new Map(items.map((item) => [item.id, item])).values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
  }
}
