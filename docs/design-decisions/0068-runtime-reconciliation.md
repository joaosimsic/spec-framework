# 0068 — Runtime reconciliation first slice

Status: accepted. Implements the first deterministic static/runtime
reconciliation rule over the runtime capture contracts from decisions
[0052](0052-interactive-runtime-capture.md),
[0056](0056-review-finding-contract.md),
[0057](0057-runtime-capture-contracts.md),
[0064](0064-workbench-run-surface.md), and
[0067](0067-capture-static-linkage.md). Dead-behavior and resolved-unknown
reconciliation, internal callable/sink observation evidence, deeper internal
Map/Pipeline overlays, comparative runtime findings, and deeper reconciliation remain
target direction; Review, query, and plugin access to recomputed findings is
implemented by decision
[0069](0069-runtime-findings-review-query.md).

Decision [0070](0070-capture-trace-overlay.md) derives the read-only Map and
Pipeline entry-surface capture overlay from this contract.

## Context

Decision [0067](0067-capture-static-linkage.md) links captured HTTP, CLI, and
queue inputs to uniquely matched static entry points and keeps unmatched or
ambiguous inputs explicitly unlinked with concrete reasons. Linked capture
artifacts remain separate from the static generated spec, so static analysis
and capture evidence still had no deterministic reconciliation output.

Only entry-surface evidence is observable today. Capture can show that an input
did not match any static entry point, but it cannot prove that internal
callables, branches, state changes, data accesses, or sink crossings ran or did
not run.

## Decision

### Reconciliation rule

- `RuntimeCaptureStaticIndex.reconcile(session, observations)` runs only when
  the session binding snapshot matches the index snapshot; mismatched or
  missing snapshot indexes produce no findings.
- `RuntimeCaptureReconciliationEngine` emits deterministic
  `REV-004` (`runtime_unexpected_path`) findings only for observations whose
  call step carries a concrete missing-match reason from the static matcher:
  - `no static http route matches …`
  - `declared scenario command does not match a static CLI entry point`
  - `no static event handler matches topic …`
- Linked observations, ambiguous matches (`multiple static …`), generic
  unlinked observations with no static index, output-only unknown steps, and
  observations from another session produce no finding.
- Observations with the same adapter and missing-match reason are grouped
  within one session. The finding is scenario/session scoped, uses
  `FIND-REV-004-…` identity with sorted affected observation IDs, references
  the observations as evidence, and has `family: "deterministic"`,
  `severity: "warning"`, `confidence: "inferred"`, and `comparative: null`.
- Unknowns stay explicit: static analysis may not detect dynamically registered
  entry points, and runtime evidence covers only the declared capture scenario
  and session so unobserved behavior remains inferred or unknown.
- Explanation and recommendation are plain language: the observed input has no
  matching static entry point; add the explicit route/command/handler or adjust
  the scenario to target a declared surface.

### Read-only evaluation and Run surface

- Reconciliation findings are recomputed deterministically from valid stored
  artifacts and the bound snapshot index when session detail is read. They are
  not written into generated spec, capture artifacts, or the analysis database.
- Workbench capture session detail and promotion detail include `findings`
  (empty for invalid/tampered sessions or unavailable snapshot indexes).
- The Run session panel shows a divergence-findings section with title,
  explanation, recommendation, enum confidence, and explicit unknowns. Internal
  identifiers and evidence bookkeeping stay out of the primary surface.
- Review queue integration, local human annotations, query/plugin read access,
  and shared catalog recomputation are implemented by decision
  [0069](0069-runtime-findings-review-query.md). Comparative snapshot views
  and deeper internal trace overlays remain target direction.

### Redaction correction

- Runtime-derived HTTP pathnames and queue topics in unlinked and ambiguous
  static-link reasons are sanitized through the capture redactor before
  persistence. HTTP call-step summaries use the same redacted summary. This
  amends decisions
  [0061](0061-http-capture-adapter.md) and
  [0067](0067-capture-static-linkage.md) so secret-like values in paths or
  topics never reach stored observations.

## Consequences

Positive:

- Reviewers see scenario-scoped evidence when a captured input exercises a
  surface absent from the derived static model.
- Reconciliation is deterministic, snapshot-bound, read-only, and has no
  generated-spec, artifact, or configuration schema change.
- Unsupported conclusions are deferred instead of overclaiming from
  entry-surface evidence.

Negative:

- `runtime_dead_behavior` and `runtime_resolved_unknown` remain unavailable
  until internal callable, branch, and sink observations exist.
- Runtime findings are available in Review with local annotations and read-only
  query/plugin surfaces from decision
  [0069](0069-runtime-findings-review-query.md); comparative snapshot views and
  deeper reconciliation remain unavailable.
