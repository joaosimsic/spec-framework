import type {
  WorkbenchEntryPoint,
  WorkbenchFlow,
  WorkbenchSystemImplementation,
  WorkbenchSystemNode,
} from "../../types"
import { HumanLabel } from "./human-label"
import { PipelineAccessGroups } from "./pipeline-access"
import type { PipelineBoundedPath, PipelineItem, PipelineStep } from "./pipeline-types"

const GROUP_ORDER = [
  "cli",
  "http_route",
  "library_api",
  "application_main",
  "event_handler",
] as const

export class PipelineModel {
  static build(
    flows: WorkbenchFlow[],
    entryPoints: WorkbenchEntryPoint[],
    implementation: WorkbenchSystemImplementation,
    nodes: WorkbenchSystemNode[],
  ): PipelineItem[] {
    const entryById = new Map(entryPoints.map((entry) => [entry.id, entry] as const))
    const nodeById = new Map(nodes.map((node) => [node.id, node] as const))
    const conceptualByImplementation = new Map(
      implementation.mappings.map(
        (mapping) => [mapping.implementation_id, mapping.conceptual_id] as const,
      ),
    )
    const implementationById = new Map(
      [...implementation.files, ...implementation.symbols].map((node) => [node.id, node] as const),
    )

    return flows
      .map((flow) => {
        const entryPoint = entryById.get(flow.entryPointId) ?? null
        const kind = PipelineModel.kind(flow, entryPoint)
        const steps = flow.steps.map((step, index) =>
          PipelineModel.step(step, index, conceptualByImplementation, implementationById, nodeById),
        )

        return {
          id: flow.id,
          entryPointId: flow.entryPointId,
          label: PipelineModel.label(flow, entryPoint),
          kind,
          kindLabel: PipelineModel.kindLabel(kind),
          sourcePath: entryPoint?.metadata["path"] ?? flow.steps[0]?.filePath ?? "",
          sourceLine: flow.steps[0]?.line ?? 0,
          steps,
          paths: PipelineModel.boundedPaths(
            flow,
            conceptualByImplementation,
            implementationById,
            nodeById,
          ),
          pathCount: flow.paths?.length ?? 1,
          capabilityCount: new Set(steps.map((step) => step.nodeId)).size,
          inputs: PipelineAccessGroups.build(flow.sources),
          outputs: PipelineAccessGroups.build(flow.sinks),
          unknowns: flow.unknowns.map(HumanLabel.unknown),
          limits: flow.limitsReached,
          entryPoint,
        }
      })
      .sort((left, right) => {
        const order = GROUP_ORDER.indexOf(left.kind) - GROUP_ORDER.indexOf(right.kind)

        return order !== 0 ? order : left.label.localeCompare(right.label)
      })
  }

  static grouped(
    items: PipelineItem[],
  ): Array<{ key: (typeof GROUP_ORDER)[number]; label: string; items: PipelineItem[] }> {
    return GROUP_ORDER.map((key) => ({
      key,
      label: PipelineModel.kindLabel(key),
      items: items.filter((item) => item.kind === key),
    })).filter((group) => group.items.length > 0)
  }

  static filter(items: PipelineItem[], query: string): PipelineItem[] {
    const value = query.trim().toLowerCase()
    if (value === "") return items

    return items.filter((item) =>
      [item.label, item.kindLabel, item.sourcePath, ...item.steps.map((step) => step.label)]
        .join(" ")
        .toLowerCase()
        .includes(value),
    )
  }

  static resolve(items: PipelineItem[], selectedId: string | null): PipelineItem | null {
    return items.find((item) => item.id === selectedId) ?? items[0] ?? null
  }

  static stepByNodeRef(item: PipelineItem, ref: string | null): PipelineStep | null {
    if (ref === null) return null

    const matching = item.steps.find((step) => step.nodeId === ref || step.symbolId === ref)

    return matching ?? null
  }

  static sourceTarget(
    item: PipelineItem,
    selectedStep: PipelineStep | null,
  ): { path: string; line: number } | null {
    const target = selectedStep ?? item.steps[0]
    if (target === undefined || target.filePath === "") return null

    return { path: target.filePath, line: target.line }
  }

  private static boundedPaths(
    flow: WorkbenchFlow,
    conceptualByImplementation: Map<string, string>,
    implementationById: Map<string, WorkbenchSystemNode>,
    nodeById: Map<string, WorkbenchSystemNode>,
  ): PipelineBoundedPath[] {
    const boundedPaths = flow.paths ?? []

    return boundedPaths.map((path) => ({
      id: path.id,
      steps: path.steps.map((pathStep, index) => {
        const resolved = PipelineModel.step(
          pathStep,
          index,
          conceptualByImplementation,
          implementationById,
          nodeById,
        )

        return { label: resolved.label, nodeId: resolved.nodeId }
      }),
    }))
  }

  private static kind(
    flow: WorkbenchFlow,
    entryPoint: WorkbenchEntryPoint | null,
  ): PipelineItem["kind"] {
    if (entryPoint !== null) return entryPoint.kind
    if (flow.entryPointId.startsWith("ENTRY-http-")) return "http_route"
    if (flow.entryPointId.startsWith("ENTRY-library_api-")) return "library_api"
    if (flow.entryPointId.startsWith("ENTRY-application_main-")) return "application_main"
    if (flow.entryPointId.startsWith("ENTRY-event_handler-")) return "event_handler"

    return "cli"
  }

  private static label(flow: WorkbenchFlow, entryPoint: WorkbenchEntryPoint | null): string {
    if (entryPoint !== null && entryPoint.label.trim() !== "") return entryPoint.label
    const separator = flow.entryPointId.indexOf("#")
    if (separator !== -1) return flow.entryPointId.slice(separator + 1)
    const withoutKind = flow.entryPointId.replace(/^ENTRY-[^-]+-/, "")
    if (withoutKind !== flow.entryPointId) {
      return withoutKind === "" ? "Untitled pipeline" : withoutKind
    }

    return HumanLabel.fromId(flow.entryPointId, "Untitled pipeline")
  }

  private static kindLabel(kind: PipelineItem["kind"]): string {
    if (kind === "cli") return "CLI"
    if (kind === "http_route") return "HTTP"
    if (kind === "library_api") return "Library API"
    if (kind === "application_main") return "Application"

    return "Event handler"
  }

  private static step(
    step: WorkbenchFlow["steps"][number],
    index: number,
    conceptualByImplementation: Map<string, string>,
    implementationById: Map<string, WorkbenchSystemNode>,
    nodeById: Map<string, WorkbenchSystemNode>,
  ): PipelineStep {
    const conceptualId = conceptualByImplementation.get(step.nodeId)
    const conceptual = conceptualId === undefined ? undefined : nodeById.get(conceptualId)
    const implementation = implementationById.get(step.nodeId)
    const node = conceptual ?? implementation

    return {
      id: `${step.nodeId}:${index}`,
      index,
      nodeId: conceptual?.id ?? step.nodeId,
      symbolId: step.nodeId,
      label: node?.label ?? HumanLabel.fromId(step.nodeId, "Unknown capability"),
      kind: node?.kind ?? "symbol",
      kindLabel: node?.kind_label ?? "Symbol",
      filePath: step.filePath,
      line: step.line,
      summary: conceptual?.summary ?? "",
    }
  }
}
