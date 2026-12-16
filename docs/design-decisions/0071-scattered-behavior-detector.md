# 0071 — Scattered behavior detector

Status: accepted. Amends the `REV-001` scope split in decision
[0066](0066-review-signal-detectors.md). The detector runs in
`ReviewSignalEngine` inside `DiagnosticsEngine`; remaining review categories
from decision
[0056](0056-review-finding-contract.md) remain target direction.

## Context

Decision [0066](0066-review-signal-detectors.md) grouped every normalized
nontrivial behavior match under `REV-001` duplicated behavior, using a shared
component scope only when every affected symbol mapped to one component and a
global scope otherwise. It could not distinguish an intentional local duplicate
from the same responsibility repeated across separate derived components, which
is the scattered-processing review target in decision
[0051](0051-ai-generated-code-review-and-lineage.md).

## Decision

### Ownership and rule split

- Behavior groups keep the normalized structural matching, test/trivial
  exclusions, stable ordering, error/unknown handling, and evidence anchors from
  decision [0066](0066-review-signal-detectors.md).
- Component ownership uses only mappings whose target is a derived conceptual
  component (`type: "component"`). Interface, data-store, external, and
  relationship mappings are not owners.
- When the affected symbols map to at least two distinct derived components,
  the group emits one `REV-005` finding with category `scattered_behavior` and
  title “Scattered behavior”.
- Otherwise the group emits one `REV-001` finding with category
  `duplicate_behavior` as before. A cross-component duplicate emits only
  `REV-005`, never both rules.
- Unmapped symbols remain in the affected IDs and evidence. The finding records
  that some duplicated symbols have no conceptual component mapping and keeps
  ownership statements explicit about being derived, not human intent.

### Finding fields

- Identity remains deterministic:
  `FIND-REV-005-<scope-hash>` from rule, category, global scope, and sorted
  affected symbol IDs; it excludes line numbers, component ordering, and
  timestamps.
- Scope is global (`component_id: null`) because the behavior spans multiple
  components. Affected IDs are the sorted mapped and unmapped symbols.
- Evidence references each behavior contract with its first source anchor and a
  note naming the owning component label when mapped.
- Confidence is `inferred`. Unknowns state that normalized structural similarity
  does not prove identical intent, that separate ownership is inferred from the
  derived architecture, and that unmapped symbols exist when applicable.
- Explanation names the symbols and owning component labels; recommendation
  suggests consolidating the behavior under one owner or routing both
  components through a shared capability.

## Consequences

Positive:

- Reviewers can separate local duplication from repeated behavior scattered
  across unrelated derived components without duplicate reports.
- Ownership filtering uses actual conceptual components instead of arbitrary
  implementation mappings, improving boundary and behavior scoping.

Negative:

- The detector still requires identical normalized behavior structure;
  partial or semantically similar scattered logic remains a later rule.
- Derived ownership may disagree with intended ownership; the finding keeps
  that limitation explicit.
