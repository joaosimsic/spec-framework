# 0072 — Boundary ownership policy detector

Status: accepted. Implements configured wrong-owner and forbidden boundary-access
review findings (`REV-006`) over directional boundary crossings from decisions
[0054](0054-directional-boundary-model.md),
[0056](0056-review-finding-contract.md), and
[0066](0066-review-signal-detectors.md). Mixed, bypassed, and leaked boundaries
without an explicit policy are implemented by decision
[0083](0083-boundary-violation-detectors.md); unnecessary indirection,
repeated conditions, and redundant branches are implemented by decision
[0084](0084-inefficiency-indirection-detectors.md); consistency drift detectors
are implemented by decision
[0085](0085-consistency-drift-detectors.md); behavior and implementation
ownership detectors are implemented by decision
[0086](0086-ownership-detectors.md); unconfigured unexpected lineage and
remaining inefficient logic remain target direction.

## Context

Boundary crossings already record direction, channel, role, resolution, owner,
confidence, and evidence, and their generated form maps each owner to a derived
conceptual component. Whether a specific component is the wrong owner of a
boundary is review policy: the derived model can show who accesses a boundary,
but it cannot infer which owner was intended. Without an explicit policy, a
claim of wrong ownership would overreach.

## Decision

### Configuration

- `spec-framework.json` under `diagnostics.REV-006.forbid` declares boundary
  ownership rules. Each rule has:
  - `component`: a derived conceptual component ID or label;
  - `channel`: boundary channel such as `environment`, `database`, `http`,
    `filesystem`, `queue`, `stdin`, `stdout`, or `unknown`;
  - `role`: `source` or `sink`.
- Invalid entries (missing component/channel, non-string values, or other roles)
  are ignored; an empty or absent rule list emits no `REV-006` findings.
- Rules are explicit review policy, not inferred intent or runtime proof.

### Detection

- A crossing matches when its owner maps to a derived conceptual component
  (`type: "component"`) and the endpoint channel, crossing role, and owner
  component ID or label match a configured rule. Interface, data-store,
  external, and relationship mappings are not component ownership.
- Matched crossings are grouped by owner component, channel, and role so
  multiple matching rules or repeated accesses produce one deterministic
  finding per owner/channel/role.
- One `REV-006` finding is emitted with:
  - category `boundary_violation`;
  - scope `component_id` set to the owning component;
  - affected IDs sorted matching crossing IDs;
  - evidence citing crossings with owner source anchors and a note naming the
    forbidden component/channel/role;
  - confidence combined from crossing enum confidence;
  - crossing, endpoint, and unresolved-target unknowns preserved, plus an
    explicit unknown that configured ownership is review policy and not runtime
    proof.
- Identity is `FIND-REV-006-<scope-hash>` from rule, category, component scope,
  and sorted crossing IDs; it excludes line numbers, timestamps, and rule order.

## Consequences

Positive:

- Reviewers can codify expected boundary ownership and get deterministic,
  evidence-bound findings for accesses from components that should not cross
  that boundary.
- The policy uses existing configuration without a schema version bump or new
  persisted artifact.

Negative:

- No violation is claimed without an explicit rule; default analysis only
  reports unresolved boundary access from `REV-002`.
- The rule evaluates static boundary crossings and does not prove runtime
  leakage or missing expected interfaces.
