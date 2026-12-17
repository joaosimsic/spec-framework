# 0076 — Boundary and lineage read surfaces

Status: accepted. Adds dedicated query sections, workbench API endpoints, and
read-only plugin tools for directional boundaries and branch-aware lineage over
the generated spec records from decisions
[0054](0054-directional-boundary-model.md) and
[0055](0055-lineage-path-contract.md). Decision
[0077](0077-review-packet-boundary-lineage.md) adds packet inclusion, and
decision [0079](0079-pipeline-lineage-panel.md) adds Pipeline lineage
presentation, and decision
[0080](0080-map-boundary-lineage-evidence.md) adds Map node boundary/lineage
evidence; Map-wide geometry remains target direction.

## Context

The generated spec already carried directional boundary endpoints/crossings and
branch-aware lineage nodes/paths, and Review findings were available through
`findings` and the plugin `spec_findings` tool. Boundaries and lineage were only
reachable inside the full spec or unfiltered query sections, and the plugin had
no read-only boundary or lineage tool.

## Decision

### Query sections

- Add filtered generated query sections:
  - `boundary-endpoints`: filter by endpoint ID, kind, channel, label, or target
    identity;
  - `boundary-crossings`: filter by crossing ID, role, operation, owner
    component, or owner symbol;
  - `lineage-paths`: filter by path ID, entry point, status, source crossing, or
    sink crossing;
  - `lineage-nodes`: filter by node ID, kind, label, or reference.
- `findings` and `review-findings` honor `--name` by matching finding ID, rule,
  category, title, explanation, or recommendation.
- Existing full `boundaries` and `lineage` sections remain available.

### Workbench API

- Add read-only project endpoints:
  - `GET /api/v1/projects/:id/boundaries` returns generated boundary endpoints
    and crossings;
  - `GET /api/v1/projects/:id/lineage` returns generated lineage nodes and
    paths.
- Missing generated spec returns 404; existing `/findings` and `/spec` routes
  remain unchanged. Responses preserve evidence, confidence, and explicit
  unknowns and never read source files.

### Plugin service and tools

- `SpecPluginService.boundaries` filters endpoints and crossings by `name`,
  `channel`, and `role`, returning snapshot ID, commit, endpoints, and
  crossings.
- `SpecPluginService.lineage` filters paths by `name`, `entry_point`, and
  `status`, returning snapshot ID, commit, matching paths, and their nodes plus
  name-matching nodes.
- Add read-only tools `spec_boundaries` and `spec_lineage`. The `spec-reviewer`
  agent may call them; other agents keep them denied through existing agent
  permissions.
- No launch, write, approval, or source-reading authority is added.

## Consequences

Positive:

- Reviewers and agents can inspect boundary ownership and branch-aware lineage
  by channel, role, entry point, status, or name without loading the full spec
  or reading source.
- Filtering is deterministic, read-only, and uses existing generated records
  without schema changes.

Negative:

- Map still lacks full directional boundary and lineage context beyond the
  capture entry-surface overlay.
