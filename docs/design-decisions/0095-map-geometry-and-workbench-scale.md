# 0095 — Architecture-only target design, Map geometry, and workbench scale

Status: accepted. Amends decisions
[0020](0020-target-design-human-surface.md),
[0054](0054-directional-boundary-model.md),
[0079](0079-pipeline-lineage-panel.md), and
[0080](0080-map-boundary-lineage-evidence.md) for checklist items 5.4, 6.1,
6.6, and 11.1.

## Context

The target design schema is a closed architecture model, while boundary roles
and review findings are generated/configured in separate sections. The Map
currently shows node dossiers with boundary and lineage evidence, but directional
drawing, path highlighting, and interactive step/source drill-down remained
target direction. The workbench also has decided empty/loading/error/stale
states but no per-resource partial rendering or large-graph performance
fixture, and the remaining scope of Map-wide geometry needed a human choice.

## Decision

### Target design stays architecture-only

- `design/architecture.json` remains the closed version-1 architecture schema:
  systems, components, interfaces, data stores, external systems, and their
  relations. Boundary roles, channels, crossing ownership, and review findings
  do not enter the authored target schema.
- Directional boundaries and source-to-sink lineage remain generated sections
  from decisions 0054/0055; boundary-ownership and source-to-sink policies stay
  in `spec-framework.json` diagnostics configuration from decisions 0072/0073;
  review findings stay generated records from decision 0056.
- Documentation and tests state this separation explicitly; checklist 5.4 is
  satisfied by confirming architecture-only scope rather than extending the
  target schema.

### Map geometry and interactive drill-down

- Map renders directional boundary endpoints/crossings and highlights
  source-to-sink lineage paths over the derived architecture. A reviewer can
  select a path or step to navigate to its owning node/behavior/entry context
  and optional source-evidence drill-down; source-free dossiers remain the
  primary comprehension path.
- Large boundary, lineage, and node sets use explicit paging or cutoff counts
  with discoverable show-more/overflow controls. Large lineage sets are paged
  or sliced for display with explicit counts and bounded traversal; display
  paging never creates silent omission or claims completeness.
- Unresolved, ambiguous, truncated, and unlinked path steps remain visibly
  explicit in the Map and Pipeline presentations. Steps whose static identity
  is not uniquely linked do not receive invented links; the presentation
  preserves the explicit unlinked/unknown state.
- Entry-surface runtime overlays continue to show explicit internal-execution
  unknowns unless cooperative trace observations from decision 0093 provide
  linked internal steps for the declared scenario coverage.

### Partial and large-graph workbench states

- Shared empty, loading, error, stale, and partial states are used across
  workbench surfaces and covered by tests. When one workspace resource fails,
  the primary shell renders the resources that succeeded and shows a visible
  unavailable/partial state for failed resources instead of failing the whole
  workspace without context.
- Large-graph behavior is validated with a deterministic fixture and explicit
  paging/truncation or renderer threshold behavior. Interaction and
  discoverability remain usable, and no bounded display slice is presented as
  complete. Thresholds chosen for display performance are recorded and visible
  as display limits, never as hidden data removal.

## Consequences

Positive:

- Target design ownership stays simple and does not duplicate generated
  boundary/review models.
- Reviewers can inspect directional paths and navigate to evidence directly on
  the Map with explicit bounds and unknowns.
- Partial failures and large graphs no longer degrade silently.

Negative:

- Map geometry and paging add frontend complexity and fixture maintenance.
- Boundary roles intentionally cannot be authored as target-design elements;
  policy configuration remains a separate surface.
