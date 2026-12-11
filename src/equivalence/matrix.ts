import { createHash } from "node:crypto"
import type {
  IrBehaviorContract,
  IrCallable,
  IrDataAccess,
  IrElement,
  IrExpression,
  IrFlow,
} from "../analysis/ir"
import type { RuntimeEvidence } from "../runtime/types"
import { GeneratedSpecIdentity } from "../spec"
import type { GeneratedBehaviorContract, GeneratedSourceAnchor, GeneratedSpec } from "../spec"
import type { EquivalenceSource } from "./source"
import {
  EQUIVALENCE_THRESHOLDS,
  type EquivalenceArea,
  type EquivalenceCoverage,
  type EquivalenceLevel,
  type EquivalenceMetrics,
  type EquivalenceReport,
  type EquivalenceRow,
  type EquivalenceScope,
  type EquivalenceStatus,
  type EquivalenceThresholds,
} from "./types"

const BRANCH_NODES = new Set(["if", "switch", "loop", "try", "catch"])
const DETERMINISTIC_CATEGORIES = new Set([
  "node:if",
  "node:switch",
  "node:loop",
  "node:try",
  "node:catch",
  "node:return",
  "node:throw",
  "return",
  "throw",
  "side_effect",
  "data:read",
  "data:write",
  "external",
])

interface MutableArea extends Omit<EquivalenceArea, "row_ids"> {
  row_ids: Set<string>
  required: boolean
}

type AreaSpec = {
  id: string
  level: EquivalenceLevel
  category: string
  label: string
}

type AreaAdder = (area: AreaSpec, rowId: string, required: boolean) => void

export class EquivalenceMatrix {
  static readonly sourceReviewSampleLimit = 120

  static build(
    spec: GeneratedSpec,
    source: EquivalenceSource,
    runtime: RuntimeEvidence | null = null,
  ): EquivalenceReport {
    const areas = new Map<string, MutableArea>()
    const addArea: AreaAdder = (area, rowId, required) => {
      const value = areas.get(area.id) ?? {
        ...area,
        row_ids: new Set<string>(),
        required: false,
      }
      value.row_ids.add(rowId)
      value.required ||= required
      areas.set(area.id, value)
    }
    const sourceElements = new Map(source.nodes.map((element) => [element.id, element]))
    const sourceBehaviorBySymbol = new Map<string, IrBehaviorContract>()
    for (const behavior of source.behaviors) {
      sourceBehaviorBySymbol.set(behavior.symbolId, behavior)
    }
    const outputById = new Map(spec.behaviors.map((behavior) => [behavior.id, behavior]))
    const callableBySymbol = new Map<string, IrCallable>()
    for (const callable of source.callables) {
      callableBySymbol.set(callable.symbolId ?? callable.id, callable)
    }
    const rows = [
      ...this.structuralRows(spec, source, addArea),
      ...this.behaviorRows(
        spec,
        source,
        sourceElements,
        sourceBehaviorBySymbol,
        outputById,
        callableBySymbol,
        addArea,
      ),
      ...this.inventoryRows(source, sourceBehaviorBySymbol, callableBySymbol, addArea),
      ...this.extraRows(spec, source, outputById, addArea),
      ...this.runtimeRows(runtime, source, addArea),
    ]
    const sortedAreas = [...areas.values()]
      .map((area) => ({
        id: area.id,
        level: area.level,
        category: area.category,
        label: area.label,
        required: area.required,
        row_ids: [...area.row_ids].sort(),
      }))
      .sort((left, right) => left.id.localeCompare(right.id))
    const metrics = this.metrics(rows)

    return {
      version: 4,
      snapshot_id: spec.snapshot.id,
      commit: spec.snapshot.commit,
      spec_version: spec.version,
      source_hash: source.hash,
      inventory_hash: source.inventory_hash,
      rows,
      areas: sortedAreas,
      metrics,
      thresholds: this.thresholds(rows, runtime),
      runtime:
        runtime === null
          ? null
          : {
              scenario_id: runtime.scenario.id,
              coverage_hash: runtime.scenario.coverage_hash,
              runtime_hash: createHash("sha256")
                .update(JSON.stringify(runtime), "utf8")
                .digest("hex"),
              callables_total: runtime.metrics.callables_total,
              callables_observed: runtime.metrics.callables_observed,
              behavior_nodes_total: runtime.metrics.behavior_nodes_total,
              behavior_nodes_observed: runtime.metrics.behavior_nodes_observed,
            },
    }
  }

  static coverage(report: EquivalenceReport, rowIds: string[]): EquivalenceCoverage {
    const asked = new Set(rowIds)
    const required = report.areas.filter((area) => area.required && area.row_ids.length > 0)
    const uncovered = required.filter((area) => !area.row_ids.some((id) => asked.has(id)))
    const covered = required.length - uncovered.length
    const percent = required.length === 0 ? 100 : this.percent(covered, required.length)

    return {
      required_areas: required.length,
      covered_areas: covered,
      percent,
      passed: percent >= EQUIVALENCE_THRESHOLDS.question_coverage,
      uncovered,
    }
  }

