# Analysis jobs and snapshots

Status: implemented.

## Purpose

Analysis is incremental, repeatable, and recorded against a Git revision.
Snapshots make generated-spec evolution observable, including across repeated
LLM code-generation iterations where a reviewer needs to see new duplicated
behavior, changed boundaries, lineage regressions, and new findings.

## Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running: start
    running --> succeeded: complete
    running --> failed: error
    queued --> cancelled: cancel
    running --> cancelled: cancel
    succeeded --> [*]
    failed --> [*]
    cancelled --> [*]
```

## Progress

Progress uses SSE.

Events:

- `queued`;
- `phase_started`;
- `progress`;
- `finding`;
- `warning`;
- `completed`;
- `failed`;
- `cancelled`.

Progress is informational. Completion state is authoritative.

## Snapshot

A snapshot records:

- project;
- Git commit;
- dirty state;
- analyzer ID and version;
- persistence schema version (`ANALYSIS_SCHEMA_VERSION` in
  `src/persistence/types.ts`, currently 3 — distinct from generated-spec schema
  version 8; a bump gives the same inputs a new snapshot identity so stale
  generated output is not reused);
- rule version;
- prompt and model versions for AI outputs;
- input hashes;
- node, edge, flow, and finding counts;
- captured runtime sessions bound to this snapshot in their artifacts (commit,
  snapshot ID, analyzer version, scenario hash, and session hash) from decisions
  [0052](../design-decisions/0052-interactive-runtime-capture.md) and
  [0057](../design-decisions/0057-runtime-capture-contracts.md);
- generation time as metadata.

Snapshot identity is deterministic for the same commit and versions. Creation
time is excluded from comparison.

## Incremental analysis

- hash files;
- reuse results for unchanged files;
- re-run dependency and call resolution for changed neighborhoods;
- re-run diagnostics affected by changed inputs;
- keep local finding annotations across runs;
- report removed and added files.

## Comparison

Compare two snapshots through `spec snapshots compare`, the workbench
comparison API from decision
[0074](../design-decisions/0074-workbench-snapshot-comparison-api.md), and the
Review comparison presentation from decision
[0075](../design-decisions/0075-review-snapshot-comparison-view.md):

- added, removed, and changed elements;
- added, removed, and changed relationships;
- new, removed, and changed flows and bounded path alternatives;
- added, removed, and changed source/sink boundary crossings and lineage paths;
- new, removed, changed, persisted, and resolved findings, including review
  findings and evidence deltas;
- observed runtime divergence for the first rule (`REV-004` unexpected entry
  surface, recomputed read-only per capture from decision
  [0068](../design-decisions/0068-runtime-reconciliation.md)); comparative
  runtime-capture snapshot views and confirmed/contradicted static-path
  reconciliation beyond that rule remain target direction;
- coverage changes;
- entry-point changes.

Comparison never modifies the older snapshot.

## Reproducibility

- pin analyzer, rules, prompts, and models;
- record versions in the snapshot;
- store input hashes;
- hash-bind captured runtime sessions to the commit, snapshot, analyzer
  version, scenario, and session (implemented from decision
  [0057](../design-decisions/0057-runtime-capture-contracts.md)); stale or
  tampered captures are not used;
- keep generated artifacts deterministic;
- show a warning when the current commit differs from the snapshot.

## Deletion and recovery

- `.spec/analysis.sqlite` is a cache and history store;
- deleting it is safe;
- re-analysis rebuilds derived data;
- local finding annotations can be exported under `.spec/` so deletion is not
  lossy for human review metadata.

## Security

- static analysis is read-only;
- no repository code execution during static analysis or rendering;
- runtime capture is a separate explicit human-launched sandboxed step
  (decisions 0052, 0057, and 0058), not part of analysis or rendering;
- registered roots only;
- no absolute paths in generated artifacts;
- secrets excluded from scanning and AI context;
- localhost-only workbench by default.
