# 0084 — Inefficiency and indirection detectors

Status: accepted. Implements deterministic `logic_inefficiency` review signals
`REV-013` (title “Unnecessary indirection”), `REV-014` (title “Repeated
condition”), and `REV-015` (title “Redundant branch”) over behavior contracts
from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0056](0056-review-finding-contract.md), and
[0066](0066-review-signal-detectors.md). Consistency drift detectors are
implemented by decision
[0085](0085-consistency-drift-detectors.md); behavior and implementation
ownership detectors are implemented by decision
[0086](0086-ownership-detectors.md); cross-callable repeated work, complex
control flow, and unconfigured unexpected lineage findings remain target
direction.

## Context

`REV-008` detects repeated boundary data access inside one callable from
static data-access records. Broader inefficient or accidental logic and
unnecessary indirection are visible in behavior contracts, normalized behavior
nodes, graph edges, and resolved element calls, but they are not surfaced as
deterministic review findings. Reviewers need concise evidence-bound signals
without runtime execution or AI verdict authority.

## Decision

### Unnecessary indirection (`REV-013`)

- Inspect production behavior contracts (test/fixture contracts excluded) with
  no static data access, external calls, throws, side effects, or unknown
  behavior nodes.
- A callable is a direct pass-through wrapper when its entire body is one of:
  - a single call or return node whose normalized expression is exactly
    `callee(parameters)` with every parameter forwarded unchanged in order,
    including rest-parameter spread; or
  - a declaration assigning exactly `callee(parameters)` to a local variable
    followed by an edge to a return node returning that same variable.
- The call must resolve through the element's call records to a distinct
  existing element. Transformed arguments, nested argument expressions,
  unresolved or external calls, additional statements, branches, loops, and
  recursion do not match.
- One `REV-013` finding is emitted per matching callable with:
  - category `logic_inefficiency`, family `deterministic`, severity `warning`;
  - symbol scope and affected behavior contract ID;
  - evidence citing the behavior contract with the forwarding call line anchor
    and a note naming the resolved target;
  - explanation naming the callable and target and stating that parameters are
    forwarded with no additional processing;
  - confidence `inferred`;
  - unknown stating that static pass-through structure does not prove the
    wrapper is unnecessary because interface conformance, dependency inversion,
    framework hooks, or instrumentation may require it.
- Identity is `FIND-REV-013-<scope-hash>` from rule, category, symbol scope,
  and behavior contract ID; line movement and input ordering do not change it.

### Repeated condition (`REV-014`)

- For each production behavior contract, group `if`, `loop`, and `switch`
  nodes by node kind and normalized expression text.
- A group with at least two nodes emits one `REV-014` finding per behavior
  aggregating all repeated groups with:
  - category `logic_inefficiency`, family `deterministic`, severity `warning`;
  - symbol scope and affected behavior contract ID;
  - evidence citing the behavior contract with one anchor per repeated node
    line and a note naming node kind and repeated expression;
  - explanation naming the callable, repeated condition pattern count, static
    control node count, and repeated conditions;
  - confidence `inferred`;
  - unknown stating that repeated static conditions do not prove redundant
    runtime evaluation because state mutation, retries, or separate branches
    may justify rechecking.
- Identity is `FIND-REV-014-<scope-hash>` from rule, category, symbol scope,
  and behavior contract ID.

### Redundant branch (`REV-015`)

- For each production behavior contract without unknown behavior nodes, inspect
  each `if` node with at least two outgoing graph edges.
- A conditional is redundant when every immediate edge target is a `return` or
  `throw` node with the same non-empty normalized outcome kind and expression.
- One `REV-015` finding is emitted per behavior aggregating all matching
  conditionals with:
  - category `logic_inefficiency`, family `deterministic`, severity `warning`;
  - symbol scope and affected behavior contract ID;
  - evidence citing the behavior contract with the condition line anchor and
    one anchor per immediate terminal branch outcome line;
  - explanation naming the callable, matched conditional count, outcome kind,
    and identical outcome expressions;
  - confidence `inferred`;
  - unknown stating that static equality of immediate branch outcomes does not
    prove the condition or outcome expressions are free of side effects.
- Differing outcomes, non-terminal branch targets, single-edge conditionals,
  and missing nodes do not match.
- Identity is `FIND-REV-015-<scope-hash>` from rule, category, symbol scope,
  and behavior contract ID.

### Evidence and authority

- All three rules use existing behavior contracts, element anchors, graph
  edges, and resolved element call records. They add no runtime execution,
  configuration keys, generated spec schema changes, or authority to approve or
  reject code.
- Findings remain deterministic `FIND-` records with enum confidence and
  explicit unknowns, and flow through existing Review, query, packet, plugin,
  and workbench finding surfaces without new UI code.

## Consequences

Positive:

- Reviewers receive deterministic, source-free signals for pass-through
  wrappers, repeated control conditions, and conditionals with identical
  branch outcomes, each anchored to behavior evidence.
- Conservative matching skips transformed arguments, unresolved targets,
  non-terminal branches, and test/fixture contracts, keeping false positives
  bounded.

Negative:

- Pass-through detection does not cover aliases with type conversions,
  statement wrappers with additional logging, or cross-callable wrapper chains.
- Repeated-condition and redundant-branch findings remain review candidates;
  static structure cannot prove purity or intent, so the findings keep that
  uncertainty explicit.
