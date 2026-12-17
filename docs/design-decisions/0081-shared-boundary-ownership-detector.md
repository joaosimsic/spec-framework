# 0081 — Shared boundary ownership detector

Status: accepted. Implements `REV-009` (`boundary_violation`, title “Shared
boundary ownership”) over directional boundary crossings and derived component
ownership from decisions
[0051](0051-ai-generated-code-review-and-lineage.md),
[0054](0054-directional-boundary-model.md), and
[0072](0072-boundary-ownership-policy.md). Unconfigured unexpected lineage
remains target direction; policy-free mixed, bypassed, and leaked boundary
detectors are implemented by decision
[0083](0083-boundary-violation-detectors.md), consistency drift detectors by
decision [0085](0085-consistency-drift-detectors.md), and behavior and
implementation ownership detectors by decision
[0086](0086-ownership-detectors.md).

## Context

Component mappings show which derived component owns each directional boundary
crossing. When several distinct components own crossings to the same boundary
endpoint, reviewers need a deterministic signal of shared boundary ownership
without requiring an explicit ownership policy.

## Decision

- Group boundary crossings by endpoint ID after resolving each crossing owner's
  symbol or implementation ID through component-only mappings.
- Groups with at least two distinct derived components emit one `REV-009`
  finding per shared endpoint.
- Finding fields:
  - category `boundary_violation`, family `deterministic`, severity `warning`,
    global scope;
  - affected IDs = sorted crossing IDs;
  - evidence references each crossing with owner file/line anchor and a note
    naming channel, role, and owning component label;
  - explanation lists component labels alphabetically and names the shared
    endpoint channel and label;
  - confidence combines crossing enum confidence;
  - unknowns preserve crossing and endpoint unknowns plus explicit note that
    shared access is derived from component mappings and may be intentional
    through a shared interface or capability.
- Identity is `FIND-REV-009-<scope-hash>` from rule, category, global scope, and
  sorted crossing IDs; line numbers and ordering are excluded.
- Crossings with missing endpoints or unmapped owners are skipped; groups with
  one component or only unmapped owners emit nothing.

## Consequences

Positive:

- Reviewers see where multiple components independently cross the same
  directional boundary without configuring policy.
- Findings remain evidence-bound and explicitly uncertain rather than declaring
  intentional shared infrastructure wrong.

Negative:

- Sharing a database, environment key, or external service is sometimes
  intentional; the finding remains a review candidate.
- It does not yet detect ownership sprawl inside one component or policy-free
  wrong-owner access beyond shared endpoints.
