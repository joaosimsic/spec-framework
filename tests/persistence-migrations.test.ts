import { describe, expect, test } from "bun:test"
import { Database } from "bun:sqlite"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  ANALYSIS_SCHEMA_VERSION,
  AnalysisDatabase,
  ProjectRepository,
  SnapshotRepository,
  SnapshotIdentityFactory,
} from "../src/persistence"
import { MigrationRunner } from "../src/persistence/migrations"
import { INITIAL_SCHEMA } from "../src/persistence/migrations/001-initial"
import { GENERATED_SPEC_SCHEMA } from "../src/persistence/migrations/002-generated-spec"
import { VERIFICATION_RUNS_SCHEMA } from "../src/persistence/migrations/003-verification-runs"
import { INTERPRETATIONS_SCHEMA } from "../src/persistence/migrations/004-interpretations"

describe("analysis persistence", () => {
  test("applies migrations once and persists projects and snapshots", async () => {
    const target = await mkdtemp(join(tmpdir(), "analysis-db-"))
    const [database, databaseError] = AnalysisDatabase.open(target)
    expect(databaseError).toBeNull()
    expect(database).not.toBeNull()
    if (database === null) return

    const tables = database.connection
      .query<{ name: string }, []>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all()
      .map((row) => row.name)
    expect(tables).toContain("projects")
    expect(tables).toContain("analysis_snapshots")
    expect(tables).toContain("jobs")
    expect(tables).toContain("verification_runs")
    expect(tables).toContain("verification_results")
    expect(tables).toContain("interpretation_runs")
    expect(tables).toContain("interpretations")
    expect(tables).toContain("schema_migrations")

    const [applied, applyError] = new MigrationRunner(database.connection).apply()
    expect(applyError).toBeNull()
    expect(applied).toBe(0)

    const projects = new ProjectRepository(database)
    const [project, projectError] = projects.save("sample", target, {
      staticAnalysis: true,
      semanticAnalysis: true,
      flowAnalysis: true,
    })
    expect(projectError).toBeNull()
    expect(project).not.toBeNull()
    if (project === null) return

    const identity = SnapshotIdentityFactory.create({
      projectId: project.id,
      commit: "abc123",
      dirty: false,
      analyzer: "inventory",
      analyzerVersion: "1",
      schemaVersion: 1,
      ruleVersion: "1",
      promptVersion: "1",
      modelVersion: "none",
      inputHashes: ["hash-b", "hash-a"],
    })
    const snapshots = new SnapshotRepository(database)
    const [snapshot, snapshotError] = snapshots.create({
      id: identity.id,
      projectId: project.id,
      runId: "RUN-1",
      commit: "abc123",
      dirty: false,
      analyzer: "inventory",
      analyzerVersion: "1",
      schemaVersion: 1,
      ruleVersion: "1",
      promptVersion: "1",
      modelVersion: "none",
      fingerprint: identity.fingerprint,
      nodeCount: 0,
      edgeCount: 0,
      flowCount: 0,
      findingCount: 0,
      mapping: null,
      coverage: {
        mapped: [],
        partial: [],
        unmapped: [],
        unassigned: [],
        stale: [],
        ambiguous: [],
        entry_points_without_sinks: [],
        behavior_without_implementation: [],
        external_systems: [],
      },
      createdAt: "2026-11-13T00:00:00.000Z",
    })
    expect(snapshotError).toBeNull()
    expect(snapshot).not.toBeNull()
    expect(snapshots.latest(project.id)?.id).toBe(identity.id)

    const nextIdentity = SnapshotIdentityFactory.create({
      projectId: project.id,
      commit: "abc123",
      dirty: false,
      analyzer: "inventory",
      analyzerVersion: "1",
      schemaVersion: ANALYSIS_SCHEMA_VERSION,
      ruleVersion: "1",
      promptVersion: "1",
      modelVersion: "none",
      inputHashes: ["hash-b", "hash-a"],
    })
    expect(nextIdentity.id).not.toBe(identity.id)

    database.close()
  })

  test("migrates v4 findings to the review finding schema without losing snapshots or annotations", () => {
    const database = new Database(":memory:")
    const before = new MigrationRunner(database, [
      INITIAL_SCHEMA,
      GENERATED_SPEC_SCHEMA,
      VERIFICATION_RUNS_SCHEMA,
      INTERPRETATIONS_SCHEMA,
    ])
    expect(before.apply()[1]).toBeNull()
    database
      .query("INSERT INTO projects VALUES (?, ?, ?, ?, ?)")
      .run(
        "PROJ-1",
        "sample",
        "/tmp/sample",
        JSON.stringify({ staticAnalysis: true, semanticAnalysis: true, flowAnalysis: true }),
        "2026-11-13T00:00:00.000Z",
      )
    database
      .query(
        `INSERT INTO analysis_snapshots (
          id, project_id, run_id, commit_hash, dirty, analyzer, analyzer_version, schema_version,
          rule_version, prompt_version, model_version, fingerprint, node_count, edge_count,
          flow_count, finding_count, mapping_json, coverage_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "SNAP-1",
        "PROJ-1",
        "RUN-1",
        "abc123",
        0,
        "inventory",
        "1",
        2,
        "1",
        "1",
        "none",
        "fingerprint",
        0,
        0,
        0,
        1,
        "null",
        "{}",
        "2026-11-13T00:00:00.000Z",
      )
    database
      .query(
        `INSERT INTO findings (
          id, snapshot_id, rule_id, family, title, severity, status, confidence, explanation,
          recommendation, affected_elements_json, provider, model, prompt_version,
          input_hashes_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        "FIND-OLD",
        "SNAP-1",
        "ARC-001",
        "deterministic",
        "Old finding",
        "warning",
        "open",
        0.5,
        "Legacy explanation",
        "Legacy recommendation",
        "[]",
        null,
        null,
        null,
        "[]",
      )
    database
      .query("INSERT INTO annotations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(
        "ANN-1",
        "PROJ-1",
        "SNAP-1",
        "finding",
        "FIND-OLD",
        "confirmed",
        "keep me",
        "tester",
        "2026-11-13T00:00:00.000Z",
      )

    const [applied, applyError] = new MigrationRunner(database).apply()
    expect(applyError).toBeNull()
    expect(applied).toBe(1)

    const columns = database
      .query<{ name: string }, []>("PRAGMA table_info(findings)")
      .all()
      .map((row) => row.name)
    expect(columns).toContain("category")
    expect(columns).toContain("scope_json")
    expect(columns).toContain("comparative_json")
    const findings = database
      .query<{ total: number }, []>("SELECT COUNT(*) AS total FROM findings")
      .get()
    expect(findings?.total).toBe(0)
    const annotations = database
      .query<{ total: number }, []>("SELECT COUNT(*) AS total FROM annotations")
      .get()
    expect(annotations?.total).toBe(1)
    const snapshots = database
      .query<{ total: number }, []>("SELECT COUNT(*) AS total FROM analysis_snapshots")
      .get()
    expect(snapshots?.total).toBe(1)
    database.close()
  })
})
