import { createHash } from "node:crypto"
import { mkdir, rm } from "node:fs/promises"
import { join, relative } from "node:path"
import { CanonicalJson } from "../core/canonical-json"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import {
  EvidenceLabelSummaryFactory,
  GENERATED_SPEC_VERSION,
  GeneratedSpecOrder,
  type GeneratedSpec,
} from "../spec"
import type { InterpretationRunDetails, VerificationRunDetails } from "../persistence"

export const GENERATED_BUNDLE_RENDERER_VERSION = String(GENERATED_SPEC_VERSION)

export interface GeneratedBundleOptions {
  output?: string
  force?: boolean
  verification?: VerificationRunDetails | null
  interpretations?: InterpretationRunDetails | null
  ruleVersion?: string
  promptVersion?: string
  modelVersion?: string
  rendererVersion?: string
  inputHashes?: string[]
}

export interface GeneratedBundleResult {
  path: string
  files: string[]
}

export class GeneratedBundleWriter {
  async write(
    root: string,
    spec: GeneratedSpec,
    options: GeneratedBundleOptions = {},
  ): Promise<Result<GeneratedBundleResult, string>> {
    const canonical = GeneratedSpecOrder.apply(spec)
    const destination =
      options.output ??
      join(root, "spec", "audit", `audit-${canonical.snapshot.commit.slice(0, 8) || "working"}`)
    const [ready, readyError] = await attemptAsync(async () => {
      if (options.force) await rm(destination, { recursive: true, force: true })
      await mkdir(destination, { recursive: true })
      return true
    })
    if (readyError !== null || ready === null)
      return fail(readyError ?? "cannot create bundle directory")

    const json = CanonicalJson.document(canonical)
    const lines = this.lines(
      canonical,
      options.verification ?? null,
      options.interpretations ?? null,
    )
    const html = this.html(lines)
    const files: Array<[string, string | Uint8Array]> = [
      ["spec.gen.json", json],
      ["index.html", html],
      ["boundaries.json", CanonicalJson.document(canonical.boundaries)],
      ["lineage.json", CanonicalJson.document(canonical.lineage)],
      ["flows.json", CanonicalJson.document(canonical.flows)],
      ["findings.json", CanonicalJson.document(canonical.findings)],
      ["evidence.json", CanonicalJson.document(canonical.evidence)],
      [
        "evidence-labels.json",
        CanonicalJson.document(EvidenceLabelSummaryFactory.summarize(canonical)),
      ],
      ...(options.verification === undefined || options.verification === null
        ? []
        : ([["verification.json", CanonicalJson.document(options.verification)]] satisfies Array<
            [string, string | Uint8Array]
          >)),
      ...(options.interpretations === undefined || options.interpretations === null
        ? []
        : ([
            ["interpretations.json", CanonicalJson.document(options.interpretations)],
          ] satisfies Array<[string, string | Uint8Array]>)),
    ]
    const manifest = {
      version: 1,
      snapshot_id: canonical.snapshot.id,
      commit: canonical.snapshot.commit,
      dirty: canonical.snapshot.dirty,
      schema_version: canonical.snapshot.schema_version,
      analyzer: canonical.snapshot.analyzer,
      analyzer_version: canonical.snapshot.analyzer_version,
      rule_version: options.ruleVersion ?? "",
      prompt_version: options.promptVersion ?? "",
      model_version: options.modelVersion ?? "",
      renderer_version: options.rendererVersion ?? GENERATED_BUNDLE_RENDERER_VERSION,
      input_hashes: [...new Set(options.inputHashes ?? [])].sort(),
      generated: Object.fromEntries(files.map(([name, content]) => [name, this.hash(content)])),
    }
    files.push(["manifest.json", CanonicalJson.document(manifest)])

    for (const [name, content] of files) {
      const [, writeError] = await attemptAsync(() => Bun.write(join(destination, name), content))
      if (writeError !== null) return fail(writeError)
    }

    return ok({
      path: destination,
      files: files.map(([name]) => relative(root, join(destination, name))),
    })
  }

