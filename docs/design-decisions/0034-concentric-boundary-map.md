# 0034 — Concentric boundary Map

Status: accepted. Implements [the boundary model](../architecture/boundary.md)
and replaces the workbench Map’s peer Data and External clusters.

## Context

The Map showed internal capabilities, interfaces, data stores, and external
systems as peer clusters. It could not answer which nodes the codebase owns,
which surfaces cross its edge, and which dependencies sit outside it. The Paper
Map design established a concentric model and the boundary model document
defined its rules.

## Decision

- The Map has three layers: internal capability clusters, boundary interface
  ports, and external points.
- Internal clusters contain only `system`, `subsystem`, and `component` nodes.
- Interface ports are owned surfaces. External points are derived data stores,
  I/O external systems, platform integrations, and the CLI actor.
- Package imports and runtime built-ins remain implementation evidence. They
  never render as Map external points.
- Every external relation crosses a named port. Counts aggregate at crossings.
- Unresolved I/O remains visible. Generic channels collapse into an
  `Other I/O` point per channel; names are never invented.
- The navigator gains a `BOUNDARY` group. The architecture tree stays internal.
- Filters expose Internal machinery, Interfaces, and External points. The ring
  and cluster shells never disappear.
- The Map reads derived evidence only. It does not author target design.

## Consequences

Positive:

- A reader can distinguish owned machinery, crossing surfaces, and external
  dependencies before reading detail.
- Port and crossing inspectors expose exact relation rows and source context.
- Full derived data can show more than the Paper fixture’s seven points.

Negative:

- The Map layout is denser and requires label and overflow handling.
- The external-point taxonomy must be maintained as new channels appear.
- The Paper fixture is a visual reference, not a fixed data set.

## Rules

- Never create a cluster shell for an interface or external point.
- Never render a package import or runtime built-in as an external point.
- Never drop unresolved I/O.
- Never hide the boundary ring or internal cluster shells with a filter.
- Never fabricate a boundary association or source location.