  static fingerprint(report: EquivalenceReport): string {
    return createHash("sha256").update(JSON.stringify(report), "utf8").digest("hex")
  }

  static reviewRows(
    report: EquivalenceReport,
    limit = EquivalenceMatrix.sourceReviewSampleLimit,
  ): EquivalenceRow[] {
    const discrepancies = report.rows.filter(
      (row) =>
        row.level !== "C" &&
        row.status !== "represented" &&
        row.status !== "redacted_equivalent" &&
        row.source_anchor !== null,
    )
    const rowById = new Map(report.rows.map((row) => [row.id, row]))
    const areaRows = report.areas
      .filter((area) => area.required && area.level !== "C")
      .map((area) =>
        area.row_ids.map((id) => rowById.get(id)).find((row) => row?.source_anchor !== null),
      )
      .filter((row): row is EquivalenceRow => row !== undefined)
    const selected = new Map<string, EquivalenceRow>()
    for (const row of discrepancies) selected.set(row.id, row)
    const categoryRows = new Map<string, EquivalenceRow>()
    for (const row of areaRows) {
      if (categoryRows.has(row.category)) continue
      categoryRows.set(row.category, row)
    }
    const prioritized = [...categoryRows.values(), ...areaRows].sort((left, right) =>
      left.id.localeCompare(right.id),
    )
    const target = Math.max(limit, discrepancies.length)
    for (const row of prioritized) {
      if (selected.size >= target) break
      selected.set(row.id, row)
    }
    return report.rows
      .filter((row) => selected.has(row.id))
      .sort((left, right) => left.id.localeCompare(right.id))
  }

  private static structuralRows(
    spec: GeneratedSpec,
    source: EquivalenceSource,
    addArea: AreaAdder,
  ): EquivalenceRow[] {
    const elements = [
      spec.architecture.system,
      ...spec.architecture.subsystems,
      ...spec.architecture.components,
      ...spec.architecture.interfaces,
      ...spec.architecture.data_stores,
      ...spec.architecture.external_systems,
    ]
    const rows: EquivalenceRow[] = []
    for (const element of elements) {
      const anchor = this.elementAnchor(element.id, element.evidence, spec)
      const status: EquivalenceStatus =
        anchor === null
          ? element.evidence.length === 0
            ? "unknown"
            : "represented"
          : "represented"
      const row: EquivalenceRow = {
        id: `A:${element.id}`,
        level: "A",
        category: "element",
        source_anchor: anchor,
        output_id: element.id,
        expected: `${element.type}:${element.label}`,
        actual: `${element.type}:${element.label}`,
        status,
        redacted: false,
        scope: "production",
        anchor_precision: anchor === null ? "none" : "exact",
      }
      rows.push(row)
      addArea(
        { id: "A:elements", level: "A", category: "structure", label: "Architecture elements" },
        row.id,
        true,
      )
      if (element.type === "interface") {
        addArea(
          {
            id: `A:public-contract:${element.id}`,
            level: "A",
            category: "public-contract",
            label: `Public contract: ${element.label}`,
          },
          row.id,
          true,
        )
      }
    }
    for (const relationship of spec.architecture.relationships) {
      const evidence = relationship.evidence[0]
      const anchor =
        evidence === undefined ? null : this.anchor(evidence.file, evidence.line, evidence.line)
      const row: EquivalenceRow = {
        id: `A:${relationship.id}`,
        level: "A",
        category: "relationship",
        source_anchor: anchor,
        output_id: relationship.id,
        expected: `${relationship.source_id} -> ${relationship.target_id}: ${relationship.type}`,
        actual: `${relationship.source_id} -> ${relationship.target_id}: ${relationship.type}`,
        status: anchor === null ? "unknown" : "represented",
        redacted: false,
        scope: "production",
        anchor_precision: anchor === null ? "none" : "exact",
      }
      rows.push(row)
      addArea(
        {
          id: "A:relationships",
          level: "A",
          category: "relationship",
          label: "Architecture relationships",
        },
        row.id,
        true,
      )
    }
    for (const flow of spec.flows) {
      const sourceFlow = source.flows.find((candidate) => candidate.id === flow.id)
      const anchor = sourceFlow === undefined ? this.flowAnchor(flow) : this.flowAnchor(sourceFlow)
      const expected =
        sourceFlow === undefined
          ? `${flow.entryPointId}: ${flow.steps.length} steps`
          : `${sourceFlow.entryPointId}: ${sourceFlow.steps.length} steps`
      const actual = `${flow.entryPointId}: ${flow.steps.length} steps`
      const status: EquivalenceStatus =
        anchor === null
          ? flow.steps.length === 0
            ? "unknown"
            : "represented"
          : sourceFlow !== undefined &&
              (sourceFlow.entryPointId !== flow.entryPointId ||
                sourceFlow.steps.length !== flow.steps.length)
            ? "wrong"
            : "represented"
      const row: EquivalenceRow = {
        id: `A:${flow.id}`,
        level: "A",
        category: "flow",
        source_anchor: anchor,
        output_id: flow.id,
        expected,
        actual,
        status,
        redacted: false,
        scope: "production",
        anchor_precision: anchor === null ? "none" : "exact",
      }
      rows.push(row)
      addArea(
        { id: "A:flows", level: "A", category: "flow", label: "Entry-point flows" },
        row.id,
        true,
      )
      addArea(
        {
          id: `A:entry-point-group:${flow.entryPointId}`,
          level: "A",
          category: "entry-point-group",
          label: `Entry-point group: ${flow.entryPointId}`,
        },
        row.id,
        true,
      )
    }

    return rows
  }

