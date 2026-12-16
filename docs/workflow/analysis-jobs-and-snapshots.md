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
- schema version (currently 3; a bump gives the same inputs a new snapshot
  identity so stale generated output is not reused);
- rule version;
- prompt and model versions for AI outputs;
- input hashes;
- node, edge, flow, and finding counts;
- target direction: captured runtime session and observation references bound
  to the snapshot from decision
  [0052](../design-decisions/0052-interactive-runtime-capture.md);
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
- target direction: observed runtime divergence and newly confirmed or
  contradicted static paths from captured sessions;
- coverage changes;
- entry-point changes.

Comparison never modifies the older snapshot.

## Reproducibility

- pin analyzer, rules, prompts, and models;
- record versions in the snapshot;
- store input hashes;
- target direction: hash-bind captured runtime sessions to the commit,
  snapshot, analyzer version, scenario, and session; stale or tampered captures
  are not used;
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
- target direction: runtime capture is a separate explicit human-launched
  sandboxed step (decision 0052), not part of analysis;
- registered roots only;
- no absolute paths in generated artifacts;
- secrets excluded from scanning and AI context;
- localhost-only workbench by default.
