# 0069 — Runtime findings in Review, query, and plugin surfaces

Status: accepted. Surfaces recomputed runtime capture findings from decision
[0068](0068-runtime-reconciliation.md) in the workbench Review queue, stores
human annotations in local metadata, and exposes the same findings read-only
through query and plugin tools. Deeper internal Map/Pipeline trace overlays, dead-behavior and
resolved-unknown reconciliation, internal callable observations, comparative
runtime findings, and agent access to local annotations remain target
direction.

Decision [0070](0070-capture-trace-overlay.md) derives the read-only Map and
Pipeline entry-surface capture overlay from this contract.

## Context

Decision [0068](0068-runtime-reconciliation.md) recomputed `REV-004`
unexpected-entry-surface findings on capture session detail and showed them in
the Run panel, but Review, query, and plugin surfaces could not inspect them.
Runtime findings are derived from separate capture artifacts and must stay out
of generated spec and capture files; human review decisions still need to
survive recomputation and artifact deletion.

## Decision

### Read-only finding catalog

- `RuntimeCaptureFindingCatalog` builds the static index for the current
  snapshot from the generated spec and stored entry points, reads valid local
  and promoted capture artifacts, and recomputes findings through
  `RuntimeCaptureStaticIndex.reconcile`.
- Only valid, current, non-active sessions bound to the current snapshot
  contribute findings. Stale, tampered, missing, snapshot-mismatched, and
  active sessions are skipped.
- Findings dedupe by finding ID with local evidence preferred over promoted
  evidence and deterministic ordering by source, finding ID, scenario, and
  session. Findings are never persisted into generated spec, SQLite finding
  tables, `.spec/runtime/`, or `scenarios/`.

### Review queue and local annotations

- `GET /api/v1/projects/:id/capture/findings` returns recomputed runtime
  findings with capture context and local annotation status/rationale.
- The Review queue merges generated findings with runtime findings, refreshes
  when Review is opened, and reports a visible warning if runtime findings
  cannot be loaded while keeping generated findings usable.
- Runtime findings show scenario context in the queue and reader rather than
  observation IDs. The reader exposes explanation, recommendation, severity,
  enum confidence, explicit unknowns, a local note field, and technical details
  behind drill-down.
- `PATCH /api/v1/findings/:id` resolves generated findings first and then
  current-snapshot runtime findings. Generated annotations use target kind
  `finding`; runtime annotations use target kind `runtime_finding` in the
  local annotations table.
- Status-only updates preserve the existing rationale. Annotations are never
  written to generated spec or capture artifacts and are retained when a
  runtime finding disappears.

### Read-only query and plugin exposure

- `spec query --section runtime-findings` (and alias
  `runtime-reconciliation`) returns the catalog entries for the current
  snapshot with optional name filtering over source, scenario, session, rule,
  category, and title. Query never launches capture.
- `SpecPluginService.runtimeFindings()` and the read-only
  `spec_runtime_findings` tool expose the same catalog entries. Read-only
  review agents may call the tool; no plugin tool annotates findings or
  launches, stops, or promotes capture. Human annotations remain workbench
  local metadata.

## Consequences

Positive:

- Reviewers can inspect runtime divergence beside generated findings and record
  decisions without changing capture evidence or generated outputs.
- Workbench, query, and plugin share one snapshot-bound, redacted,
  deterministic reconciliation implementation.

Negative:

- Runtime findings are limited to stopped/current captures and entry-surface
  evidence; deeper callable, branch, state, and sink reconciliation remains
  target direction.
- Annotations for a finding whose artifact disappears remain stored but are
  not displayed until a finding with the same identity is available again.