  private static behaviorRows(
    spec: GeneratedSpec,
    source: EquivalenceSource,
    sourceElements: Map<string, IrElement>,
    sourceBehaviorBySymbol: Map<string, IrBehaviorContract>,
    outputById: Map<string, GeneratedBehaviorContract>,
    callableBySymbol: Map<string, IrCallable>,
    addArea: AreaAdder,
  ): EquivalenceRow[] {
    const rows: EquivalenceRow[] = []
    const outputBySymbol = new Map(
      spec.behaviors.map((behavior) => [behavior.symbol_id, behavior] as const),
    )
    for (const behavior of source.behaviors) {
      const outputId = GeneratedSpecIdentity.behaviorContract(behavior.id)
      const output = outputById.get(outputId) ?? outputBySymbol.get(behavior.symbolId)
      const callable = callableBySymbol.get(behavior.symbolId)
      const scope = callable?.scope ?? "production"
      const owner = behavior.ownerId ?? "unowned"
      const sourceElement = sourceElements.get(behavior.symbolId)
      const anchor = this.behaviorAnchor(behavior)
      const base: AreaSpec[] = [
        {
          id: `B2:callable-family:${owner}`,
          level: "B2",
          category: "callable-family",
          label: `Callable family: ${owner}`,
        },
      ]
      if (sourceElement?.exported === true) {
        base.push({
          id: `B2:public-contract:${owner}`,
          level: "B2",
          category: "public-contract",
          label: `Public behavior contract: ${owner}`,
        })
      }
      for (const entryPoint of behavior.entryPointIds) {
        base.push({
          id: `B2:entry-point-group:${entryPoint}`,
          level: "B2",
          category: "entry-point-group",
          label: `Behavior entry-point group: ${entryPoint}`,
        })
      }
      const required = scope === "production"
      const push = (row: EquivalenceRow, extras: AreaSpec[] = []) => {
        rows.push(row)
        for (const area of [...base, ...extras]) addArea(area, row.id, required)
      }
      const callableRow = this.row(
        behavior.id,
        "callable",
        "callable",
        this.callableText(behavior, callable),
        output?.symbol_id ?? "",
        output === undefined
          ? "missing"
          : output.symbol_id === behavior.symbolId
            ? "represented"
            : "wrong",
        anchor,
        false,
        scope,
      )
      push(callableRow, [
        { id: "B2:callables", level: "B2", category: "callable", label: "Callables" },
      ])
      let mismatch = output === undefined

      for (const [index, parameter] of behavior.parameters.entries()) {
        const actual = output?.parameters[index]
        const expected = this.parameterText(parameter)
        const actualText = actual === undefined ? "" : this.parameterText(actual)
        const status: EquivalenceStatus =
          actual === undefined ? "missing" : expected === actualText ? "represented" : "wrong"
        if (status !== "represented") mismatch = true
        push(
          this.row(
            behavior.id,
            "parameter",
            `parameter:${index}`,
            expected,
            actualText,
            status,
            anchor,
            false,
            scope,
          ),
          [
            {
              id: "B2:parameters",
              level: "B2",
              category: "parameter",
              label: "Parameters",
            },
          ],
        )
      }
      for (const [index, parameter] of (output?.parameters ?? []).entries()) {
        if (index < behavior.parameters.length) continue
        mismatch = true
        push(
          this.row(
            behavior.id,
            "parameter",
            `parameter:extra:${index}`,
            "",
            this.parameterText(parameter),
            "wrong",
            anchor,
            false,
            scope,
          ),
        )
      }
      mismatch =
        this.expressionSet(
          behavior.id,
          "return",
          behavior.returns,
          output?.returns ?? [],
          scope,
          anchor,
          push,
          "B2:returns",
          "return-family",
          "Return family",
        ) || mismatch
      mismatch =
        this.expressionSet(
          behavior.id,
          "throw",
          behavior.throws,
          output?.throws ?? [],
          scope,
          anchor,
          push,
          "B2:errors",
          "error-family",
          "Error family",
        ) || mismatch
      mismatch =
        this.expressionSet(
          behavior.id,
          "side_effect",
          behavior.sideEffects,
          output?.side_effects ?? [],
          scope,
          anchor,
          push,
          "B2:side-effects",
          "side-effect-family",
          "Side-effect family",
        ) || mismatch
      const actualData = (output?.data_access ?? []).map((actual) => ({
        actual,
        used: false,
      }))
      for (const [index, access] of behavior.dataAccess.entries()) {
        const expected = this.dataText(access)
        const match = actualData.find(
          (candidate) =>
            !candidate.used &&
            `${candidate.actual.kind}:${candidate.actual.channel}:${candidate.actual.target}` ===
              expected,
        )
        if (match !== undefined) match.used = true
        const actualText =
          match === undefined
            ? ""
            : `${match.actual.kind}:${match.actual.channel}:${match.actual.target}`
        const status: EquivalenceStatus =
          output === undefined ? "missing" : match === undefined ? "wrong" : "represented"
        if (status !== "represented") mismatch = true
        push(
          this.row(
            behavior.id,
            `data:${access.kind}`,
            `data:${index}`,
            expected,
            actualText,
            status,
            this.dataAnchor(behavior, access, sourceElement),
            false,
            scope,
          ),
          [
            {
              id: `B2:data-channel:${access.channel}`,
              level: "B2",
              category: "data-channel",
              label: `Data channel: ${access.channel}`,
            },
            {
              id: "B2:data-channels",
              level: "B2",
              category: "data-channel",
              label: "Data channels",
            },
          ],
        )
      }
      for (const [index, candidate] of actualData.entries()) {
        if (candidate.used) continue
        mismatch = true
        push(
          this.row(
            behavior.id,
            `data:${candidate.actual.kind}`,
            `data:extra:${index}`,
            "",
            `${candidate.actual.kind}:${candidate.actual.channel}:${candidate.actual.target}`,
            "wrong",
            anchor,
            false,
            scope,
          ),
        )
      }
      for (const [index, target] of behavior.externalCalls.entries()) {
        const actual = output?.external_calls[index] ?? ""
        const status: EquivalenceStatus =
          output === undefined ? "missing" : target === actual ? "represented" : "wrong"
        if (status !== "represented") mismatch = true
        push(
          this.row(
            behavior.id,
            "external",
            `external:${index}`,
            target,
            actual,
            status,
            this.externalAnchor(behavior, target, anchor),
            false,
            scope,
          ),
          [
            {
              id: `B2:external-boundary:${target}`,
              level: "B2",
              category: "external-boundary",
              label: `External boundary: ${target}`,
            },
            {
              id: "B2:external-boundaries",
              level: "B2",
              category: "external-boundary",
              label: "External boundaries",
            },
          ],
        )
      }
      mismatch = this.nodeSet(behavior, output, scope, push) || mismatch
      mismatch = this.edgeSet(behavior, output, scope, anchor, push) || mismatch
      for (const [index, unknown] of behavior.unknowns.entries()) {
        const actual = output?.unknowns[index] ?? ""
        const status: EquivalenceStatus =
          actual === "" ? "unknown" : actual === unknown ? "represented" : "wrong"
        push(
          this.row(
            behavior.id,
            "unknown",
            `unknown:${index}`,
            unknown,
            actual,
            status,
            anchor,
            false,
            scope,
          ),
          [
            {
              id: "B2:unknowns",
              level: "B2",
              category: "unknown",
              label: "Behavior unknowns",
            },
          ],
        )
      }
      if (mismatch) callableRow.status = "wrong"
    }

    return rows
  }

