import type { Migration } from "./001-initial"

export const REVIEW_FINDINGS_SCHEMA: Migration = {
  version: 5,
  name: "review-findings",
  statements: [
    "DROP INDEX IF EXISTS idx_findings_snapshot_status",
    "DROP TABLE IF EXISTS finding_evidence",
    "DROP TABLE IF EXISTS findings",
    `CREATE TABLE findings (
      id TEXT NOT NULL,
      snapshot_id TEXT NOT NULL REFERENCES analysis_snapshots(id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL,
      category TEXT NOT NULL,
      family TEXT NOT NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL,
      confidence TEXT NOT NULL,
      explanation TEXT NOT NULL,
      recommendation TEXT NOT NULL,
      scope_json TEXT NOT NULL,
      affected_ids_json TEXT NOT NULL,
      evidence_json TEXT NOT NULL,
      unknowns_json TEXT NOT NULL,
      comparative_json TEXT,
      provider TEXT,
      model TEXT,
      prompt_version TEXT,
      input_hashes_json TEXT NOT NULL,
      PRIMARY KEY (snapshot_id, id)
    )`,
    "CREATE INDEX idx_findings_snapshot ON findings(snapshot_id)",
  ],
}
