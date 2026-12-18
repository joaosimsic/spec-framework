# 0079 — Pipeline source-to-sink lineage panel

Status: accepted, amended by
[0092](0092-pipeline-bounded-paths-and-lineage-linking.md) for bounded path
alternatives, full branch context, and exact-ref lineage step linking. Adds
generated boundary and lineage evidence to the Pipeline
workbench surface from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0054](0054-directional-boundary-model.md), and
[0055](0055-lineage-path-contract.md). Decision
[0080](0080-map-boundary-lineage-evidence.md) adds node dossier boundary and
lineage evidence to Map; Map-wide geometric overlay remains target direction.

## Context

The workbench loaded generated flows but not the directional boundary catalog
or branch-aware lineage graph. Pipeline showed step sequences, inputs, outputs,
and unknowns, while source-to-system-to-sink lineage paths with branch, state,
and crossing context remained available only through CLI, API, query, and
packets.

## Decision

- Workbench workspace loading also fetches project boundaries and lineage from
  `GET /projects/:id/boundaries` and `GET /projects/:id/lineage`.
- Pipeline matches lineage paths to the selected entry point and projects each
  path into:
  - status (`complete`, `unresolved`, or `truncated`) and enum confidence;
  - source and sink boundary label, channel, target identity/reason, and role;
  - ordered steps with node label, kind, branch condition/case/edge, and state
    operation/target;
  - explicit unknown details.
- The Pipeline surface adds a **Source-to-sink paths** panel after capture
  evidence and before selected-step detail. It shows up to three paths initially
  with an explicit expand control, visible path count, status labels, source and
  sink boundary context, branch/state chips, and unknown lists. When no paths
  resolve, it says so explicitly rather than fabricating a chain.
- The panel is read-only and source-free: it uses generated boundary/lineage
  records, keeps unresolved and truncated evidence visible, and does not claim
  runtime completeness. Map directional boundary/lineage context remains target
  direction.

## Consequences

Positive:

- Reviewers can follow generated source → processing/state → sink paths with
  branch and state context directly in Pipeline without reading source.
- The UI reuses existing boundary and lineage records with no schema changes.

Negative:

- Map geometry still lacks directional boundary drawing and path highlighting.
- Pipeline step selection is not yet linked bidirectionally to lineage step
  cards or source anchors from lineage nodes.
