# 0080 — Map node boundary and lineage evidence

Status: accepted. Adds directional boundary and branch-aware lineage evidence
to Map node dossiers from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0054](0054-directional-boundary-model.md), and
[0055](0055-lineage-path-contract.md). Map-wide directional boundary overlay
geometry and interactive lineage drill-down remain target direction.

## Context

Map displayed the conceptual architecture, old data/external boundary model,
behavior contracts, and capture entry-surface overlay. Directional boundary
crossings and source-to-sink lineage paths already loaded for Pipeline were not
projected into the node dossier, so Map reviewers could not see which crossings
a selected component owned or which lineage paths touched it.

## Decision

- Map derives selected-node evidence from generated boundaries, lineage,
  behavior contracts, and implementation mappings:
  - boundary crossings where the crossing owner component equals the selected
    node, joined to endpoint label, channel, target identity/reason, role,
    resolution, confidence, and combined unknowns; crossings with missing
    endpoints are omitted.
  - lineage paths whose source/sink crossing is owned by the node or whose
    steps reference an owned crossing or a behavior contract mapped to the
    node's implementation symbols.
- Node dossier adds two source-free sections when evidence exists:
  - **Boundary crossings**: crossing count and compact rows with label, role,
    channel, resolution, confidence, target, and explicit unknowns (first ten
    with overflow count).
  - **Lineage paths**: path count and rows with status label, source → sink
    labels, ordered step labels with branch/state modifiers, and explicit
    unknowns (first eight with overflow count).
- Both sections are read-only, use generated evidence only, preserve unknowns,
  and do not claim runtime completeness or mark unobserved paths as dead.
- Map-wide directional boundary drawing, path highlighting, and interactive
  path-to-step/source drill-down remain target direction.

## Consequences

Positive:

- Reviewers inspecting a component see its owned directional crossings and the
  source-to-sink paths touching it without leaving Map or reading source.
- Map and Pipeline share the same lineage path projection, keeping status,
  branch, state, and unknown presentation consistent.

Negative:

- Evidence appears only inside a selected node dossier; Map geometry itself is
  still unchanged.
- Overflow limits hide additional crossings/paths beyond ten/eight with only a
  count until expansion is added.
