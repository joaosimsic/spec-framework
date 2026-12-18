# 0096 — Runtime capture read, API/SSE, export, and bundle contracts

Status: accepted. Amends decisions
[0057](0057-runtime-capture-contracts.md),
[0059](0059-cli-capture-adapter-and-session-persistence.md),
[0064](0064-workbench-run-surface.md),
[0067](0067-capture-static-linkage.md), and
[0076](0076-boundary-lineage-read-surfaces.md) for checklist items 8.2, 8.4,
8.5, 8.6, and 9.5.

## Context

Capture sessions, promoted scenarios, entry-surface linkage, query sections,
and review read routes exist, but CLI `runtime` subcommands have no export
command, promoted scenarios are not shown by `show`, dedicated observation and
replay/SSE routes are target direction, and export/bundle output excludes
runtime captures. The decisions needed were the export/bundle inclusion policy,
route/SSE shape, and staleness/replay contract.

## Decision

### CLI runtime commands

- `spec runtime` aligns `collect`, `list`, `show`, `validate`, and `replay` so
  local and promoted captures are read consistently; `show` resolves both local
  and promoted artifacts with explicit source/location metadata and rejects
  ambiguous identifiers or bad manifests.
- Add `spec runtime export` as a read-only, deterministic JSON export for
  **promoted scenarios only**, written to stdout or to an explicit `--out`
  path. Export includes the promoted scenario manifest, captured session
  artifacts, observations, findings/linkage data, and hash/binding metadata,
  with canonical ordering and explicit schema/version fields.
- The CLI never launches capture sessions or changes authority. Writing an
  export file is allowed only to the explicit operator-selected path; capture
  artifacts and generated output remain unmodified.

### Query, API, and SSE

- Query and plugin read surfaces expose sources/sinks and bounded lineage,
  review, runtime observation, and divergence sections needed by the accepted
  internal-trace and reconciliation decisions (0093) without inventing
  unobserved evidence.
- Workbench API adds dedicated read routes for observations, per-item sources,
  sinks, lineage, and review findings, plus replay read and capture/observation
  SSE event streams. Filters, stable ordering, and pagination/cursor bounds are
  documented; every route follows existing origin/CSRF/read-only security and
  never exposes capture launch authority to agents or plugins.
- Replay remains promoted-scenario-only and read-only. Replay and SSE surfaces
  check manifest hashes and snapshot bindings; stale or tampered artifacts
  surface explicit stale/tamper reasons and are not presented as current.
  SSE streams send bounded, redacted events with explicit terminal/error
  status and do not keep unbounded history.

### Export and bundle inclusion

- `spec export`, `spec bundle`, and audit bundles include **promoted scenarios
  and capture findings only** when runtime capture artifacts are selected; local
  ephemeral captures under `.spec/runtime/` are excluded from shareable bundles
  and exports unless an explicit operator-only export action names them.
- Included capture artifacts carry their manifest hashes, snapshot/session
  bindings, and canonical ordering. The bundle manifest lists every included
  artifact with SHA-256, schema/version, and provenance. A documented verifier
  reads and checks the manifest, rejects tampered files, and distinguishes
  stale bindings from invalid content.
- Stale or tampered promoted captures are never silently rewritten or included
  as current; export/bundle either rejects with an explicit reason or records
  the artifact as stale/unknown according to the documented verifier contract.

## Consequences

Positive:

- Runtime evidence becomes read-accessible through CLI, query, API, SSE, and
  shareable bundles without weakening read-only authority.
- Promoted-only inclusion avoids accidentally sharing local ephemeral capture
  data and secrets.
- Bundle and export consumers have deterministic manifests and a verifier.

Negative:

- Additional read routes, SSE lifecycle handling, and export schemas increase
  surface area and require fixture coverage.
- Local-only captures are not automatically shareable and must be promoted
  deliberately.