  private static runtimeRows(
    runtime: RuntimeEvidence | null,
    source: EquivalenceSource,
    addArea: AreaAdder,
  ): EquivalenceRow[] {
    if (runtime === null) return []
    const rows: EquivalenceRow[] = []
    const callableObservations = new Map(runtime.callables.map((entry) => [entry.id, entry]))
    for (const callable of source.callables) {
      if (callable.scope !== "production") continue
      const observation = callableObservations.get(callable.id)
      const observed = observation?.observed === true
      const row: EquivalenceRow = {
        id: `C:runtime-callable:${callable.id}`,
        level: "C",
        category: "runtime:callable",
        source_anchor: this.callableAnchor(callable),
        output_id: callable.symbolId,
        expected: `callable executed: ${callable.symbolId ?? callable.id}`,
        actual: observed ? "observed" : "unobserved",
        status: observed ? "represented" : "unknown",
        redacted: false,
        scope: callable.scope,
        anchor_precision: "exact",
      }
      rows.push(row)
      addArea(
        {
          id: `C:runtime-family:${callable.ownerId ?? "unowned"}`,
          level: "C",
          category: "runtime-callable-family",
          label: `Runtime callable family: ${callable.ownerId ?? "unowned"}`,
        },
        row.id,
        true,
      )
    }
    const scopeBySymbol = new Map(
      source.callables.map((callable) => [callable.symbolId ?? callable.id, callable.scope]),
    )
    const nodeObservations = new Map(runtime.behavior_nodes.map((entry) => [entry.id, entry]))
    for (const behavior of source.behaviors) {
      const scope = scopeBySymbol.get(behavior.symbolId) ?? "production"
      if (scope !== "production") continue
      for (const node of behavior.nodes) {
        const observation = nodeObservations.get(`${behavior.id}#${node.id}`)
        const observed = observation?.observed === true
        const row: EquivalenceRow = {
          id: `C:runtime-node:${behavior.id}#${node.id}`,
          level: "C",
          category: "runtime:node",
          source_anchor: this.toAnchor(node.anchor),
          output_id: behavior.id,
          expected: `behavior node executed: ${node.kind}`,
          actual: observed ? "observed" : "unobserved",
          status: observed ? "represented" : "unknown",
          redacted: false,
          scope,
          anchor_precision: "exact",
        }
        rows.push(row)
        addArea(
          {
            id: `C:runtime-behavior-family:${behavior.ownerId ?? "unowned"}`,
            level: "C",
            category: "runtime-behavior-family",
            label: `Runtime behavior family: ${behavior.ownerId ?? "unowned"}`,
          },
          row.id,
          true,
        )
      }
    }

    return rows
  }

