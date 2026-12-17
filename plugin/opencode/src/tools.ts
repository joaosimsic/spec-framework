import {
  fail,
  formatAnalyze,
  formatCheck,
  formatContext,
  formatQuery,
  formatStatus,
  ok,
  redactInternalIds,
  SpecPluginService,
  type PluginFailure,
  type PluginWorkbenchRegistry,
  type Result,
} from "@spec-framework/cli/plugin"
import { defineTool, type ToolDefinition } from "./tool"
import { z } from "zod"
import type {
  DesignOperation,
  InterviewGateService,
  InterviewService,
  RefinementService,
  RefinementUsage,
} from "@spec-framework/cli/plugin"
import { interviewTools } from "./interview-tools"
import { refinementTools } from "./refinement-tools"

export interface SpecToolDependencies {
  service(target: string): SpecPluginService
  refinement(target: string): RefinementService
  interview(target: string): InterviewService
  interviewGate(target: string): InterviewGateService
  usage?: (runId: string, sessionID: string) => Promise<RefinementUsage | null>
  startAutonomous?: (directory: string, runId: string) => void
  workbench: PluginWorkbenchRegistry
}

export function specTools(dependencies: SpecToolDependencies): Record<string, ToolDefinition> {
  const service = (directory: string) => dependencies.service(directory)

  return {
    spec_status: defineTool({
      description:
        "Show generated project, snapshot, architecture, flow, finding, and unknown counts.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).status()
        if (error !== null || view === null) return failure(error)
        return { content: formatStatus(view) }
      },
    }),

    spec_context: defineTool({
      description: "Return bounded generated-spec context.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).context()
        if (error !== null || view === null) return failure(error)
        return { content: formatContext(view) }
      },
    }),

    spec_query: defineTool({
      description: "Query generated architecture elements by name, id, or kind.",
      input: {
        name: z.string().optional().describe("Element label"),
        ref: z.string().optional().describe("Generated element id"),
        kind: z.string().optional().describe("Element kind"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).query(args)
        if (error !== null || view === null) return failure(error)
        return { content: formatQuery(view) }
      },
    }),

    spec_behavior: defineTool({
      description:
        "Read generated behavior outlines and type/value definitions by symbol, owner, or name.",
      input: {
        name: z.string().optional().describe("Symbol, owner, or definition name"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).behaviors(args)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_flows: defineTool({
      description: "List generated static flows.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).flows()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_findings: defineTool({
      description: "List generated architectural findings.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).findings()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_boundaries: defineTool({
      description:
        "List generated directional boundary endpoints and crossings by name, channel, or role.",
      input: {
        name: z.string().optional().describe("Endpoint, crossing, owner, or target name"),
        channel: z
          .enum([
            "database",
            "filesystem",
            "http",
            "https",
            "environment",
            "queue",
            "cli",
            "stdin",
            "stdout",
            "stderr",
            "process",
            "library",
            "unknown",
          ])
          .optional()
          .describe("Boundary channel"),
        role: z.enum(["source", "sink"]).optional().describe("Boundary role"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).boundaries(args)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_lineage: defineTool({
      description:
        "List generated branch-aware lineage nodes and paths by name, entry point, or status.",
      input: {
        name: z.string().optional().describe("Path, node, crossing, or status name"),
        entry_point: z.string().optional().describe("Entry point id fragment"),
        status: z.enum(["complete", "unresolved", "truncated"]).optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).lineage(args)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_snapshots: defineTool({
      description: "List generated analysis snapshots.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).snapshots()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_runtime_list: defineTool({
      description:
        "List redacted local and promoted runtime capture sessions with integrity and staleness.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).runtimeCaptures()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_runtime_show: defineTool({
      description:
        "Read one redacted runtime capture session and its observations from local or promoted artifacts.",
      input: {
        scenario_id: z.string(),
        session_id: z.string(),
        source: z
          .enum(["local", "promoted"])
          .optional()
          .describe("Artifact source; defaults to local"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).runtimeCapture(
          args.scenario_id,
          args.session_id,
          args.source ?? "local",
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_runtime_findings: defineTool({
      description:
        "List read-only deterministic runtime reconciliation findings from valid, current local and promoted capture artifacts. Does not launch capture or change annotations.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).runtimeFindings()
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_equivalence: defineTool({
      description: "Build the deterministic A/B2/C equivalence matrix for the generated spec.",
      input: {
        offset: z.number().int().min(0).optional(),
        limit: z.number().int().min(1).max(200).optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalence()
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 50
        const rows = view.rows.slice(offset, offset + limit)
        return {
          content: JSON.stringify(
            {
              snapshot_id: view.snapshot_id,
              commit: view.commit,
              spec_version: view.spec_version,
              metrics: view.metrics,
              offset,
              total: view.rows.length,
              next_offset: offset + rows.length < view.rows.length ? offset + rows.length : null,
              rows,
            },
            null,
            2,
          ),
        }
      },
    }),

    spec_equivalence_source_list: defineTool({
      description: "List snapshot source files for the source-only equivalence reader.",
      input: { query: z.string().optional() },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalenceSourceList(
          args.query ?? "",
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_equivalence_source_read: defineTool({
      description:
        "Read redacted snapshot source for the source-only equivalence reader. Page when truncated.",
      input: {
        path: z.string(),
        start_line: z.number().int().positive().optional(),
        end_line: z.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalenceSourceRead(
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_equivalence_source_search: defineTool({
      description: "Search redacted snapshot source for the source-only equivalence reader.",
      input: { query: z.string() },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalenceSourceSearch(args.query)
        if (error !== null || view === null) return failure(error)
        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate: defineTool({
      description: "Validate generated spec schema and references.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).validate()
        if (error !== null || view === null) return failure(error)
        return { content: formatCheck(view) }
      },
    }),

    spec_analyze: defineTool({
      description: "Start a generated analysis job for the current project.",
      input: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).analyze()
        if (error !== null || view === null) return failure(error)
        return { content: formatAnalyze(view) }
      },
    }),

    spec_workbench: defineTool({
      description: "Start the workbench and return its URL.",
      input: {},
      async execute(_args, context) {
        const [url, openError] = await dependencies.workbench.open(context.directory)
        if (openError !== null || url === null) {
          return { content: openError ?? "workbench did not start" }
        }
        return { content: `workbench: ${url}\ninitial view: Map` }
      },
    }),

    spec_design_view: defineTool({
      description: "Show the target design (design/architecture.json) and every recorded proposal.",
      input: {},
      async execute(_args, context) {
        const [view, viewError] = await service(context.directory).designTarget()
        if (viewError !== null || view === null) return failure(viewError)
        const [proposals, proposalsError] = await service(context.directory).designProposals()
        if (proposalsError !== null || proposals === null) return failure(proposalsError)

        return {
          content: `${JSON.stringify(view.design, null, 2)}\n\nproposals:\n${JSON.stringify(proposals, null, 2)}`,
        }
      },
    }),

    spec_design_propose: defineTool({
      description:
        "Draft one target-design change as a pending proposal. A human accepts or rejects it in the workbench; the design file is never changed by this tool.",
      input: {
        action: z
          .enum([
            "add_element",
            "update_element",
            "remove_element",
            "add_relation",
            "update_relation",
            "remove_relation",
          ])
          .describe("Design change to propose"),
        element: z
          .object({
            id: z.string(),
            name: z.string(),
            kind: z.enum(["system", "component", "interface", "data_store", "external_system"]),
            parent_id: z.string().nullable().optional(),
            responsibility: z.string(),
            notes: z.string().optional(),
            anchors: z
              .array(z.string())
              .optional()
              .describe("Code hints that identify this element (package names, commands, routes)"),
          })
          .optional()
          .describe("Element record for add_element or update_element"),
        element_id: z
          .string()
          .optional()
          .describe("Existing element id for update_element or remove_element"),
        relation: z
          .object({
            id: z.string(),
            source_id: z.string(),
            target_id: z.string(),
            kind: z.enum(["uses", "owns", "reads", "writes", "sends"]),
            note: z.string().optional(),
          })
          .optional()
          .describe("Relation record for add_relation or update_relation"),
        relation_id: z
          .string()
          .optional()
          .describe("Existing relation id for update_relation or remove_relation"),
        title: z.string().optional().describe("Short discussion title for the review queue"),
        rationale: z.string().describe("Why this change follows from the discussion"),
      },
      async execute(args, context) {
        const [operation, operationError] = designOperation(args)
        if (operationError !== null || operation === null) {
          return { content: operationError ?? "invalid proposal" }
        }
        const [view, viewError] = await service(context.directory).designPropose(
          operation,
          args.rationale,
          args.title,
        )
        if (viewError !== null || view === null) return failure(viewError)

        return {
          content: `The change is recorded as ${view.proposal.id} and waits for human review in the workbench Review surface.`,
        }
      },
    }),

    spec_design_gap: defineTool({
      description:
        "Compare the latest derived architecture with the target design and list the gaps in plain language.",
      input: {},
      async execute(_args, context) {
        const [view, viewError] = await service(context.directory).designGap()
        if (viewError !== null || view === null) return failure(viewError)

        return { content: JSON.stringify(view, null, 2) }
      },
    }),

    ...refinementTools({
      service: (target) => dependencies.refinement(target),
      ...(dependencies.usage === undefined ? {} : { usage: dependencies.usage }),
      ...(dependencies.startAutonomous === undefined
        ? {}
        : { startAutonomous: dependencies.startAutonomous }),
    }),

    ...interviewTools({
      interview: (target) => dependencies.interview(target),
      gate: (target) => dependencies.interviewGate(target),
    }),
  }
}

function designOperation(args: {
  action:
    | "add_element"
    | "update_element"
    | "remove_element"
    | "add_relation"
    | "update_relation"
    | "remove_relation"
  element?:
    | {
        id: string
        name: string
        kind: "system" | "component" | "interface" | "data_store" | "external_system"
        parent_id?: string | null
        responsibility: string
        notes?: string
        anchors?: string[]
      }
    | undefined
  element_id?: string | undefined
  relation?:
    | {
        id: string
        source_id: string
        target_id: string
        kind: "uses" | "owns" | "reads" | "writes" | "sends"
        note?: string
      }
    | undefined
  relation_id?: string | undefined
}): Result<DesignOperation, string> {
  switch (args.action) {
    case "add_element":
      if (args.element === undefined) return fail("add_element needs an element record")
      return ok({
        kind: "add_element",
        element: {
          id: args.element.id,
          name: args.element.name,
          kind: args.element.kind,
          parent_id: args.element.parent_id ?? null,
          responsibility: args.element.responsibility,
          notes: args.element.notes ?? "",
          anchors: args.element.anchors ?? [],
        },
      })
    case "update_element":
      if (args.element_id === undefined || args.element === undefined)
        return fail("update_element needs element_id and an element record")
      return ok({
        kind: "update_element",
        element_id: args.element_id,
        element: {
          id: args.element.id,
          name: args.element.name,
          kind: args.element.kind,
          parent_id: args.element.parent_id ?? null,
          responsibility: args.element.responsibility,
          notes: args.element.notes ?? "",
          anchors: args.element.anchors ?? [],
        },
      })
    case "remove_element":
      if (args.element_id === undefined) return fail("remove_element needs element_id")
      return ok({ kind: "remove_element", element_id: args.element_id })
    case "add_relation":
      if (args.relation === undefined) return fail("add_relation needs a relation record")
      return ok({
        kind: "add_relation",
        relation: {
          id: args.relation.id,
          source_id: args.relation.source_id,
          target_id: args.relation.target_id,
          kind: args.relation.kind,
          note: args.relation.note ?? "",
        },
      })
    case "update_relation":
      if (args.relation_id === undefined || args.relation === undefined)
        return fail("update_relation needs relation_id and a relation record")
      return ok({
        kind: "update_relation",
        relation_id: args.relation_id,
        relation: {
          id: args.relation.id,
          source_id: args.relation.source_id,
          target_id: args.relation.target_id,
          kind: args.relation.kind,
          note: args.relation.note ?? "",
        },
      })
    case "remove_relation":
      if (args.relation_id === undefined) return fail("remove_relation needs relation_id")
      return ok({ kind: "remove_relation", relation_id: args.relation_id })
  }
}

function failure(error: PluginFailure | null): {
  content: string
  metadata: { code: string }
} {
  return {
    content: redactInternalIds(error?.message ?? "The request did not return a result."),
    metadata: { code: error?.code ?? "SPEC-PLUGIN-UNKNOWN" },
  }
}
