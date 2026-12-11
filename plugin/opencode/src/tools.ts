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
import { tool, type ToolDefinition } from "./compat"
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
  workbench: PluginWorkbenchRegistry
}

export function specTools(dependencies: SpecToolDependencies): Record<string, ToolDefinition> {
  const service = (directory: string) => dependencies.service(directory)

  return {
    spec_status: tool({
      description:
        "Show generated project, snapshot, architecture, flow, finding, and unknown counts.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).status()
        if (error !== null || view === null) return failure(error)
        return { output: formatStatus(view) }
      },
    }),

    spec_context: tool({
      description: "Return bounded generated-spec context.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).context()
        if (error !== null || view === null) return failure(error)
        return { output: formatContext(view) }
      },
    }),

    spec_query: tool({
      description: "Query generated architecture elements by name, id, or kind.",
      args: {
        name: tool.schema.string().optional().describe("Element label"),
        ref: tool.schema.string().optional().describe("Generated element id"),
        kind: tool.schema.string().optional().describe("Element kind"),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).query(args)
        if (error !== null || view === null) return failure(error)
        return { output: formatQuery(view) }
      },
    }),

    spec_flows: tool({
      description: "List generated static flows.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).flows()
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_findings: tool({
      description: "List generated architectural findings.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).findings()
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_snapshots: tool({
      description: "List generated analysis snapshots.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).snapshots()
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_equivalence: tool({
      description: "Build the deterministic A/B2/C equivalence matrix for the generated spec.",
      args: {
        offset: tool.schema.number().int().min(0).optional(),
        limit: tool.schema.number().int().min(1).max(200).optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalence()
        if (error !== null || view === null) return failure(error)
        const offset = args.offset ?? 0
        const limit = args.limit ?? 50
        const rows = view.rows.slice(offset, offset + limit)
        return {
          output: JSON.stringify(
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

    spec_equivalence_source_list: tool({
      description: "List snapshot source files for the source-only equivalence reader.",
      args: { query: tool.schema.string().optional() },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalenceSourceList(
          args.query ?? "",
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_equivalence_source_read: tool({
      description:
        "Read redacted snapshot source for the source-only equivalence reader. Page when truncated.",
      args: {
        path: tool.schema.string(),
        start_line: tool.schema.number().int().positive().optional(),
        end_line: tool.schema.number().int().positive().optional(),
      },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalenceSourceRead(
          args.path,
          args.start_line ?? 1,
          args.end_line,
        )
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_equivalence_source_search: tool({
      description: "Search redacted snapshot source for the source-only equivalence reader.",
      args: { query: tool.schema.string() },
      async execute(args, context) {
        const [view, error] = await service(context.directory).equivalenceSourceSearch(args.query)
        if (error !== null || view === null) return failure(error)
        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    spec_validate: tool({
      description: "Validate generated spec schema and references.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).validate()
        if (error !== null || view === null) return failure(error)
        return { output: formatCheck(view) }
      },
    }),

    spec_analyze: tool({
      description: "Start a generated analysis job for the current project.",
      args: {},
      async execute(_args, context) {
        const [view, error] = await service(context.directory).analyze()
        if (error !== null || view === null) return failure(error)
        return { output: formatAnalyze(view) }
      },
    }),

    spec_workbench: tool({
      description: "Start the workbench and return its URL.",
      args: {},
      async execute(_args, context) {
        const [url, openError] = await dependencies.workbench.open(context.directory)
        if (openError !== null || url === null) {
          return { title: "Workbench unavailable", output: openError ?? "workbench did not start" }
        }
        return { title: "Workbench open", output: `workbench: ${url}\ninitial view: Map` }
      },
    }),

    spec_design_view: tool({
      description: "Show the target design (design/architecture.json) and every recorded proposal.",
      args: {},
      async execute(_args, context) {
        const [view, viewError] = await service(context.directory).designTarget()
        if (viewError !== null || view === null) return failure(viewError)
        const [proposals, proposalsError] = await service(context.directory).designProposals()
        if (proposalsError !== null || proposals === null) return failure(proposalsError)

        return {
          output: `${JSON.stringify(view.design, null, 2)}\n\nproposals:\n${JSON.stringify(proposals, null, 2)}`,
        }
      },
    }),

    spec_design_propose: tool({
      description:
        "Draft one target-design change as a pending proposal. A human accepts or rejects it in the workbench; the design file is never changed by this tool.",
      args: {
        action: tool.schema
          .enum([
            "add_element",
            "update_element",
            "remove_element",
            "add_relation",
            "update_relation",
            "remove_relation",
          ])
          .describe("Design change to propose"),
        element: tool.schema
          .object({
            id: tool.schema.string(),
            name: tool.schema.string(),
            kind: tool.schema.enum([
              "system",
              "component",
              "interface",
              "data_store",
              "external_system",
            ]),
            parent_id: tool.schema.string().nullable().optional(),
            responsibility: tool.schema.string(),
            notes: tool.schema.string().optional(),
            anchors: tool.schema
              .array(tool.schema.string())
              .optional()
              .describe("Code hints that identify this element (package names, commands, routes)"),
          })
          .optional()
          .describe("Element record for add_element or update_element"),
        element_id: tool.schema
          .string()
          .optional()
          .describe("Existing element id for update_element or remove_element"),
        relation: tool.schema
          .object({
            id: tool.schema.string(),
            source_id: tool.schema.string(),
            target_id: tool.schema.string(),
            kind: tool.schema.enum(["uses", "owns", "reads", "writes", "sends"]),
            note: tool.schema.string().optional(),
          })
          .optional()
          .describe("Relation record for add_relation or update_relation"),
        relation_id: tool.schema
          .string()
          .optional()
          .describe("Existing relation id for update_relation or remove_relation"),
        title: tool.schema
          .string()
          .optional()
          .describe("Short discussion title for the review queue"),
        rationale: tool.schema.string().describe("Why this change follows from the discussion"),
      },
      async execute(args, context) {
        const [operation, operationError] = designOperation(args)
        if (operationError !== null || operation === null) {
          return { title: "Proposal rejected", output: operationError ?? "invalid proposal" }
        }
        const [view, viewError] = await service(context.directory).designPropose(
          operation,
          args.rationale,
          args.title,
        )
        if (viewError !== null || view === null) return failure(viewError)

        return {
          title: `Proposal ${view.proposal.id} pending`,
          output: `The change is recorded as ${view.proposal.id} and waits for human review in the workbench Review surface.`,
        }
      },
    }),

    spec_design_gap: tool({
      description:
        "Compare the latest derived architecture with the target design and list the gaps in plain language.",
      args: {},
      async execute(_args, context) {
        const [view, viewError] = await service(context.directory).designGap()
        if (viewError !== null || view === null) return failure(viewError)

        return { output: JSON.stringify(view, null, 2) }
      },
    }),

    ...refinementTools({
      service: (target) => dependencies.refinement(target),
      ...(dependencies.usage === undefined ? {} : { usage: dependencies.usage }),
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
  title: string
  output: string
  metadata: { code: string }
} {
  return {
    title: "Spec request failed",
    output: redactInternalIds(error?.message ?? "The request did not return a result."),
    metadata: { code: error?.code ?? "SPEC-PLUGIN-UNKNOWN" },
  }
}