  private static inventoryRows(
    source: EquivalenceSource,
    sourceBehaviorBySymbol: Map<string, IrBehaviorContract>,
    callableBySymbol: Map<string, IrCallable>,
    addArea: AreaAdder,
  ): EquivalenceRow[] {
    const rows: EquivalenceRow[] = []
    for (const callable of source.callables) {
      if (sourceBehaviorBySymbol.has(callable.symbolId ?? callable.id)) continue
      const row = this.row(
        callable.id,
        "callable",
        "inventory",
        this.callableTextFromCensus(callable),
        "",
        "missing",
        this.callableAnchor(callable),
        false,
        callable.scope,
      )
      rows.push(row)
      addArea(
        {
          id: `B2:callable-family:${callable.ownerId ?? "unowned"}`,
          level: "B2",
          category: "callable-family",
          label: `Callable family: ${callable.ownerId ?? "unowned"}`,
        },
        row.id,
        callable.scope === "production",
      )
      addArea(
        { id: "B2:callables", level: "B2", category: "callable", label: "Callables" },
        row.id,
        callable.scope === "production",
      )
    }

    return rows
  }

  private static extraRows(
    spec: GeneratedSpec,
    source: EquivalenceSource,
    outputById: Map<string, GeneratedBehaviorContract>,
    addArea: AreaAdder,
  ): EquivalenceRow[] {
    const sourceIds = new Set(
      source.behaviors.flatMap((behavior) => [
        GeneratedSpecIdentity.behaviorContract(behavior.id),
        behavior.symbolId,
      ]),
    )
    const rows: EquivalenceRow[] = []
    for (const behavior of spec.behaviors) {
      if (sourceIds.has(behavior.id) || sourceIds.has(behavior.symbol_id)) continue
      if (outputById.get(behavior.id) === undefined) continue
      const row = this.row(
        behavior.id,
        "callable",
        "extra",
        "",
        behavior.symbol_id,
        "wrong",
        null,
        false,
        "production",
      )
      rows.push(row)
      addArea(
        { id: "B2:elements", level: "B2", category: "callable", label: "Extra callables" },
        row.id,
        true,
      )
    }

    return rows
  }

  private static expressionSet(
    behaviorId: string,
    category: "return" | "throw" | "side_effect",
    source: IrExpression[],
    actual: GeneratedBehaviorContract["returns"],
    scope: EquivalenceScope,
    fallbackAnchor: GeneratedSourceAnchor | null,
    push: (row: EquivalenceRow, extras?: AreaSpec[]) => void,
    areaId: string,
    areaCategory: string,
    areaLabel: string,
  ): boolean {
    let mismatch = false
    for (const [index, expression] of source.entries()) {
      const target = actual[index]
      const sourceExpression = this.sourceExpression(expression)
      const targetExpression =
        target === undefined
          ? null
          : {
              text: target.text,
              anchor: target.anchor,
              fingerprint: target.fingerprint,
              redacted: target.redacted,
            }
      const status = this.expressionStatus(sourceExpression, targetExpression)
      if (status !== "represented" && status !== "redacted_equivalent") mismatch = true
      push(
        this.row(
          behaviorId,
          category,
          `${category}:${index}`,
          sourceExpression.text,
          targetExpression?.text ?? "",
          status,
          sourceExpression.anchor ?? fallbackAnchor,
          status === "redacted_equivalent",
          scope,
        ),
        [{ id: areaId, level: "B2", category: areaCategory, label: areaLabel }],
      )
    }
    for (const [index, target] of actual.entries()) {
      if (index < source.length) continue
      mismatch = true
      push(
        this.row(
          behaviorId,
          category,
          `${category}:extra:${index}`,
          "",
          target.text,
          "wrong",
          target.anchor,
          false,
          scope,
        ),
        [{ id: areaId, level: "B2", category: areaCategory, label: areaLabel }],
      )
    }

    return mismatch
  }