  private lines(
    spec: GeneratedSpec,
    verification: VerificationRunDetails | null,
    interpretations: InterpretationRunDetails | null,
  ): string[] {
    return [
      "Generated spec audit bundle",
      `Project: ${spec.project.name}`,
      `Snapshot: ${spec.snapshot.id}`,
      `Commit: ${spec.snapshot.commit}`,
      `Dirty: ${spec.snapshot.dirty}`,
      `Analyzer: ${spec.snapshot.analyzer} ${spec.snapshot.analyzer_version}`,
      "",
      "Architecture",
      ...[
        spec.architecture.system,
        ...spec.architecture.subsystems,
        ...spec.architecture.components,
        ...spec.architecture.interfaces,
        ...spec.architecture.data_stores,
        ...spec.architecture.external_systems,
      ].map((element) => `${element.type} ${element.label} (${element.confidence})`),
      "",
      "Implementation mappings",
      ...spec.mappings.map((mapping) => `${mapping.conceptual_id} -> ${mapping.implementation_id}`),
      "",
      "Boundaries",
      ...spec.boundaries.endpoints.map(
        (endpoint) =>
          `${endpoint.kind} ${endpoint.label} (${endpoint.roles.join(", ")}, ${endpoint.target.status})`,
      ),
      ...spec.boundaries.crossings.map(
        (crossing) =>
          `${crossing.role} ${crossing.operation} ${crossing.endpoint_id} from ${crossing.owner.component_id ?? "unowned"}`,
      ),
      "",
      "Lineage",
      ...spec.lineage.paths.map(
        (path) =>
          `${path.entry_point_id}: ${path.source_crossing_id} -> ${path.sink_crossing_id ?? "no sink"} (${path.status}, ${path.steps.length} steps)`,
      ),
      "",
      "AI hypotheses",
      ...spec.hypotheses.map((hypothesis) => `${hypothesis.conceptual_id}: ${hypothesis.text}`),
      "",
      "Observed behavior",
      ...spec.requirements.map((record) => `${record.title} (${record.confidence})`),
      "",
      "Contracts",
      ...spec.contracts.map((record) => `${record.title}: ${record.surface.join(", ")}`),
      "",
      "Verification",
      ...spec.verification.map((record) => `${record.title}: ${record.result}`),
      "",
      "Verification run",
      ...(verification === null
        ? ["No verification run was recorded."]
        : [
            `Run: ${verification.run.id} (${verification.run.result})`,
            ...verification.results.map(
              (result) => `${result.checkId}: ${result.result} (${result.durationMs}ms)`,
            ),
          ]),
      "",
      "AI interpretations",
      ...(interpretations === null
        ? ["No interpretation run was recorded."]
        : [
            `Run: ${interpretations.run.id} (${interpretations.interpretations.length} interpretations)`,
            ...interpretations.interpretations.map(
              (item) => `${item.targetKind} ${item.targetId}: ${item.text}`,
            ),
          ]),
      "",
      "Evidence labels",
      ...EvidenceLabelSummaryFactory.lines(EvidenceLabelSummaryFactory.summarize(spec)),
      "",
      "Unknowns",
      ...spec.unknowns.map((unknown) => `${unknown.reason} (${unknown.source})`),
    ]
  }

  private html(lines: string[]): string {
    const escaped = lines.map((line) => this.escape(line)).join("\n")
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Generated spec</title><style>body{font-family:system-ui,sans-serif;margin:2rem;white-space:pre-wrap}</style></head><body><pre>${escaped}</pre></body></html>\n`
  }

  private hash(content: string | Uint8Array): string {
    return createHash("sha256").update(content).digest("hex")
  }

  private escape(value: string): string {
    return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  }
}
