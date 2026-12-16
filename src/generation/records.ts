import { join } from "node:path"
import { ConceptualLabeler } from "../architecture/labeler"
import { attemptAsync } from "../core/result"
import type { IrBehaviorContract, IrElement, IrEntryPoint, IrFlow, IrFinding } from "../analysis/ir"
import type { SpecFrameworkConfig } from "../config"
import {
  GeneratedSpecIdentity,
  type GeneratedBehaviorContract,
  type GeneratedBehaviorRecord,
  type GeneratedContractRecord,
  type GeneratedEvidence,
  type GeneratedUnknown,
  type GeneratedVerificationRecord,
} from "../spec"
import { GeneratedEvidenceFactory } from "./evidence"

export class GeneratedRecordFactory {
  constructor(
    private readonly root: string,
    private readonly config: SpecFrameworkConfig,
  ) {}

  behavior(
    elements: IrElement[],
    entryPoints: IrEntryPoint[],
    flows: IrFlow[],
    componentByEntry: Record<string, string>,
  ): { records: GeneratedBehaviorRecord[]; evidence: GeneratedEvidence[] } {
    const evidence: GeneratedEvidence[] = []
    const records: GeneratedBehaviorRecord[] = entryPoints.map((entry) => {
      const item = GeneratedEvidenceFactory.fromProvenance(entry.provenance, entry.label)
      evidence.push(item)
      const component = componentByEntry[entry.id] ?? null
      const flow = flows.find((candidate) => candidate.entryPointId === entry.id)
      const source = elements.find((element) => element.id === entry.nodeId)
      const title = `${entry.kind.replaceAll("_", " ")} ${entry.label}`

      return {
        id: GeneratedSpecIdentity.behavior(entry.id),
        kind: "observed_behavior" as const,
        title,
        statement: this.statement(entry, source, flow),
        component,
        entry_point: entry.id,
        evidence: [item.id],
        confidence: entry.confidence,
        status: entry.confidence,
        unknowns: flow?.unknowns ?? [],
      }
    })

    return { records, evidence }
  }

  behaviorContracts(
    behaviors: IrBehaviorContract[],
    componentByImplementation: Record<string, string>,
  ): { records: GeneratedBehaviorContract[]; evidence: GeneratedEvidence[] } {
    const evidence: GeneratedEvidence[] = []
    const records = behaviors.map((behavior) => {
      const anchor = behavior.evidence[0] ?? behavior.nodes[0]?.anchor
      const item =
        anchor === undefined
          ? null
          : GeneratedEvidenceFactory.fromProvenance(
              `analysis:${anchor.filePath}:${anchor.startLine}`,
              behavior.id,
            )
      if (item !== null) evidence.push(item)

      return {
        id: GeneratedSpecIdentity.behaviorContract(behavior.id),
        symbol_id: behavior.symbolId,
        owner: componentByImplementation[behavior.symbolId] ?? null,
        entry_points: [...behavior.entryPointIds].sort(),
        parameters: behavior.parameters.map((parameter) => ({
          name: parameter.name,
          type: parameter.type,
          optional: parameter.optional,
          rest: parameter.rest,
          default_value: parameter.defaultValue,
        })),
        returns: behavior.returns.map((expression) => this.behaviorExpression(expression)),
        throws: behavior.throws.map((expression) => this.behaviorExpression(expression)),
        side_effects: behavior.sideEffects.map((expression) => this.behaviorExpression(expression)),
        data_access: behavior.dataAccess.map((access) => ({
          kind: access.kind,
          channel: access.channel,
          target: access.target ?? access.channel,
          evidence: [],
        })),
        external_calls: [...behavior.externalCalls],
        nodes: behavior.nodes.map((node) => ({
          id: node.id,
          kind: node.kind,
          text: node.text === null ? null : this.behaviorExpression(node.text),
          anchor: {
            file: node.anchor.filePath,
            start_line: node.anchor.startLine,
            start_column: node.anchor.startColumn,
            end_line: node.anchor.endLine,
            end_column: node.anchor.endColumn,
          },
          ...(node.calleeId === undefined ? {} : { callee_id: node.calleeId }),
        })),
        edges: behavior.edges.map((edge) => ({
          source_id: edge.sourceId,
          target_id: edge.targetId,
          label: edge.label,
        })),
        tests: [],
        unknowns: [...behavior.unknowns],
        confidence: behavior.confidence,
        evidence: item === null ? [] : [item.id],
      }
    })

    return { records, evidence }
  }

