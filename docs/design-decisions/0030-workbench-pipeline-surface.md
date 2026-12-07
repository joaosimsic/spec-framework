# 0030 — Workbench pipeline, cluster map, and full-width source

Status: accepted. Supersedes the flows exclusion and source layout portion of
[0022](0022-map-review-workbench.md). Qualifies the Map presentation of
[0029](0029-comprehensible-capability-graph.md).

## Context

Paper Workbench v3 defined three persistent surfaces: Map, Pipeline, and
Review. The Pipeline surface exposes the generated static flows as
entry-point pipelines, grouped by CLI, HTTP, and library API boundaries. The
Map gained cluster regions, aggregate cross-cluster relations, and progressive
zoom disclosure. Source reading moved out of the split map layout into a full
width reader.

Decision 0022 removed flows from the workbench so the product had one review
destination. The generated flow data still carries entry points, sources,
sinks, and unknowns. The new surface presents that evidence without turning
flows into intent or analyzer bookkeeping.

## Decision

- The workbench has three primary surfaces: **Map**, **Pipeline**, and
  **Review**.
- Pipeline is read-only and generated. It groups flows by entry-point kind,
  shows inputs, capability sequence, outputs, selected step evidence, and
  unresolved calls or limits. It never drafts or decides a proposal.
- Entry-point metadata is served from the latest snapshot through
  `/api/v1/projects/:id/entry-points`. The existing `/flows` response shape
  stays unchanged.
- Map renders deterministic cluster regions: subsystem clusters plus grouped
  Data and External clusters. Cross-cluster relations aggregate into counted
  edges. Scroll zoom alone expands every visible cluster in place: cluster
  radii, node orbits, and node marks grow, cluster labels and all node labels
  appear, then intra-cluster relations and low-signal links. Labels, port
  badges, and edge badges share a capped visual scale so zoom creates space
  without oversized annotations. Edge endpoints and port badges stay anchored
  to visible node and cluster boundaries at every zoom level. Scroll never
  recenters or selects a cluster. Map single clicks never select nodes or
  clusters; map pointer drags pan from any target.
  Architecture-pane selection emphasizes and labels direct relations.
  Double-clicking a map node opens its dossier.
- Filtering never removes cluster shells; hidden kinds disappear inside their
  cluster.
- Source opens as a full-width reader. The selection still identifies the
  node, and Back to node preserves it.
- Review keeps one queue for proposals, gaps, and findings, with queue search,
  explicit overflow, and proposal change summaries.

## Consequences

Positive:

- Entry-point behavior, data access, and unresolved paths are readable without
  opening the CLI.
- Map structure stays stable across selection and zoom.
- Source reading gets the full width it needs for real files.

Negative:

- Pipeline is a third destination and needs its own navigator and selection
  state.
- Cluster aggregation is derived in the workbench from graph data; lower zoom
  levels cap visible clusters until the relation level reveals all of them.
- Branch and error counters shown in the Paper reference are not part of the
  current flow IR. Pipeline shows unresolved calls and reached limits instead.

## Rules

- Never fabricate flow metrics that the snapshot does not contain.
- Never let Pipeline mutate design, findings, or generated output.
- Never hide cluster boundaries when filtering members.
- Never require a cluster click or navigator selection to reveal node labels or
  relations. Selection is for focused dossier context and relation labels, not
  zoom expansion.
- Never select architecture from map single clicks. The architecture pane owns
  single-click selection; map double-click opens the node dossier.
- Keep cluster centers anchored while zoom layout expands. Node orbit and cluster
  shell growth must not move the cluster under the scroll cursor.
- Keep node marks scaled with zoom while labels, ports, and edge badges keep
  their capped visual scale.
- Keep edge endpoints and port badges anchored to the visible node and cluster
  boundaries at every zoom level.
- Keep `/flows` stable for refinement packets and external consumers.
- Source remains limited to files recorded in the latest snapshot.
