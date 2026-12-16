# 0074 — Workbench snapshot comparison API

Status: accepted. Implements the read-only workbench HTTP surface for
`SnapshotComparator` over generated snapshot findings, boundaries, and lineage
from decision
[0056](0056-review-finding-contract.md). Decision
[0075](0075-review-snapshot-comparison-view.md) adds the Review comparison
presentation; comparative runtime-capture views remain target direction.

## Context

`SnapshotComparator` and `spec snapshots compare` already compared snapshots
and produced `new`, `persisted`, `changed`, and resolved finding entries with
evidence deltas plus boundary and lineage change sets. The documented
workbench compare endpoints were not implemented, and the runtime compare
method did not reject snapshots from different projects.

## Decision

- Add read-only endpoints:
  - `GET /api/v1/projects/:id/compare?from=<snapshot>&to=<snapshot>`;
  - `GET /api/v1/snapshots/:id/compare/:other`.
- Both endpoints return the full `SnapshotComparison` payload: elements,
  relationships, flows, findings (including comparative records and resolved
  entries), boundary endpoints/crossings, lineage paths, entry points, and
  coverage deltas.
- Missing `from` or `to` query parameters return 400. Unknown snapshots,
  snapshots from another project, mismatched projects, or malformed top-level
  paths return 404.
- `AnalysisRuntime.compare` returns null when either snapshot is missing or
  belongs to a different project. Comparison is read-only and never mutates
  the older snapshot.
- Workbench client code exposes a typed `getSnapshotComparison` request used
  by Review presentation from decision
  [0075](0075-review-snapshot-comparison-view.md).
- Comparative runtime-capture findings and runtime session/snapshot deltas are
  not part of this endpoint and remain target direction.

## Consequences

Positive:

- The documented snapshot comparison contract is available to the workbench
  client with explicit error behavior and project isolation.
- Existing `SnapshotComparator` behavior is reused without a new schema.

Negative:

- Reviewers still need the CLI until the Review presentation lands.
- Runtime-capture findings remain outside static snapshot comparison.
