# 0073 — Source-to-sink policy detector

Status: accepted. Implements configured unexpected source-to-sink lineage paths
(`REV-007`, category `unexpected_lineage`) over lineage paths and directional
boundary endpoints from decisions
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md), and
[0056](0056-review-finding-contract.md). Boundary bypasses beyond explicit
channel policy are implemented by decision
[0083](0083-boundary-violation-detectors.md); unnecessary indirection,
repeated conditions, and redundant branches are implemented by decision
[0084](0084-inefficiency-indirection-detectors.md); consistency drift detectors
are implemented by decision
[0085](0085-consistency-drift-detectors.md); behavior and implementation
ownership detectors are implemented by decision
[0086](0086-ownership-detectors.md); unconfigured unexpected lineage and
remaining inefficient logic remain target direction.

## Context

Lineage paths already record source crossing, sink crossing, branches, state,
status, evidence, confidence, and unknowns. The static model can show every
observed source-to-sink route, but deciding that a route is unexpected requires
explicit review intent. Claiming a route is wrong without a policy would
overreach.

## Decision

### Configuration

- `spec-framework.json` under `diagnostics.REV-007.forbid` declares forbidden
  source-channel/sink-channel pairs. Each entry has `source_channel` and
  `sink_channel`.
- Invalid entries (missing or non-string channels) are ignored; empty or absent
  rules emit no `REV-007` findings.
- Rules are explicit review policy, not derived intent or runtime proof.

### Detection

- Each lineage path with both source and sink crossing IDs resolves its
  crossings and endpoints. A path matches when a configured rule equals both
  endpoint channels.
- Matched paths are grouped by entry point, source channel, and sink channel so
  repeated paths with the same policy violation combine into one finding.
- One `REV-007` finding is emitted with:
  - category `unexpected_lineage`;
  - entry-point scope and sorted affected lineage path IDs;
  - evidence referencing lineage paths with source-crossing owner anchors and
    path status plus channel pair;
  - confidence combined from path enum confidence;
  - path unknowns, endpoint unresolved-target unknowns, and an explicit unknown
    that policy is review intent, not runtime proof.
- Identity is `FIND-REV-007-<scope-hash>` from rule, category, entry-point
  scope, and sorted path IDs; line numbers, timestamps, and rule ordering are
  excluded.
- Paths whose crossings or endpoints cannot be resolved are skipped rather than
  guessed.

## Consequences

Positive:

- Reviewers can prohibit known dangerous or unintended data routes, such as
  environment values reaching filesystem writes, and receive deterministic
  source-free findings with lineage evidence.
- The rule reuses existing boundary and lineage records without new persisted
  schemas.

Negative:

- No path is labeled unexpected without explicit configured policy.
- Channel-level rules cannot distinguish targets within the same channel; target
  identity policy and interface-bypass detection remain later direction.
