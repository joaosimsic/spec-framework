import { join } from "node:path"
import { attemptAsync, fail, ok, type Result } from "../core/result"
import type { GeneratedSpec } from "../spec"
import { EquivalenceMatrix } from "./matrix"
import type { EquivalenceSource } from "./source"
import type { EquivalenceReport } from "./types"

export class EquivalenceReportWriter {
  constructor(private readonly root: string) {}

  async write(
    spec: GeneratedSpec,
    source: EquivalenceSource,
    runId = "latest",
  ): Promise<Result<string, string>> {
    const directory = join(this.root, ".spec", "equivalence", runId)
    const report = EquivalenceMatrix.build(spec, source)
    const [written, writeError] = await attemptAsync(async () => {
      await Bun.write(join(directory, "report.json"), `${JSON.stringify(report, null, 2)}\n`)
      await Bun.write(join(directory, "report.md"), markdown(report))
      return join(directory, "report.json")
    })
    if (writeError !== null || written === null) {
      return fail(writeError ?? "equivalence report was not written")
    }

    return ok(written)
  }
}

function markdown(report: EquivalenceReport): string {
  const lines = [
    "# Equivalence report",
    "",
    `Snapshot: ${report.snapshot_id}`,
    `Commit: ${report.commit}`,
    `Spec version: ${report.spec_version}`,
    `Source hash: ${report.source_hash}`,
    `Inventory hash: ${report.inventory_hash}`,
    "",
    "## Metrics",
    "",
    `- rows: ${report.metrics.total}`,
    `- represented: ${report.metrics.represented}`,
    `- missing: ${report.metrics.missing}`,
    `- wrong: ${report.metrics.wrong}`,
    `- unknown: ${report.metrics.unknown}`,
    `- redacted_equivalent: ${report.metrics.redacted_equivalent}`,
    `- A: ${report.metrics.by_level.A.represented}/${report.metrics.by_level.A.total}`,
    `- B2: ${report.metrics.by_level.B2.represented}/${report.metrics.by_level.B2.total}`,
    `- thresholds: ${report.thresholds.passed ? "passed" : "failed"}`,
    `- inventory parity: ${report.thresholds.inventory_parity.toFixed(2)}%`,
    `- B2 callable coverage: ${report.thresholds.b2_callable_coverage.toFixed(2)}%`,
    `- deterministic coverage: ${report.thresholds.deterministic_coverage.toFixed(2)}%`,
    "",
    "## Coverage areas",
    "",
    ...report.areas.map((area) => `- ${area.id}: ${area.row_ids.length} rows`),
    "",
    "## Missing rows",
    "",
    ...report.rows
      .filter((row) => row.status === "missing" || row.status === "wrong")
      .slice(0, 200)
      .map((row) => `- ${row.level} ${row.category}: ${row.expected} (${row.status})`),
  ]

  return `${lines.join("\n")}\n`
}
