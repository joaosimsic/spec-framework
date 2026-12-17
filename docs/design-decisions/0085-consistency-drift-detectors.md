# 0085 — Consistency drift detectors

Status: accepted. Implements deterministic `consistency_drift` review signals
`REV-016`–`REV-020` over behavior contracts, parameter type contracts,
configuration expressions, static data-access records, and derived owner and
component mappings from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0056](0056-review-finding-contract.md), [0066](0066-review-signal-detectors.md),
and [0084](0084-inefficiency-indirection-detectors.md). Behavior and
implementation ownership detectors are implemented by decision
[0086](0086-ownership-detectors.md); unconfigured unexpected lineage and
remaining inefficient logic findings remain target direction.

## Context

Behavior contracts already expose a callable's owner, parameter contract, throws,
catch and control nodes, side effects, configuration reads with normalized
enclosing expressions, data-access kinds and channels, and source anchors.
Generated components and mappings identify shared derived ownership. Comparable
callables with divergent error, state, type, configuration, or data handling
were visible in those records but not surfaced as deterministic review findings.

## Decision

### Comparable callables

- Consistency peer matching uses production behavior contracts only: contracts
  with test/fixture evidence, no owner, unknown behavior nodes, or no nontrivial
  behavior are excluded.
- Peer callables share one non-null owner ID (module or class) and identical
  ordered parameter contracts (`name`, `type`, `optional`, `rest`).
- Type drift uses structurally equivalent callables in one owner instead:
  behavior nodes, edges, returns, throws, side effects, data accesses, external
  calls, and parameter count match after parameter-name normalization, while
  parameter type contracts (`type`, `optional`, `rest`) differ.
- Configuration drift compares the same environment key across production
  callables regardless of owner; it requires at least two distinct behaviors and
  statically traceable handling expressions.
- Matching is conservative: unknown behavior nodes and test/fixture contracts are
  skipped, untraceable configuration expressions are skipped rather than
  guessed, and return types are not compared.

### Error handling (`REV-016`)

- Peer callables are profiled by thrown error kinds (`new Error`, call-style
  error constructors, literal values, or generic expressions), explicit catch
  nodes, and whether they throw or catch at all.
- One finding is emitted per peer group when at least two profiles differ and at
  least one member throws or catches.
- Finding fields: category `consistency_drift`, family `deterministic`, severity
  `warning`, shared derived component scope when all affected symbols map to one
  component and global scope otherwise, sorted affected behavior contract IDs,
  evidence referencing each behavior with its anchor and error profile,
  explanation naming the owner and per-callable profiles, confidence `inferred`,
  and explicit unknowns that comparable callables and differing error handling
  may be intentional and static throw/catch records do not prove runtime error
  behavior.
- Identity is `FIND-REV-016-<scope-hash>` from rule, category, scope, and sorted
  affected behavior IDs; line numbers and input ordering are excluded.

### State handling (`REV-017`)

- Side-effect assignment expressions are inspected for mutated targets. Simple
  targets declared as local variables in the same behavior are excluded;
  `this` and other non-local targets are treated as shared state mutations.
- One finding is emitted per peer group when at least one member mutates shared
  state and at least one does not.
- Finding fields follow the same rule/scoping/evidence pattern with rule ID
  `REV-017` and title “Inconsistent state handling”; evidence anchors mutation
  targets at the side-effect line and non-mutating callables at their behavior
  anchor.
- Unknowns state that comparable callables and command/query separation may be
  intentional and that non-local targets may include parameters or module state.
- Identity is `FIND-REV-017-<scope-hash>` from rule, category, scope, and sorted
  affected behavior IDs.

### Type handling (`REV-018`)

- Structurally equivalent production callables in one owner with at least two
  distinct normalized parameter type contracts emit one finding.
- Finding fields use rule ID `REV-018`, title “Inconsistent type handling”,
  shared/global scope, sorted affected behavior IDs, evidence noting each
  parameter contract, confidence `inferred`, and unknowns that structural
  equivalence ignores parameter contracts, differences may be intentional,
  parameter names are normalized by position, and return types are not compared.
- Identity is `FIND-REV-018-<scope-hash>` from rule, category, scope, and sorted
  affected behavior IDs.

### Configuration handling (`REV-019`)

- Environment data-access records with a non-empty target key and a matching
  behavior node expression are classified as direct read or fallback (`??` or
  `||`) with the normalized fallback expression. Expressions with other
  transformations or no traceable occurrence are skipped.
- For each environment key with at least two distinct production behaviors and
  at least two distinct handling signatures, one finding is emitted with rule ID
  `REV-019`, title “Inconsistent configuration handling”, shared/global scope,
  sorted affected behavior IDs, evidence per access line and handling, and
  unknowns that defaults may intentionally differ by caller or environment and
  untraceable accesses were not compared.
- Identity is `FIND-REV-019-<scope-hash>` from rule, category, scope, and sorted
  affected behavior IDs.

### Data handling (`REV-020`)

- Peer callables are profiled by sorted static data-access `kind` and `channel`
  pairs; targets and sources are not compared.
- One finding is emitted per peer group when at least two profiles differ, with
  rule ID `REV-020`, title “Inconsistent data handling”, shared/global scope,
  sorted affected behavior IDs, evidence per behavior noting its access profile,
  and unknowns that different data channels may be intentional and static
  access records do not prove runtime data behavior.
- Identity is `FIND-REV-020-<scope-hash>` from rule, category, scope, and sorted
  affected behavior IDs.

### Evidence and authority

- All five rules use existing behavior contracts, parameter contracts, element
  anchors, static data-access records, configuration expressions, and component
  mappings. They add no runtime execution, configuration keys, generated spec
  schema changes, or authority to approve, reject, or certify code.
- Findings remain deterministic `FIND-` records with enum confidence and explicit
  unknowns, and flow through existing Review, query, packet, plugin, and
  workbench finding surfaces without new UI code.

## Consequences

Positive:

- Reviewers receive deterministic, source-free signals when comparable callables
  diverge in error handling, shared state mutation, parameter typing,
  configuration fallback policy, or data-access channel/kind.
- Identities stay stable across line movement and input ordering, with evidence
  anchors and explicit unknowns attached to every finding.

Negative:

- Peer comparability is inferred from shared owner, identical parameter
  contract, structural equivalence, or shared configuration key; intentional
  variations remain review candidates rather than definitive defects.
- Type comparison covers parameter type contracts only, and data comparison uses
  access kind/channel rather than data shape or target identity.