  private static nodeSet(
    behavior: IrBehaviorContract,
    output: GeneratedBehaviorContract | undefined,
    scope: EquivalenceScope,
    push: (row: EquivalenceRow, extras?: AreaSpec[]) => void,
  ): boolean {
    let mismatch = false
    const actual = new Map((output?.nodes ?? []).map((node) => [node.id, node]))
    for (const node of behavior.nodes) {
      const target = actual.get(node.id)
      const sourceText = node.text === null ? null : this.sourceExpression(node.text)
      const targetText =
        target?.text === null || target === undefined
          ? null
          : {
              text: target.text.text,
              anchor: target.text.anchor,
              fingerprint: target.text.fingerprint,
              redacted: target.text.redacted,
            }
      const textStatus =
        sourceText === null && targetText === null
          ? "represented"
          : sourceText !== null && targetText !== null
            ? this.expressionStatus(sourceText, targetText)
            : target === undefined
              ? "missing"
              : "wrong"
      const status =
        target === undefined
          ? "missing"
          : node.kind !== target.kind || textStatus !== "represented"
            ? textStatus === "redacted_equivalent" && node.kind === target.kind
              ? "redacted_equivalent"
              : "wrong"
            : "represented"
      if (status !== "represented" && status !== "redacted_equivalent") mismatch = true
      const extras: AreaSpec[] = []
      if (BRANCH_NODES.has(node.kind)) {
        extras.push({
          id: "B2:branches",
          level: "B2",
          category: "branch-family",
          label: "Branch family",
        })
      }
      if (node.kind === "return") {
        extras.push({
          id: "B2:returns",
          level: "B2",
          category: "return-family",
          label: "Return family",
        })
      }
      if (node.kind === "throw") {
        extras.push({
          id: "B2:errors",
          level: "B2",
          category: "error-family",
          label: "Error family",
        })
      }
      if (node.kind === "read" || node.kind === "write") {
        extras.push({
          id: "B2:data-channels",
          level: "B2",
          category: "data-channel",
          label: "Data channels",
        })
      }
      if (node.kind === "external") {
        extras.push({
          id: "B2:external-boundaries",
          level: "B2",
          category: "external-boundary",
          label: "External boundaries",
        })
      }
      push(
        this.row(
          behavior.id,
          `node:${node.kind}`,
          `node:${node.id}`,
          node.kind,
          target?.kind ?? "",
          status,
          this.toAnchor(node.anchor),
          status === "redacted_equivalent",
          scope,
        ),
        extras,
      )
    }
    for (const target of output?.nodes ?? []) {
      if (behavior.nodes.some((node) => node.id === target.id)) continue
      mismatch = true
      push(
        this.row(
          behavior.id,
          `node:${target.kind}`,
          `node:extra:${target.id}`,
          "",
          target.kind,
          "wrong",
          target.anchor,
          false,
          scope,
        ),
      )
    }

    return mismatch
  }

  private static edgeSet(
    behavior: IrBehaviorContract,
    output: GeneratedBehaviorContract | undefined,
    scope: EquivalenceScope,
    anchor: GeneratedSourceAnchor | null,
    push: (row: EquivalenceRow, extras?: AreaSpec[]) => void,
  ): boolean {
    let mismatch = false
    const actual = new Set(
      (output?.edges ?? []).map(
        (edge) => `${edge.source_id}\u0000${edge.target_id}\u0000${edge.label ?? ""}`,
      ),
    )
    for (const [index, edge] of behavior.edges.entries()) {
      const key = `${edge.sourceId}\u0000${edge.targetId}\u0000${edge.label ?? ""}`
      const status: EquivalenceStatus = actual.has(key) ? "represented" : "missing"
      if (status !== "represented") mismatch = true
      push(
        this.row(
          behavior.id,
          "edge",
          `edge:${index}`,
          `${edge.sourceId} -> ${edge.targetId}`,
          output === undefined
            ? ""
            : status === "represented"
              ? `${edge.sourceId} -> ${edge.targetId}`
              : "",
          status,
          anchor,
          false,
          scope,
        ),
        [
          {
            id: "B2:control-flow",
            level: "B2",
            category: "control-flow",
            label: "Control-flow edges",
          },
        ],
      )
    }
    return mismatch
  }

  private static row(
    behaviorId: string,
    category: string,
    key: string,
    expected: string,
    actual: string,
    status: EquivalenceStatus,
    anchor: GeneratedSourceAnchor | null,
    redacted: boolean,
    scope: EquivalenceScope,
  ): EquivalenceRow {
    return {
      id: `B2:${behaviorId}:${category}:${key}`,
      level: "B2",
      category,
      source_anchor: anchor,
      output_id: behaviorId,
      expected,
      actual,
      status,
      redacted,
      scope,
      anchor_precision: anchor === null ? "none" : "exact",
    }
  }

