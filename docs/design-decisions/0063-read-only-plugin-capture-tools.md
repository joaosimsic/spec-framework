# 0063 — Read-only plugin runtime capture tools

Status: accepted. Adds read-only plugin tools over redacted runtime capture
artifacts for decisions
[0057](0057-runtime-capture-contracts.md) and
[0062](0062-workbench-promotion-action.md). Capture launch, input, stop, and
promotion remain local human workbench actions only.

## Context

CLI and workbench routes could already inspect local and promoted capture
artifacts, but OpenCode agents had no read-only tool for capture evidence. The
authority boundary from decision 0057 forbids exposing launch, input, stop, or
promotion tools to agents.

## Decision

- `SpecPluginService` exposes `runtimeCaptures()` and `runtimeCapture(...)`
  over the existing capture store, using the current analysis snapshot for
  staleness and the declared scenario for local artifact validation.
- `spec_runtime_list` returns redacted local and promoted session summaries:
  source, scenario and session IDs, integrity, staleness, status, observation
  count, and rejection reasons. Tampered or incomplete artifacts remain visible
  without observations.
- `spec_runtime_show` reads one redacted session artifact from local or
  promoted storage, returning its validated session, observations, manifest,
  and scenario binding. It never executes a live process.
- The plugin exposes no launch, input, stop, or promotion tool. Read-only
  review agents may call the two new read tools; mutation remains local
  human workbench authority.
- Decision [0069](0069-runtime-findings-review-query.md) adds the read-only
  `spec_runtime_findings` tool over recomputed runtime reconciliation
  findings; it exposes no annotation mutation either.

## Consequences

Positive:

- Agents and reviewers can inspect scenario-scoped runtime evidence without
  source reads, tampering, or gaining capture control authority.
- Plugin, CLI, and workbench all share the same validated artifact store and
  redaction guarantees.

Negative:

- The tools return stored capture evidence only; the Run surface from decision
  [0064](0064-workbench-run-surface.md) owns human capture actions, while
  reconciliation, static overlays, and review findings over runtime evidence
  remain target direction.
