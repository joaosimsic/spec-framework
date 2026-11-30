# 0021 — Architecture-level gaps and outline-first workbench

Status: accepted. Refines [0020](0020-target-design-human-surface.md) and
[0017](0017-behavior-derived-architecture.md).

## Context

The first target-design release produced an unusable comparison. The derived
model created one conceptual interface per exported symbol (162 on this
repository), one data store per call expression (including wrapper calls such
as `attempt(() => database.query(...))`), and the gap engine compared every
kind. With an empty design the Gap view listed 213 findings; the System graph
was equally dense.

The product is a human tool. A comparison that lists implementation details
is not a comparison of architectures.

## Decision

### Derived model granularity

- Library API surfaces aggregate to one interface element per package anchor.
  Exported symbols live in the element's `public_surface`, not as separate
  conceptual nodes.
- HTTP route groups aggregate to one interface element per route group.
- Data access aggregates to one data store per channel boundary
  (database, filesystem, network, queue, external, standard stream). Individual
  accessor targets stay in `data_access`.
- The data-access classifier matches the callee expression only, never the
  call's arguments, so a wrapper call does not inherit the data access of its
  callback.
- Components, subsystems, system, and external systems keep their behavior-
  derived identity.

### Gap semantics

- An empty design produces no findings and `design_ready: false`. The view
  shows a next step instead of a list.
- Gap findings compare architecture units:
  - target components without a derived component are unimplemented;
  - derived components without a matching target element are unplanned;
  - code connections between matched components that the design does not
    contain are reported.
- Derived-only interfaces, data stores, and external systems never create
  findings. They remain available through the System view.
- Target elements may declare optional `anchors` (package names, command
  names, routes). Matching checks anchors first, then falls back to name
  tokens. Anchors are authored hints, not evidence; a target record still
  requires no repository evidence.

### Workbench

- The workbench uses an engineering-console layout: navigation rail, compact
  summaries, panels with a single hierarchy.
- The System view is outline-first. A tree shows system → subsystem →
  component → surface/data/external, with an inspector beside it. The force
  graph is an optional toggle for exploration, not the primary surface.
- Gap findings are grouped by kind with counts; Target presents the design as
  a document with a proposal review rail.
- Machine-facing metadata stays behind explicit technical-details disclosures.

## Consequences

Positive:

- The conceptual graph stays small and readable as a system description.
- Gap output is actionable: a handful of component-level differences instead
  of hundreds of implementation details.
- Anchor hints make matching predictable without reintroducing curated
  evidence mapping.
- The workbench scales to repositories with many exported symbols.

Negative:

- Symbol-level surfaces are still visible, but only inside aggregated
  elements; their individual conceptual identity is gone.
- Data stores become channel-level boundaries, losing per-call precision on
  the primary surface.
- A target data store or external system only compares when the human designs
  one explicitly.
- The outline view replaces the graph-first default; graph exploration is one
  click away.

## Rules

- Never emit a gap finding for derived data stores, external systems, or
  interfaces.
- Never derive a conceptual node from a call's arguments.
- Never aggregate across package anchors or route groups.
- Never present the Gap view without a design; show the next step.
- Never require repository evidence for anchors or target elements.
- Never make the force graph the only way to read the architecture.
