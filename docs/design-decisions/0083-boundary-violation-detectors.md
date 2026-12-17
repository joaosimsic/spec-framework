# 0083 — Mixed, bypassed, and leaked boundary detectors

Status: accepted. Implements policy-free boundary review signals `REV-010`
(`boundary_violation`, title “Mixed boundary responsibility”), `REV-011`
(`boundary_bypass`, title “Bypassed boundary”), and `REV-012`
(`boundary_violation`, title “Leaked boundary flow”) over directional boundary
crossings, lineage paths, behavior contracts, and derived component ownership
from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md), and
[0056](0056-review-finding-contract.md). Unnecessary indirection, repeated
conditions, and redundant branches are implemented by decision
[0084](0084-inefficiency-indirection-detectors.md); consistency drift detectors
are implemented by decision
[0085](0085-consistency-drift-detectors.md); behavior and implementation
ownership detectors are implemented by decision
[0086](0086-ownership-detectors.md); unconfigured unexpected lineage and
remaining broader inefficiency findings remain target direction.

## Context

`REV-006` detects boundary ownership only when a reviewer configures forbidden
component/channel/role rules, and `REV-009` detects one boundary endpoint shared
by multiple derived components. Reviewers still need deterministic signals for
mixed source/sink responsibility in one owner, source-to-sink paths that stay
inside one owner without passing through another component, and direct
cross-component source-to-sink flows with no observed processing. These signals
must not require policy configuration and must not claim intent or runtime
proof.

## Decision

### Mixed boundary responsibility (`REV-010`)

- Group boundary crossings by owner callable implementation and symbol. An
  owner that has at least one source crossing and at least one sink crossing
  emits one `REV-010` finding.
- Finding fields:
  - category `boundary_violation`, family `deterministic`, severity `warning`;
  - scope is `symbol_id` for a symbol owner, otherwise `component_id` when
    mapped, otherwise global;
  - affected IDs are the sorted crossing IDs;
  - evidence cites each crossing with owner file/line anchor and a note naming
    resolution, channel, role, and owner label;
  - explanation names the owner and sorted source and sink channels;
  - confidence combines crossing enum confidence;
  - unknowns preserve crossing and endpoint unknowns plus an explicit note that
    mixed source and sink responsibility is static structure and may be
    intentional for a focused adapter or relay.
- Identity is `FIND-REV-010-<scope-hash>` from rule, category, scope, and
  sorted crossing IDs; line numbers and ordering are excluded.
- Crossings with only source or only sink roles emit nothing.

### Bypassed boundary (`REV-011`)

- Inspect complete lineage paths with both source and sink crossing IDs whose
  crossings and endpoints resolve and whose ownership unit is the same. The
  ownership unit is the derived component when the crossing owner maps to one,
  otherwise the owner symbol or implementation ID.
- A path is bypassed when every callable lineage step on the path belongs to
  that same ownership unit, at least one callable step exists, and no unknown
  lineage node appears.
- Matched paths are grouped by entry point, ownership unit, source channel, and
  sink channel. One `REV-011` finding is emitted per group with:
  - category `boundary_bypass`, family `deterministic`, severity `warning`;
  - entry-point scope and sorted affected lineage path IDs;
  - evidence citing each lineage path with source-crossing owner anchor and a
    note naming status, channel pair, and owner label;
  - explanation names the entry point, path count, channel pair, and owner;
  - confidence combined from path enum confidence;
  - unknowns preserve path, crossing, and endpoint unknowns plus an explicit
    note that single-owner pass-through is static evidence and may be an
    intentional adapter, relay, or interface implementation.
- Identity is `FIND-REV-011-<scope-hash>` from rule, category, entry-point
  scope, and sorted path IDs.
- Unresolved paths, unmatched owners, and paths that traverse another
  component or callable ownership unit emit nothing.

### Leaked boundary flow (`REV-012`)

- Inspect complete lineage paths with both source and sink crossing IDs whose
  crossings resolve to distinct derived conceptual components.
- A path is a direct cross-component leak when:
  - every callable lineage step belongs to one of the two boundary-owning
    components and at least one callable step exists;
  - no unknown, condition, or loop lineage node appears; and
  - every state step is a declaration only, with no read, write, or mutation.
- Matched paths are grouped by entry point, source component, sink component,
  source channel, and sink channel. One `REV-012` finding is emitted per group
  with:
  - category `boundary_violation`, family `deterministic`, severity `warning`;
  - entry-point scope and sorted affected lineage path IDs;
  - evidence citing each lineage path with source-crossing owner anchor and a
    note naming status, channel pair, and source and sink component labels;
  - explanation names the entry point, path count, channel pair, and both
    components;
  - confidence combined from path enum confidence;
  - unknowns preserve path, crossing, and endpoint unknowns plus an explicit
    note that direct cross-component flow is static evidence and component
    decomposition or delegation may be intentional.
- Identity is `FIND-REV-012-<scope-hash>` from rule, category, entry-point
  scope, and sorted path IDs.
- Unresolved paths, same-component paths, paths with conditions, loops, state
  reads/writes/mutations, unknown nodes, or a callable from another component
  emit nothing.

### Evidence and authority

- All three rules use existing boundary endpoints, crossings, lineage nodes and
  paths, behavior contracts, element anchors, and component mappings. They add
  no runtime execution, configuration keys, generated spec schema changes, or
  authority to approve or reject code.
- Findings remain deterministic `FIND-` records with enum confidence and are
  exposed through existing Review, query, packet, plugin, and workbench finding
  surfaces without new UI code.

## Consequences

Positive:

- Reviewers receive deterministic, source-free signals for mixed boundary
  responsibility, single-owner boundary bypasses, and direct cross-component
  source-to-sink leaks without configuring policy.
- Findings stay evidence-bound with source anchors, enum confidence, and
  explicit unknowns that prevent overclaiming intent.

Negative:

- Callable-level mixing and single-owner pass-through can be intentional for
  adapters and relays; findings remain review candidates.
- Static lineage cannot observe hidden runtime processing; unresolved paths
  stay with `REV-003` and are not classified as bypasses or leaks.
