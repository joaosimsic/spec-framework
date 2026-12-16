# 0075 — Review snapshot comparison view

Status: accepted. Adds the Review workbench presentation over the snapshot
comparison API from decision
[0074](0074-workbench-snapshot-comparison-api.md) and finding contract from
decision [0056](0056-review-finding-contract.md). Comparative runtime-capture
views and runtime session/snapshot deltas remain target direction.

## Context

Reviewers could compare snapshots through the CLI and API but could not select
a base snapshot or read finding evidence deltas and boundary/lineage changes in
the workbench. Resolved findings exist only in comparative output, so they were
invisible in the Review queue.

## Decision

- Review loads the current project's snapshot history and offers a “Compare”
  selector for the current snapshot or one earlier snapshot. Labels use the
  short commit and append “(dirty)” for dirty snapshots; internal snapshot and
  finding IDs remain behind technical details.
- Selecting an earlier snapshot fetches `GET /projects/:id/compare` for the
  earlier-to-current pair. Loading and failure states are explicit, failures
  can be retried, and choosing “Current only” clears the comparison view.
- The comparison panel appears above the selected Review reader and shows:
  - finding counts for `new`, `changed`, `persisted`, and `resolved`;
  - boundary endpoint, boundary crossing, and lineage path added/removed/changed
    counts;
  - finding rows with title, change label, confidence, short change note, and
    added/removed evidence deltas with source anchors, references, and notes;
  - an explicit no-differences state;
  - technical details listing finding IDs and changed boundary/lineage IDs.
- Persisted findings remain visible in the comparison list; resolved findings
  appear only in this comparative view and retain their base evidence as
  removed deltas.
- Comparison stays read-only. Local annotations, runtime capture artifacts,
  generated spec files, and the base snapshot are never mutated.
- Runtime-capture findings remain outside static snapshot comparison until a
  separate comparative runtime-capture contract lands.

## Consequences

Positive:

- Reviewers can judge what changed between AI-generation iterations from the
  primary Review surface, including new evidence and resolved findings without
  reading the CLI or raw IDs.
- The UI maps directly onto the existing deterministic comparison payload with
  no new persisted state.

Negative:

- Boundary and lineage changes are summarized by counts with IDs only in
  technical details until richer label projection is added.
- Runtime findings and session-to-session comparison remain target direction.