  private static metrics(rows: EquivalenceRow[]): EquivalenceMetrics {
    const byLevel: EquivalenceMetrics["by_level"] = {
      A: { total: 0, represented: 0, missing: 0 },
      B2: { total: 0, represented: 0, missing: 0 },
      C: { total: 0, represented: 0, missing: 0 },
    }
    for (const row of rows) {
      byLevel[row.level].total++
      if (row.status === "represented" || row.status === "redacted_equivalent") {
        byLevel[row.level].represented++
      }
      if (row.status === "missing") byLevel[row.level].missing++
    }

    return {
      total: rows.length,
      represented: rows.filter(
        (row) => row.status === "represented" || row.status === "redacted_equivalent",
      ).length,
      missing: rows.filter((row) => row.status === "missing").length,
      wrong: rows.filter((row) => row.status === "wrong").length,
      unknown: rows.filter((row) => row.status === "unknown").length,
      not_applicable: rows.filter((row) => row.status === "not_applicable").length,
      redacted_equivalent: rows.filter((row) => row.status === "redacted_equivalent").length,
      by_level: byLevel,
    }
  }

  private static thresholds(
    rows: EquivalenceRow[],
    runtime: RuntimeEvidence | null,
  ): EquivalenceThresholds {
    const a = rows.filter((row) => row.level === "A")
    const runtimeCallables = rows.filter(
      (row) => row.level === "C" && row.category === "runtime:callable",
    )
    const runtimeBehavior = rows.filter(
      (row) => row.level === "C" && row.category === "runtime:node",
    )
    const callable = rows.filter(
      (row) => row.level === "B2" && row.category === "callable" && row.scope === "production",
    )
    const deterministic = rows.filter(
      (row) =>
        row.level === "B2" &&
        row.scope === "production" &&
        DETERMINISTIC_CATEGORIES.has(row.category),
    )
    const inventory = this.percent(
      a.filter((row) => row.status === "represented" || row.status === "redacted_equivalent")
        .length,
      a.length,
    )
    const behavior = this.percent(
      callable.filter(
        (row) =>
          row.status === "represented" ||
          row.status === "redacted_equivalent" ||
          row.status === "unknown",
      ).length,
      callable.length,
    )
    const deterministicCoverage = this.percent(
      deterministic.filter(
        (row) => row.status === "represented" || row.status === "redacted_equivalent",
      ).length,
      deterministic.length,
    )

    const callableClassification =
      runtime === null
        ? null
        : this.percent(
            runtimeCallables.filter(
              (row) =>
                row.status === "represented" ||
                row.status === "redacted_equivalent" ||
                row.status === "unknown",
            ).length,
            runtimeCallables.length,
          )
    const behaviorClassification =
      runtime === null
        ? null
        : this.percent(
            runtimeBehavior.filter(
              (row) =>
                row.status === "represented" ||
                row.status === "redacted_equivalent" ||
                row.status === "unknown",
            ).length,
            runtimeBehavior.length,
          )
    const runtimeMismatch =
      runtime === null
        ? null
        : runtimeCallables.filter((row) => row.status === "wrong").length +
          runtimeBehavior.filter((row) => row.status === "wrong").length
    const runtimePassed =
      runtime === null
        ? null
        : (callableClassification ?? 0) >= EQUIVALENCE_THRESHOLDS.runtime_classification &&
          (behaviorClassification ?? 0) >= EQUIVALENCE_THRESHOLDS.runtime_classification &&
          (runtimeMismatch ?? 0) <= EQUIVALENCE_THRESHOLDS.runtime_mismatch

    return {
      inventory_parity: inventory,
      b2_callable_coverage: behavior,
      deterministic_coverage: deterministicCoverage,
      runtime_callable_classification: callableClassification,
      runtime_behavior_classification: behaviorClassification,
      runtime_mismatch: runtimeMismatch,
      runtime_passed: runtimePassed,
      passed:
        inventory >= EQUIVALENCE_THRESHOLDS.inventory_parity &&
        behavior >= EQUIVALENCE_THRESHOLDS.b2_callable_coverage &&
        deterministicCoverage >= EQUIVALENCE_THRESHOLDS.deterministic_coverage &&
        runtimePassed !== false,
    }
  }

  private static expressionStatus(
    source: { text: string; anchor: GeneratedSourceAnchor; fingerprint: string; redacted: boolean },
    actual: {
      text: string
      anchor: GeneratedSourceAnchor
      fingerprint: string
      redacted: boolean
    } | null,
  ): EquivalenceStatus {
    if (actual === null) return "missing"
    if (
      source.text !== actual.text ||
      source.fingerprint !== actual.fingerprint ||
      !this.anchorEqual(source.anchor, actual.anchor)
    ) {
      return "wrong"
    }
    return source.redacted && actual.redacted ? "redacted_equivalent" : "represented"
  }

  private static parameterText(parameter: {
    name: string
    type: string
    optional: boolean
    rest: boolean
    default_value?: string | null
    defaultValue?: string | null
  }): string {
    const defaultValue = parameter.default_value ?? parameter.defaultValue ?? null
    return `${parameter.name}:${parameter.type}:${parameter.optional ? "optional" : "required"}:${parameter.rest ? "rest" : "not-rest"}:${defaultValue ?? ""}`
  }

