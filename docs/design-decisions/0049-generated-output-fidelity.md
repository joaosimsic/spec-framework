# 0049 — Generated output fidelity

Status: accepted. Refines [0016](0016-generated-spec-product.md),
[0017](0017-behavior-derived-architecture.md), and
[0029](0029-comprehensible-capability-graph.md). Amended by
[0050](0050-source-free-comprehension.md) and
[0051](0051-ai-generated-code-review-and-lineage.md).

## Context

Generated output was dominated by analyzer noise:

- Type-only package exports became library API entry points and produced
  single-step flows with no behavior.
- Branching was recorded as a reached limit even though reachability explored
  every branch.
- Capability summaries listed exported symbols instead of describing purpose.
- Architecture findings operated on files and merged every match of a rule into
  one finding with hundreds of affected files.
- Traversal limits and unresolved data accesses were missing from unknowns, and
  unresolved boundaries appeared as generic channel names.

## Decision

- Library API entry points are behavior-bearing exports only. Interfaces,
  type aliases, and other type-only declarations stay in interface public
  surfaces and contracts, never in flows.
- One flow stays per entry point. The ordered chain follows the deepest
  deterministic call path; branching is not a limit. `limitsReached` contains
  only budget or depth cutoffs, and each cutoff is also recorded as an unknown.
- Unresolved targeted data access is recorded as an unknown. Untargeted channel
  boundaries remain channel-level stores, not unknowns.
- Capability summaries describe purpose from entry surfaces, internal calls,
  data access, and tests. Exported names stay in `public_surface`; summaries
  count runtime symbols and type declarations separately.
- Architecture diagnostics run on the conceptual component graph. Rules emit
  component-scoped or cycle-scoped findings with source evidence, never one
  merged file list per rule. Implementation boundaries remain file-scoped.
- Data-store labels name resolved targets. Unresolved stores are explicit
  unresolved boundaries with unknown markers and never expose raw SQL text as a
  target.
- Component relationships deduplicate by source, type, and target while
  retaining every evidence reference.

## Consequences

Positive:

- Flows represent runnable surfaces and real call depth.
- Unknown counts reflect truncation and unresolved access instead of hiding it.
- Component summaries and findings answer architecture questions in human
  terms.
- Findings and relationships are individually actionable and evidence-complete.

Negative:

- Existing generated specs and interviews are stale until re-analyzed.
- Component grouping still follows behavior anchors and can change as entry
  surfaces change.

## Rules

- Never treat branching as a traversal limit.
- Never emit a type-only export as a flow entry point.
- Never hide a cutoff or unresolved access from the unknown inventory.
- Never merge unrelated components into one architecture finding.
- Never expose raw SQL statements as data-store targets.