  private behaviorExpression(expression: {
    text: string
    anchor: {
      filePath: string
      startLine: number
      startColumn: number
      endLine: number
      endColumn: number
    }
    fingerprint: string
    redacted: boolean
  }): GeneratedBehaviorContract["returns"][number] {
    return {
      text: expression.text,
      anchor: {
        file: expression.anchor.filePath,
        start_line: expression.anchor.startLine,
        start_column: expression.anchor.startColumn,
        end_line: expression.anchor.endLine,
        end_column: expression.anchor.endColumn,
      },
      fingerprint: expression.fingerprint,
      redacted: expression.redacted,
    }
  }

  async contracts(
    elements: IrElement[],
    entryPoints: IrEntryPoint[],
    files: Array<{ path: string }>,
  ): Promise<{ records: GeneratedContractRecord[]; evidence: GeneratedEvidence[] }> {
    const evidence: GeneratedEvidence[] = []
    const records: GeneratedContractRecord[] = []
    const packagePath = join(this.root, "package.json")
    const [text] = await attemptAsync(() => Bun.file(packagePath).text())
    if (text !== null) {
      const [parsed] = await attemptAsync(async () => JSON.parse(text) as Record<string, unknown>)
      if (parsed !== null) records.push(...this.packageContracts(parsed, evidence))
    }
    const exported = elements.filter(
      (element) => element.exported && ["function", "class", "interface"].includes(element.type),
    )
    if (exported.length > 0) {
      const item = GeneratedEvidenceFactory.fromProvenance(
        exported[0]?.provenance ?? "",
        "exported surface",
      )
      evidence.push(item)
      records.push({
        id: GeneratedSpecIdentity.contract(
          `library:${exported
            .map((element) => element.id)
            .sort()
            .join(",")}`,
        ),
        kind: "library_api",
        title: "Exported library surface",
        owner: null,
        surface: exported.map((element) => element.qualifiedName).sort(),
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }
    records.push(...this.routeContracts(entryPoints, evidence))
    if (!records.some((record) => record.id === GeneratedSpecIdentity.contract("package:bin"))) {
      const cli = this.cliContract(entryPoints, evidence)
      if (cli !== null) records.push(cli)
    }
    records.push(...(await this.schemaContracts(files, evidence)))
    records.push(...this.definitionContracts(elements, evidence))

    return {
      records: records.sort((left, right) => left.id.localeCompare(right.id)),
      evidence,
    }
  }

  private definitionContracts(
    elements: IrElement[],
    evidence: GeneratedEvidence[],
  ): GeneratedContractRecord[] {
    const records: GeneratedContractRecord[] = []
    const types = new Set(["interface", "type_alias", "enum", "class"])
    for (const element of elements) {
      const isType = types.has(element.type)
      const isValue = element.type === "constant" && element.exported
      if (!isType && !isValue) continue
      const signature = element.signature.trim()
      if (signature === "") continue
      const item = GeneratedEvidenceFactory.fromProvenance(
        element.provenance,
        element.qualifiedName,
      )
      evidence.push(item)
      records.push({
        id: GeneratedSpecIdentity.contract(`definition:${element.id}`),
        kind: isType ? "type_definition" : "value_definition",
        title: `${isType ? "Type" : "Value"} ${element.qualifiedName}`,
        owner: element.filePath,
        surface: [signature],
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }

    return records
  }

  verification(elements: IrElement[]): {
    records: GeneratedVerificationRecord[]
    evidence: GeneratedEvidence[]
  } {
    const evidence: GeneratedEvidence[] = []
    const testModules = elements.filter(
      (element) =>
        element.type === "module" && /(?:^tests?\/|\.test\.|\.spec\.)/.test(element.filePath),
    )
    const records: GeneratedVerificationRecord[] = testModules.map((element) => {
      const item = GeneratedEvidenceFactory.fromProvenance(element.provenance, element.filePath)
      evidence.push(item)
      return {
        id: GeneratedSpecIdentity.verification(`test:${element.filePath}`),
        method: "test" as const,
        title: element.filePath,
        target: element.filePath,
        result: "unknown" as const,
        evidence: [item.id],
        confidence: "observed" as const,
        status: "observed" as const,
      }
    })
    for (const check of this.config.checks) {
      const item = GeneratedEvidenceFactory.fromProvenance("spec-framework.json:1", check.id)
      evidence.push(item)
      records.push({
        id: GeneratedSpecIdentity.verification(`check:${check.id}`),
        method:
          check.kind === "typecheck" ? "compiler" : check.kind === "test" ? "test" : "external",
        title: check.id,
        target: check.command.join(" "),
        result: "unknown",
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }

    return { records, evidence }
  }

  unknowns(findings: IrFinding[], flows: IrFlow[]): GeneratedUnknown[] {
    const values = new Map<string, GeneratedUnknown>()
    for (const finding of findings) {
      if (finding.ruleId !== "IR-UNRESOLVED-CALL") continue
      const reason = finding.title
      const source = finding.evidence[0]?.reference ?? finding.affectedElements[0] ?? ""
      const id = GeneratedSpecIdentity.unknown(`${source}:${reason}`)
      values.set(id, { id, reason, source, confidence: "unknown" })
    }
    for (const flow of flows) {
      for (const unknown of flow.unknowns) {
        const id = GeneratedSpecIdentity.unknown(`${flow.id}:${unknown}`)
        values.set(id, { id, reason: unknown, source: flow.id, confidence: "ambiguous" })
      }
      for (const limit of flow.limitsReached) {
        const reason = `traversal limit reached: ${limit}`
        const id = GeneratedSpecIdentity.unknown(`${flow.id}:${reason}`)
        values.set(id, { id, reason, source: flow.id, confidence: "ambiguous" })
      }
    }

    return [...values.values()].sort((left, right) => left.id.localeCompare(right.id))
  }

  private routeContracts(
    entryPoints: IrEntryPoint[],
    evidence: GeneratedEvidence[],
  ): GeneratedContractRecord[] {
    const groups = new Map<string, IrEntryPoint[]>()
    for (const entry of entryPoints) {
      if (entry.kind !== "http_route") continue
      const route = entry.metadata["route"] ?? entry.label
      const group = ConceptualLabeler.routeGroup(route)
      groups.set(group, [...(groups.get(group) ?? []), entry])
    }

    return [...groups.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([group, entries]) => {
        const items = entries
          .map((entry) => {
            const item = GeneratedEvidenceFactory.fromProvenance(entry.provenance, entry.label)
            evidence.push(item)
            return item
          })
          .sort((left, right) => left.id.localeCompare(right.id))
        const surface = entries
          .map(
            (entry) =>
              `${entry.metadata["method"] ?? "USE"} ${entry.metadata["route"] ?? entry.label}`,
          )
          .sort()

        return {
          id: GeneratedSpecIdentity.contract(`http:${group}`),
          kind: "http_routes",
          title: `HTTP routes ${group}`,
          owner: group,
          surface: [...new Set(surface)],
          evidence: items.map((item) => item.id),
          confidence: "inferred" as const,
          status: "inferred" as const,
        }
      })
  }

  private cliContract(
    entryPoints: IrEntryPoint[],
    evidence: GeneratedEvidence[],
  ): GeneratedContractRecord | null {
    const entries = entryPoints.filter((entry) => entry.kind === "cli")
    if (entries.length === 0) return null
    const items = entries
      .map((entry) => {
        const item = GeneratedEvidenceFactory.fromProvenance(entry.provenance, entry.label)
        evidence.push(item)
        return item
      })
      .sort((left, right) => left.id.localeCompare(right.id))

    return {
      id: GeneratedSpecIdentity.contract("cli:entries"),
      kind: "cli",
      title: "CLI entry points",
      owner: null,
      surface: [...new Set(entries.map((entry) => entry.label))].sort(),
      evidence: items.map((item) => item.id),
      confidence: "observed",
      status: "observed",
    }
  }

  private async schemaContracts(
    files: Array<{ path: string }>,
    evidence: GeneratedEvidence[],
  ): Promise<GeneratedContractRecord[]> {
    const records: GeneratedContractRecord[] = []
    for (const file of files) {
      if (!/\.schema\.json$/i.test(file.path)) continue
      const item = GeneratedEvidenceFactory.fromProvenance(`json:${file.path}:1`, file.path)
      evidence.push(item)
      const [text] = await attemptAsync(() => Bun.file(join(this.root, file.path)).text())
      const [parsed] = text === null ? [null] : await attemptAsync(async () => JSON.parse(text))
      const record =
        parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {}
      const surface = [record["$id"], record["title"], record["$schema"]].filter(
        (value): value is string => typeof value === "string" && value.trim() !== "",
      )
      records.push({
        id: GeneratedSpecIdentity.contract(`schema:${file.path}`),
        kind: "json_schema",
        title: `JSON Schema ${typeof record["title"] === "string" ? record["title"] : file.path}`,
        owner: file.path,
        surface: surface.length === 0 ? [file.path] : [...new Set(surface)],
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }

    return records
  }

  private packageContracts(
    packageJson: Record<string, unknown>,
    evidence: GeneratedEvidence[],
  ): GeneratedContractRecord[] {
    const records: GeneratedContractRecord[] = []
    const item = GeneratedEvidenceFactory.fromProvenance("package.json:1", "package manifest")
    evidence.push(item)
    const bin = packageJson["bin"]
    if (
      typeof bin === "string" ||
      (typeof bin === "object" && bin !== null && !Array.isArray(bin))
    ) {
      const surface =
        typeof bin === "string"
          ? [bin]
          : Object.entries(bin as Record<string, unknown>).flatMap(([key, value]) =>
              typeof value === "string" ? [`${key}:${value}`] : [],
            )
      records.push({
        id: GeneratedSpecIdentity.contract("package:bin"),
        kind: "cli",
        title: "CLI commands",
        owner: "package.json",
        surface,
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }
    const exportsValue = packageJson["exports"]
    if (exportsValue !== undefined) {
      records.push({
        id: GeneratedSpecIdentity.contract("package:exports"),
        kind: "package_exports",
        title: "Package exports",
        owner: "package.json",
        surface: this.surface(exportsValue),
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }

    return records
  }

  private surface(value: unknown): string[] {
    if (typeof value === "string") return [value]
    if (typeof value !== "object" || value === null || Array.isArray(value)) return []
    return Object.entries(value).flatMap(([key, entry]) => [key, ...this.surface(entry)])
  }

  private statement(
    entry: IrEntryPoint,
    element: IrElement | undefined,
    flow: IrFlow | undefined,
  ): string {
    const source =
      element === undefined ? entry.label : `${element.qualifiedName} in ${element.filePath}`
    const sinks = flow?.sinks.length ?? 0
    const suffix =
      sinks === 0 ? " No static sink was observed." : ` ${sinks} static sink(s) were observed.`

    return `${source} is reachable through ${entry.kind}.${suffix}`
  }
}
