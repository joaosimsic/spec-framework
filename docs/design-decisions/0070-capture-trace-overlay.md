# 0070 — Capture trace overlay on Map and Pipeline

Status: accepted. Adds a read-only capture trace overlay for the current
snapshot on Map and Pipeline over the static-linkage and reconciliation
contracts from decisions
[0067](0067-capture-static-linkage.md),
[0068](0068-runtime-reconciliation.md), and
[0069](0069-runtime-findings-review-query.md). Internal callable/branch/state/
sink overlays, dead-behavior and resolved-unknown findings, live active-session
overlays, comparative capture views, and query/plugin overlay sections remain
target direction.

## Context

Capture observations already link uniquely matched inputs to static entry
surfaces and derive entry-point, component, flow, lineage, and boundary
context, and recomputed runtime findings appear in Review, query, and plugin
surfaces. Map and Pipeline could not show which entry surfaces or
capabilities received captured inputs, so reviewers had to move between Run
and the static architecture views.

## Decision

### Derived overlay contract

- `GET /api/v1/projects/:id/capture/overlay?session=<id>` returns a read-only
  overlay derived from valid, current, stopped local and promoted captures
  bound to the current snapshot. Active, stale, tampered, missing, and
  snapshot-mismatched captures are excluded.
- Duplicate local/promoted copies of the same session dedupe by session ID
  with local evidence preferred. `session` selects one current stopped session;
  invalid IDs return 400 and unknown or ineligible sessions return 404.
- The response contains:
  - session summaries with observation, linked, unlinked, and finding counts;
  - entry points with label, symbol ref, linked component/flow/lineage/crossing
    IDs, observation IDs/summaries, session IDs, and scenario names;
  - aggregate linked static context IDs for Map and Pipeline highlighting;
  - unlinked captured inputs with summary, concrete reason, and associated
    runtime finding IDs;
  - total linked/unlinked input counts, finding count, and explicit unknowns.
- Overlay evidence distinguishes **entry-surface links** from **static
  context** and **unobserved internals**. Internal callables, branches, state
  changes, and sink crossings are never marked observed. Unobserved behavior or
  unobserved surfaces are not proof of dead behavior.
- The overlay is never written into generated spec, SQLite finding tables,
  capture artifacts, scenarios, or design files.

### Map and Pipeline presentation

- Map and Pipeline expose a shared capture-overlay selector for all current
  captures or one specific session, with visible scope/failure/loading state.
- Map marks mapped components linked to captured entry surfaces with a
  distinct capture ring and legend entry, and adds a “Capture evidence”
  dossier section listing entry-point labels, observation summaries, and
  scenario names. Unmapped entry points produce an explicit unknown rather
  than a guessed highlight.
- Pipeline marks flows whose entry point received captured inputs, annotates
  only the entry step as capture-linked, and adds a capture evidence panel.
  Downstream steps remain visually unobserved with explicit scope text.
- Unmatched captured inputs stay visible in the overlay banner and API data,
  not attached to a flow or map component.
- Primary surfaces show labels and scope, not observation/session identifiers;
  technical identifiers remain behind existing drill-down/API detail.

## Consequences

Positive:

- Reviewers can see where captured inputs entered the derived architecture
  directly on Map and Pipeline with honest entry-surface limits.
- Overlay computation is shared with the current capture catalog and requires
  no new persisted artifacts or schema versions.

Negative:

- The overlay cannot show internal execution, branches, state changes, or sink
  crossings until capture observes deeper callable evidence.
- Only stopped current captures are overlaid; live sessions remain in Run.
