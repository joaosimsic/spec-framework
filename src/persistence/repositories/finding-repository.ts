import { attempt, type Result, ok, fail } from "../../core/result"
import type { GeneratedFinding } from "../../spec"
import type { AnalysisDatabase } from "../db"

interface FindingRow {
  id: string
  rule_id: string
  category: string
  family: string
  title: string
  severity: string
  confidence: string
  explanation: string
  recommendation: string
  scope_json: string
  affected_ids_json: string
  evidence_json: string
  unknowns_json: string
  comparative_json: string | null
  provider: string | null
  model: string | null
  prompt_version: string | null
  input_hashes_json: string
}

export class FindingRepository {
  constructor(private readonly database: AnalysisDatabase) {}

  replace(snapshotId: string, findings: GeneratedFinding[]): Result<number, string> {
    const [count, replaceError] = attempt(() => {
      const transaction = this.database.connection.transaction(() => {
        this.database.connection.query("DELETE FROM findings WHERE snapshot_id = ?").run(snapshotId)
        const insert = this.database.connection.query(
          `INSERT INTO findings
            (id, snapshot_id, rule_id, category, family, title, severity, confidence, explanation,
             recommendation, scope_json, affected_ids_json, evidence_json, unknowns_json,
             comparative_json, provider, model, prompt_version, input_hashes_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        for (const finding of findings) {
          insert.run(
            finding.id,
            snapshotId,
            finding.rule_id,
            finding.category,
            finding.family,
            finding.title,
            finding.severity,
            finding.confidence,
            finding.explanation,
            finding.recommendation,
            JSON.stringify(finding.scope),
            JSON.stringify(finding.affected_ids),
            JSON.stringify(finding.evidence),
            JSON.stringify(finding.unknowns),
            finding.comparative === null ? null : JSON.stringify(finding.comparative),
            finding.provider ?? null,
            finding.model ?? null,
            finding.prompt_version ?? null,
            JSON.stringify(finding.input_hashes ?? []),
          )
        }

        return findings.length
      })
      return transaction()
    })
    if (replaceError !== null || count === null)
      return fail(replaceError ?? "findings were not saved")

    return ok(count)
  }

  list(snapshotId: string): GeneratedFinding[] {
    const rows = this.database.connection
      .query<FindingRow, [string]>("SELECT * FROM findings WHERE snapshot_id = ? ORDER BY id")
      .all(snapshotId)

    return rows.flatMap((row) => {
      const [value, parseError] = attempt(() => ({
        scope: JSON.parse(row.scope_json) as GeneratedFinding["scope"],
        affectedIds: JSON.parse(row.affected_ids_json) as string[],
        evidence: JSON.parse(row.evidence_json) as GeneratedFinding["evidence"],
        unknowns: JSON.parse(row.unknowns_json) as string[],
        comparative:
          row.comparative_json === null
            ? null
            : (JSON.parse(row.comparative_json) as GeneratedFinding["comparative"]),
        inputHashes: JSON.parse(row.input_hashes_json) as string[],
      }))
      if (parseError !== null || value === null) return []
      const finding: GeneratedFinding = {
        id: row.id,
        rule_id: row.rule_id,
        category: row.category as GeneratedFinding["category"],
        family: row.family === "ai_hypothesis" ? "ai_hypothesis" : "deterministic",
        title: row.title,
        severity: row.severity === "error" ? "error" : "warning",
        scope: value.scope,
        affected_ids: value.affectedIds,
        evidence: value.evidence,
        explanation: row.explanation,
        recommendation: row.recommendation,
        confidence: row.confidence as GeneratedFinding["confidence"],
        unknowns: value.unknowns,
        comparative: value.comparative,
        ...(row.provider === null ? {} : { provider: row.provider }),
        ...(row.model === null ? {} : { model: row.model }),
        ...(row.prompt_version === null ? {} : { prompt_version: row.prompt_version }),
        ...(row.family === "ai_hypothesis" ? { input_hashes: value.inputHashes } : {}),
      }

      return [finding]
    })
  }
}
