# 0066 — Deterministic review signal detectors

Status: accepted. Amended by decision
[0071](0071-scattered-behavior-detector.md), which splits cross-component
behavior matches into `REV-005` scattered behavior, and decision
[0072](0072-boundary-ownership-policy.md), which adds configured boundary
ownership violations as `REV-006`, and decision
[0073](0073-source-to-sink-policy-detector.md), which adds configured
unexpected source-to-sink paths as `REV-007`, and decision
[0078](0078-repeated-boundary-work-detector.md), which adds repeated boundary
work as `REV-008`, and decision
[0081](0081-shared-boundary-ownership-detector.md), which adds shared boundary
ownership as `REV-009`, and decision
[0083](0083-boundary-violation-detectors.md), which adds mixed, bypassed, and
leaked boundary detectors `REV-010`–`REV-012`, and decision
[0084](0084-inefficiency-indirection-detectors.md), which adds unnecessary
indirection, repeated conditions, and redundant branches as `REV-013`–`REV-015`,
and decision
[0085](0085-consistency-drift-detectors.md), which adds error, state, type,
configuration, and data consistency drift detectors as `REV-016`–`REV-020`,
and decision
[0086](0086-ownership-detectors.md), which adds behavior and implementation
ownership detectors as `REV-021`–`REV-022`. Implements the first
deterministic review-oriented rule family over behavior contracts, directional
boundary crossings, and lineage paths from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md), and
[0056](0056-review-finding-contract.md); the first runtime divergence rule is
implemented by decision
[0068](0068-runtime-reconciliation.md). Remaining review categories, runtime
divergence kinds, and comparative/query presentation remain target direction;
decision [0069](0069-runtime-findings-review-query.md) adds Review, query, and
plugin exposure for the runtime divergence rule.

## Context

Generated spec v8 already carried the finding record contract, enum
confidence, stable identities, local annotations, and comparative fields, but
the only deterministic diagnostics were architectural `ARC-*` rules and
unresolved-call findings. Duplicated behavior, unresolved boundary access, and
unresolved lineage were visible as raw records but not emitted as concrete
review findings.

## Decision

### Rule catalog

- `REV-001` (`duplicate_behavior`): production callables with the same
  normalized nontrivial behavior structure are grouped into one finding when
  they do not span multiple derived components; cross-component groups emit
  `REV-005` scattered behavior under decision
  [0071](0071-scattered-behavior-detector.md).
  - Excludes test/fixture contracts (`tests` non-empty) and trivial contracts
    with no call, branch, throw, data access, or external call.
  - Normalized structure covers parameter types/optional/rest/defaults, node
    kinds, parameter-normalized expressions, resolved callee identities, edge
    topology/labels, returns/throws/side effects, data-access channel/target,
    and external calls; anchors, symbol names, and IDs are excluded.
  - Scope is the shared component when all affected symbols map to one
    component, otherwise global. Affected IDs are sorted symbol IDs; evidence
    references behavior contracts with source anchors.
  - Confidence is `inferred`; unknowns state that structural similarity does
    not prove identical intent.
- `REV-002` (`unknown_boundary`): unresolved or ambiguous boundary crossings
  are grouped by owner component (or owner implementation when unmapped),
  channel, and role.
  - Crossings whose endpoint target is unresolved or ambiguous are included.
  - Affected IDs are crossing IDs; evidence references crossings with owner
    file/line anchors; crossing and endpoint unknowns remain explicit.
  - Confidence combines crossing enum confidence (highest severity: unknown,
    ambiguous, inferred, observed).
- `REV-003` (`unknown_boundary`): lineage paths that are not complete or carry
  unresolved-call/target/branch unknowns are grouped per entry point.
  - Scope is the entry-point ID; affected IDs are path IDs; evidence references
    lineage path IDs; unknown details are prefixed by kind and deduplicated.
  - Confidence combines path confidence; explicit cutoff limits remain
    visible unknowns.

### Engine and evidence

- `ReviewSignalEngine` runs inside `DiagnosticsEngine` when behavior,
  boundary, or lineage inputs are available; the analysis job runner passes
  those analysis results into diagnostics.
- Findings are deterministic, use `FIND-<rule-id>-<scope-hash>` identities
  through existing identity builders, preserve enum confidence, and never emit
  AI hypothesis metadata.
- Findings flow through existing generated spec, workbench Review queue, CLI,
  query, and plugin finding surfaces without new UI code.

## Consequences

Positive:

- Reviewers see concrete, reproducible findings for behavior duplication and
  hidden dynamic boundary/lineage gaps with evidence and explicit unknowns.
- Rule identity remains stable across source line movement and input ordering.

Negative:

- Normalization is conservative: duplicates with different local variable
  names or refactored calls may not match yet.
- Unconfigured unexpected lineage, remaining logic inefficiency, runtime
  divergence kinds, and comparative views remain target direction; scattered
  behavior, boundary, consistency drift, ownership, and indirection detectors
  are implemented by the later decisions cited above.
