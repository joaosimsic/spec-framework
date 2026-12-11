# 0042 — Interview packet completeness counts

Status: accepted. Amends [0037](0037-interview-pipeline-hardening.md) and
[0038](0038-behavioral-equivalence.md). Amended by
[0043](0043-interview-consistency-evidence.md) and
[0046](0046-behavior-summary-global-totals.md).

## Context

A validated interview report graded the boundary-inventory question partial
because flow summaries printed distinct read/write channels without per-channel
counts, and the behavior-contract-depth question partial because behavior
sections had no contract total or largest-contract ranking. Both facts exist in
the frozen packet data but were not presented.

## Decision

### Boundary and channel counts

- The interview flow summary keeps the distinct channel lists and appends the
  number of flows that use each channel.
- A channel counts a flow once even when that flow has several accesses on the
  channel.
- The boundaries section starts with the total boundary element count and the
  data-store/external-system split.

### Behavior totals and ranking

- The interview behavior presentation starts with a required
  `behavior-summary` section.
- The summary reports the total behavior-contract count and the ten largest
  contracts by node count, with owner, symbol, node count, edge count, and
  contract id.
- Ties rank by symbol id, then contract id, so the order is deterministic.
- Each behavior contract reports its node and edge totals before the node and
  edge lists.

## Consequences

- The boundary-inventory and behavior-contract-depth questions are answerable
  from the frozen packet without sampling.
- The packet view hash changes; frozen reports from the previous packet become
  stale and must be rerun.
- Callable-family totals were absent in this change. [0044](0044-paged-complete-packets.md)
  adds the required compact behavior census.