  private static dataText(access: IrDataAccess): string {
    return `${access.kind}:${access.channel}:${access.target ?? access.channel}`
  }

  private static callableText(
    behavior: IrBehaviorContract | GeneratedBehaviorContract,
    callable: IrCallable | undefined,
  ): string {
    if (callable !== undefined) return this.callableTextFromCensus(callable)
    return "symbolId" in behavior ? behavior.symbolId : behavior.symbol_id
  }

  private static callableTextFromCensus(callable: IrCallable): string {
    return `${callable.kind}:${callable.qualifiedName ?? callable.name ?? callable.id}`
  }

  private static callableAnchor(callable: IrCallable): GeneratedSourceAnchor {
    return {
      file: callable.filePath,
      start_line: callable.startLine,
      start_column: callable.startColumn,
      end_line: callable.endLine,
      end_column: callable.endColumn,
    }
  }

  private static behaviorAnchor(behavior: IrBehaviorContract): GeneratedSourceAnchor | null {
    const anchor = behavior.evidence[0] ?? behavior.nodes[0]?.anchor
    return anchor === undefined ? null : this.toAnchor(anchor)
  }

  private static dataAnchor(
    behavior: IrBehaviorContract,
    access: IrDataAccess,
    element: IrElement | undefined,
  ): GeneratedSourceAnchor | null {
    const node = behavior.nodes.find(
      (candidate) =>
        (candidate.kind === "read" || candidate.kind === "write") &&
        candidate.anchor.startLine === access.line &&
        (candidate.text === null || candidate.text.text.includes(access.source)),
    )
    if (node !== undefined) return this.toAnchor(node.anchor)
    if (element === undefined) return this.behaviorAnchor(behavior)
    return {
      file: element.filePath,
      start_line: access.line,
      start_column: 1,
      end_line: access.line,
      end_column: 1,
    }
  }

  private static externalAnchor(
    behavior: IrBehaviorContract,
    target: string,
    fallback: GeneratedSourceAnchor | null,
  ): GeneratedSourceAnchor | null {
    const exact = behavior.nodes.find(
      (candidate) =>
        candidate.kind === "call" &&
        candidate.text !== null &&
        candidate.text.text.includes(target),
    )
    const external = behavior.nodes.find((candidate) => candidate.kind === "external")
    const node = exact ?? external
    return node === undefined ? fallback : this.toAnchor(node.anchor)
  }

  private static flowAnchor(flow: IrFlow): GeneratedSourceAnchor | null {
    const step = flow.steps[0]
    return step === undefined ? null : this.anchor(step.filePath, step.line, step.line)
  }

  private static elementAnchor(
    id: string,
    evidence: string[],
    spec: GeneratedSpec,
  ): GeneratedSourceAnchor | null {
    const identifier = evidence[0]
    if (identifier === undefined) return null
    const symbol = spec.implementation.symbols.find((candidate) => candidate.id === identifier)
    if (symbol !== undefined) {
      return this.anchorFromImplementation(symbol.file_id, symbol.start_line, symbol.end_line, spec)
    }
    const file = spec.implementation.files.find((candidate) => candidate.id === identifier)
    if (file !== undefined) return this.anchor(file.path, 1, 1)
    return null
  }

  private static anchorFromImplementation(
    fileId: string,
    startLine: number,
    endLine: number,
    spec: GeneratedSpec,
  ): GeneratedSourceAnchor | null {
    const file = spec.implementation.files.find((candidate) => candidate.id === fileId)
    return file === undefined ? null : this.anchor(file.path, startLine, endLine)
  }

  private static anchor(file: string, startLine: number, endLine: number): GeneratedSourceAnchor {
    return {
      file,
      start_line: Math.max(1, startLine),
      start_column: 1,
      end_line: Math.max(1, endLine),
      end_column: 1,
    }
  }

  private static toAnchor(anchor: {
    filePath: string
    startLine: number
    startColumn: number
    endLine: number
    endColumn: number
  }): GeneratedSourceAnchor {
    return {
      file: anchor.filePath,
      start_line: anchor.startLine,
      start_column: anchor.startColumn,
      end_line: anchor.endLine,
      end_column: anchor.endColumn,
    }
  }

  private static sourceExpression(expression: IrExpression): {
    text: string
    anchor: GeneratedSourceAnchor
    fingerprint: string
    redacted: boolean
  } {
    return {
      text: expression.text,
      anchor: this.toAnchor(expression.anchor),
      fingerprint: expression.fingerprint,
      redacted: expression.redacted,
    }
  }

  private static anchorEqual(left: GeneratedSourceAnchor, right: GeneratedSourceAnchor): boolean {
    return (
      left.file === right.file &&
      left.start_line === right.start_line &&
      left.start_column === right.start_column &&
      left.end_line === right.end_line &&
      left.end_column === right.end_column
    )
  }

  private static percent(value: number, total: number): number {
    if (total === 0) return 100
    return Math.round((value / total) * 10000) / 100
  }
}
