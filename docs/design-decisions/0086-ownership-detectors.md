# 0086 — Behavior and implementation ownership detectors

Status: accepted. Implements deterministic `unclear_ownership` review signals
`REV-021` (title “Unclear behavior ownership”) and `REV-022` (title “Unclear
implementation ownership”) over behavior contracts, derived component mappings,
element anchors, and generated ownership coverage from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0056](0056-review-finding-contract.md),
[0066](0066-review-signal-detectors.md), and
[0085](0085-consistency-drift-detectors.md). Unconfigured unexpected lineage
and remaining inefficient logic findings remain target direction. Amends
decision [0056](0056-review-finding-contract.md) by adding the additive
deterministic finding category `unclear_ownership` without changing the finding
record shape or generated spec version.

## Context

Generated mappings and coverage already identify derived component ownership,
unassigned implementation, ambiguous assignments, and entry points without
implementation ownership. Existing diagnostics cover unmapped conceptual
elements (`ARC-012`), configured boundary ownership (`REV-006`), shared boundary
ownership (`REV-009`), and boundary mixing, bypass, and leakage
(`REV-010`–`REV-012`). Reviewers still need deterministic signals for production
behavior with no single derived component owner and for ownership coverage gaps
in implementation and entry points.

## Decision

### Shared ownership evidence

- Component ownership uses only mappings whose target is a derived conceptual
  component (`type: "component"`). Interface, data-store, external, and
  relationship mappings are not component ownership.
- Test and fixture behavior contracts (`tests` non-empty) are excluded.
- `REV-021` requires a non-empty derived component set and a provided mapping
  input; otherwise no ownership domain exists and no behavior ownership finding
  is emitted.
- `REV-022` reads generated coverage records directly and only suppresses
  unassigned identifiers already represented by an unowned production behavior
  reported under `REV-021`.

### Behavior ownership (`REV-021`)

- Resolve distinct derived component IDs for each production behavior's symbol
  ID and owner ID through component-only mappings.
- A behavior whose symbol and owner have no component mapping emits an unowned
  finding:
  - category `unclear_ownership`, family `deterministic`, severity `warning`;
  - symbol scope and affected behavior contract ID;
  - evidence references the behavior contract with its source anchor and a note
    stating that no derived component mapping exists for the symbol or owner;
  - explanation names the behavior and whether its owner is recorded and
    unmapped;
  - confidence `inferred`;
  - unknowns state that missing derived ownership may reflect support files,
    incomplete coverage, or intentionally unowned code and that derived
    ownership does not prove intended human ownership.
- A behavior whose symbol or owner maps to multiple distinct components, or
  whose symbol and owner each map to one different component, emits a
  conflicting ownership finding:
  - category `unclear_ownership`, family `deterministic`, severity `warning`;
  - symbol scope and affected behavior contract ID;
  - evidence references the behavior contract with a source anchor and conflict
    note, plus each involved component mapping ID with its implementation and
    component labels;
  - explanation lists the conflicting symbol and owner component assignments in
    deterministic order;
  - confidence `ambiguous`;
  - unknowns state that conflicting mappings may reflect shared interfaces,
    derived ownership ties, or incomplete mapping and that derived ownership
    does not prove intended human ownership.
- A behavior with one consistent component owner or an owner fallback mapping
  emits nothing.
- Identity is `FIND-REV-021-<scope-hash>` from rule, category, symbol scope,
  and affected behavior contract ID; line movement, mapping order, and input
  order do not change it.

### Implementation ownership (`REV-022`)

- Inspect generated coverage `unassigned`, `ambiguous`, and
  `behavior_without_implementation` ownership gaps. `unmapped` conceptual
  elements remain owned by `ARC-012`, and `partial` is not duplicated.
- Unassigned identifiers already present as an unowned production behavior
  symbol or owner ID under `REV-021` are skipped to avoid double reporting.
- Each remaining identifier emits one finding:
  - category `unclear_ownership`, family `deterministic`, severity `warning`,
    title “Unclear implementation ownership”;
  - scope derived from the identifier when it is an entry point or symbol,
    otherwise global;
  - affected IDs equal to the sorted identifier;
  - evidence references the identifier with its element or entry-point source
    anchor when available and a note naming the ownership gap;
  - confidence `inferred` for unassigned implementation, `ambiguous` for
    ambiguous implementation ownership, and `unknown` for an entry point without
    implementation ownership;
  - unknowns state that generated coverage may reflect support files,
    incomplete analysis, or configured or unsupported paths and that derived
    ownership does not prove intended human ownership.
- Missing coverage input emits no `REV-022` findings.
- Identity is `FIND-REV-022-<scope-hash>` from rule, category, scope, and
  affected identifier; line movement and coverage ordering do not change it.

### Evidence and authority

- Both rules use existing behavior contracts, element and entry-point anchors,
  component mappings, and generated coverage. They add no runtime execution,
  configuration keys, generated record shape changes, or authority to approve,
  reject, or certify code.
- Findings are deterministic `FIND-` records with enum confidence and explicit
  unknowns, and flow through existing Review, query, packet, plugin, and
  workbench finding surfaces without new UI code.

## Consequences

Positive:

- Reviewers receive deterministic, source-free signals for unowned or
  conflicting behavior ownership and for implementation or entry-point
  ownership coverage gaps, each anchored to generated evidence.
- Ownership findings stay separate from duplicated/scattered behavior,
  boundary rules, and consistency drift rules while sharing the same stable
  finding contract.

Negative:

- Derived ownership gaps are review candidates: support files, shared
  interfaces, and intentionally unowned code may explain a finding.
- Ownership sprawl inside one component and unconfigured unexpected lineage
  remain target direction.
