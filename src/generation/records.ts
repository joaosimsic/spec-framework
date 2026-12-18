import { join } from "node:path"
import { SecretRedactor } from "../ai/redaction"
import { ConceptualLabeler } from "../architecture/labeler"
import { attemptAsync } from "../core/result"
import type { IrBehaviorContract, IrElement, IrEntryPoint, IrFlow } from "../analysis/ir"
import type { SpecFrameworkConfig } from "../config"
import {
  GeneratedSpecIdentity,
  type GeneratedBehaviorContract,
  type GeneratedBehaviorRecord,
  type GeneratedContractRecord,
  type GeneratedEvidence,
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
          source: access.source,
          line: access.line,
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
        tests: [...behavior.tests],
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
      const item = GeneratedEvidenceFactory.fromProvenance(
        element.provenance,
        element.qualifiedName,
      )
      evidence.push(item)
      if (signature === "") {
        const reason = `empty definition signature for ${element.qualifiedName}`
        records.push({
          id: GeneratedSpecIdentity.contract(`definition:${element.id}`),
          kind: isType ? "type_definition" : "value_definition",
          title: `${isType ? "Type" : "Value"} ${element.qualifiedName}`,
          owner: element.filePath,
          surface: [`unknown: ${reason}`],
          evidence: [item.id],
          confidence: "unknown",
          status: "unknown",
          unknowns: [reason],
        })
        continue
      }
      records.push({
        id: GeneratedSpecIdentity.contract(`definition:${element.id}`),
        kind: isType ? "type_definition" : "value_definition",
        title: `${isType ? "Type" : "Value"} ${element.qualifiedName}`,
        owner: element.filePath,
        surface: [SecretRedactor.redactExpression(signature)],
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
      if (text === null) {
        records.push(this.unknownSchemaContract(file.path, item.id, "unavailable JSON schema"))
        continue
      }
      const [parsed, parseError] = await attemptAsync(async () => JSON.parse(text) as unknown)
      if (parseError !== null || parsed === null) {
        records.push(this.unknownSchemaContract(file.path, item.id, "unparseable JSON schema"))
        continue
      }
      if (typeof parsed !== "object" || Array.isArray(parsed)) {
        records.push(this.unknownSchemaContract(file.path, item.id, "invalid JSON schema"))
        continue
      }
      const record = parsed as Record<string, unknown>
      if (Object.keys(record).length === 0) {
        records.push(this.unknownSchemaContract(file.path, item.id, "empty JSON schema"))
        continue
      }
      records.push({
        id: GeneratedSpecIdentity.contract(`schema:${file.path}`),
        kind: "json_schema",
        title: `JSON Schema ${typeof record["title"] === "string" ? record["title"] : file.path}`,
        owner: file.path,
        surface: this.schemaSurface(record),
        evidence: [item.id],
        confidence: "observed",
        status: "observed",
      })
    }

    return records
  }

  private unknownSchemaContract(
    filePath: string,
    evidenceId: string,
    reason: string,
  ): GeneratedContractRecord {
    const detail = `${reason} for ${filePath}`

    return {
      id: GeneratedSpecIdentity.contract(`schema:${filePath}`),
      kind: "json_schema",
      title: `JSON Schema ${filePath}`,
      owner: filePath,
      surface: [filePath, `unknown: ${detail}`],
      evidence: [evidenceId],
      confidence: "unknown",
      status: "unknown",
      unknowns: [detail],
    }
  }

  private schemaSurface(record: Record<string, unknown>): string[] {
    const entries: string[] = []
    for (const key of ["$id", "title", "$schema"] as const) {
      const value = record[key]
      if (typeof value === "string" && value.trim() !== "")
        entries.push(SecretRedactor.redactExpression(value))
    }
    const typeDetail = this.schemaTypeDetail(record)
    if (typeDetail !== "")
      entries.push(typeDetail.startsWith("type ") ? typeDetail : `type: ${typeDetail}`)
    entries.push(...this.schemaNodeDetails("", record, 0))

    return [...new Set(entries)].sort()
  }

  private schemaNodeDetails(
    prefix: string,
    schema: Record<string, unknown>,
    depth: number,
  ): string[] {
    if (depth >= 8) return []
    const details: string[] = []
    const required = this.schemaRequired(schema)
    if (required.length > 0) {
      details.push(
        prefix === ""
          ? `required: ${required.join(", ")}`
          : `${prefix} required: ${required.join(", ")}`,
      )
    }
    const properties = this.schemaRecord(schema["properties"])
    if (Object.keys(properties).length > 0) {
      const requiredSet = new Set(required)
      for (const name of Object.keys(properties).sort()) {
        const propertySchema = this.schemaRecord(properties[name])
        const path = prefix === "" ? name : `${prefix}.${name}`
        details.push(this.schemaPropertyEntry(path, name, propertySchema, requiredSet.has(name)))
        details.push(...this.schemaNodeDetails(path, propertySchema, depth + 1))
      }
    }
    const items = this.schemaRecord(schema["items"])
    if (Object.keys(items).length > 0)
      details.push(...this.schemaNodeDetails(prefix, items, depth + 1))
    const additional = this.schemaRecord(schema["additionalProperties"])
    if (Object.keys(additional).length > 0) {
      details.push(...this.schemaNodeDetails(prefix, additional, depth + 1))
    }
    for (const key of ["$defs", "definitions"] as const) {
      const definitions = this.schemaRecord(schema[key])
      for (const name of Object.keys(definitions).sort()) {
        details.push(
          ...this.schemaNodeDetails(
            `${key}.${name}`,
            this.schemaRecord(definitions[name]),
            depth + 1,
          ),
        )
      }
    }
    for (const key of ["allOf", "anyOf", "oneOf"] as const) {
      const variants = schema[key]
      if (!Array.isArray(variants)) continue
      variants.forEach((variant, index) => {
        const variantSchema = this.schemaRecord(variant)
        const label = prefix === "" ? `${key}[${index}]` : `${prefix}.${key}[${index}]`
        const typeDetail = this.schemaTypeDetail(variantSchema)
        details.push(typeDetail === "" ? label : `${label}: ${typeDetail}`)
        details.push(...this.schemaNodeDetails(prefix, variantSchema, depth + 1))
      })
    }

    return details
  }

  private schemaPropertyEntry(
    path: string,
    name: string,
    schema: Record<string, unknown>,
    required: boolean,
  ): string {
    const details: string[] = []
    const typeDetail = this.schemaTypeDetail(schema)
    if (typeDetail !== "") details.push(typeDetail)
    if (required) details.push("required")
    const enumValues = schema["enum"]
    if (Array.isArray(enumValues) && enumValues.length > 0) {
      details.push(`enum: ${enumValues.map((value) => this.schemaValue(name, value)).join(" | ")}`)
    }
    if ("const" in schema) details.push(`const: ${this.schemaValue(name, schema["const"])}`)
    if ("default" in schema) details.push(`default: ${this.schemaValue(name, schema["default"])}`)

    return details.length === 0 ? `property ${path}` : `property ${path}: ${details.join(", ")}`
  }

  private schemaTypeDetail(schema: Record<string, unknown>): string {
    const parts: string[] = []
    const typeValue = schema["type"]
    if (typeof typeValue === "string" && typeValue.trim() !== "") parts.push(`type ${typeValue}`)
    if (Array.isArray(typeValue)) {
      const types = typeValue.filter(
        (value): value is string => typeof value === "string" && value.trim() !== "",
      )
      if (types.length > 0) parts.push(`type ${types.join("|")}`)
    }
    const reference = schema["$ref"]
    if (typeof reference === "string" && reference.trim() !== "") parts.push(`$ref ${reference}`)
    const items = this.schemaRecord(schema["items"])
    if (Object.keys(items).length > 0) {
      const itemDetail = this.schemaTypeDetail(items)
      parts.push(itemDetail === "" ? "items value" : `items ${itemDetail}`)
    }
    if (parts.length === 0 && "properties" in schema) parts.push("type object")

    return parts.join(" ")
  }

  private schemaValue(name: string, value: unknown): string {
    const rendered = this.schemaLiteral(name, value, 0)

    return rendered.length > 240 ? `${rendered.slice(0, 240).trimEnd()}...` : rendered
  }

  private schemaLiteral(name: string, value: unknown, depth: number): string {
    if (Array.isArray(value)) {
      if (depth >= 8) return "[...]"

      return `[${value.map((item) => this.schemaLiteral(name, item, depth + 1)).join(", ")}]`
    }
    if (typeof value === "object" && value !== null) {
      if (depth >= 8) return "{...}"
      const entries = Object.entries(value).map(
        ([key, entryValue]) =>
          `${JSON.stringify(key)}: ${this.schemaLiteral(key, entryValue, depth + 1)}`,
      )

      return `{${entries.join(", ")}}`
    }
    if (typeof value === "string") {
      if (SecretRedactor.isSecretName(name)) return `"[REDACTED]"`
      const candidate = SecretRedactor.redactExpression(`${name}: ${JSON.stringify(value)}`)
      const prefix = `${name}: `

      return candidate.startsWith(prefix) ? candidate.slice(prefix.length) : JSON.stringify(value)
    }
    if (typeof value === "number" && SecretRedactor.isSecretName(name)) return `"[REDACTED]"`
    if (typeof value === "number" || typeof value === "boolean" || value === null) {
      return JSON.stringify(value)
    }

    return "undefined"
  }

  private schemaRequired(schema: Record<string, unknown>): string[] {
    const required = schema["required"]
    if (!Array.isArray(required)) return []

    return [
      ...new Set(
        required.filter(
          (value): value is string => typeof value === "string" && value.trim() !== "",
        ),
      ),
    ].sort()
  }

  private schemaRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}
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
