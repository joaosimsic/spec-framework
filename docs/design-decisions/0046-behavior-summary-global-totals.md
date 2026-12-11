# 0046 — Global behavior totals in the interview summary

Status: accepted. Amends
[0042](0042-interview-packet-counts.md) and
[0044](0044-paged-complete-packets.md).

## Context

A validated interview graded a behavior-census question partial. The frozen
packet printed the behavior-contract total, the largest contracts by node count,
and per-family counts, but the required `behavior-summary` section had no global
totals for the census fields. A reader had to sum every family across the paged
census to answer a totals question.

## Decision

- The required `behavior-summary` section starts with the global behavior
  census totals, not only the contract count and largest-contract ranking.
- The summary reports:
  - contracts and families;
  - branches and loops;
  - parameters, returns, and throws;
  - side effects;
  - data accesses and external boundaries.
- The totals are the exact aggregate of the per-family fields already printed by
  the behavior census.
- Family and global totals share one counting implementation so they cannot
  drift.
- Zero values remain explicit.
- The largest-contract ranking is unchanged: ten contracts by node count, with
  symbol-id and contract-id tie-breaks.

## Consequences

- Behavior totals are answerable from the summary without paging the census.
- The packet view hash changes; frozen interviews from the previous packet
  become stale and must be rerun.
- The summary stays presentation-only and deterministic.
