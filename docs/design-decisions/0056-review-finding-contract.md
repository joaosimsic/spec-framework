# 0056 — Review finding contract

Status: accepted contract. Review finding records, identities, enum
confidence, deterministic/AI hypothesis separation, local annotation
separation, and comparative snapshot fields are implemented in analysis IR v8
and generated spec v8; the first deterministic review detectors are implemented
by decision
[0066](0066-review-signal-detectors.md) with scattered-behavior `REV-005`
added by decision
[0071](0071-scattered-behavior-detector.md) and configured boundary ownership
violations `REV-006` by decision
[0072](0072-boundary-ownership-policy.md) and configured unexpected
source-to-sink paths `REV-007` by decision
[0073](0073-source-to-sink-policy-detector.md) and repeated boundary work
`REV-008` by decision
[0078](0078-repeated-boundary-work-detector.md) and shared boundary ownership
`REV-009` by decision
[0081](0081-shared-boundary-ownership-detector.md), mixed, bypassed, and
leaked boundary detectors `REV-010`–`REV-012` by decision
[0083](0083-boundary-violation-detectors.md), inefficiency and indirection
detectors `REV-013`–`REV-015` by decision
[0084](0084-inefficiency-indirection-detectors.md), consistency drift
detectors `REV-016`–`REV-020` by decision
[0085](0085-consistency-drift-detectors.md), and ownership detectors
`REV-021`–`REV-022` with the additive `unclear_ownership` category by decision
[0086](0086-ownership-detectors.md), and the first runtime divergence
rule is implemented by decision
[0068](0068-runtime-reconciliation.md), with local annotations for
recomputed runtime findings added by decision
[0069](0069-runtime-findings-review-query.md), snapshot comparison API and
Review presentation added by decisions
[0074](0074-workbench-snapshot-comparison-api.md) and
[0075](0075-review-snapshot-comparison-view.md), while remaining review
categories and runtime divergence kinds remain target direction. Defines the review finding model required by
[0051](0051-ai-generated-code-review-and-lineage.md) and builds on
[0054](0054-directional-boundary-model.md) and
[0055](0055-lineage-path-contract.md).

## Context

The current generated spec v5 finding record carries `rule_id`, family,
severity, affected elements, evidence, explanation, recommendation, and a
numeric confidence. Decision [0051](0051-ai-generated-code-review-and-lineage.md)
adds review-oriented findings over behavior, boundaries, lineage, and runtime
observation, and comparative snapshot views. The finding contract must make
categories, identities, evidence references, confidence, deterministic versus
AI hypothesis separation, and comparative diff explicit before implementation.

## Decision

### Review finding record

```json
{
  "id": "FIND-REV-001-<scope-hash>",
  "rule_id": "REV-001",
  "category": "duplicate_behavior",
  "family": "deterministic",
  "title": "Duplicated validation behavior",
  "severity": "warning",
  "scope": {
    "entry_point_id": null,
    "component_id": "CMP-...",
    "symbol_id": null,
    "lineage_path_id": null,
    "scenario_id": null,
    "session_id": null
  },
  "affected_ids": ["BEH-...", "BEH-..."],
  "evidence": [
    {
      "ref": "BEH-...",
      "anchor": null,
      "note": "normalized contracts match"
    }
  ],
  "explanation": "Two callables implement the same validation.",
  "recommendation": "Keep one validation behavior and route both callers to it.",
  "confidence": "inferred",
  "unknowns": [],
  "comparative": {
    "base_snapshot_id": "SNAP-...",
    "base_finding_id": "FIND-REV-001-<scope-hash>",
    "change": "new|persisted|changed|resolved",
    "evidence_delta": []
  }
}
```

### Categories

Deterministic review categories:

- `duplicate_behavior`
- `scattered_behavior`
- `boundary_violation`
- `boundary_bypass`
- `unexpected_lineage`
- `logic_inefficiency`
- `consistency_drift`
- `unclear_ownership`
- `unknown_boundary`
- `runtime_dead_behavior`
- `runtime_unexpected_path`
- `runtime_resolved_unknown`

Each deterministic rule owns a stable `rule_id` in the review rule catalog.
AI hypotheses use the same categories as candidates but never emit
deterministic findings.

### Families and identities

- `family` is `deterministic` or `ai_hypothesis`.
- Deterministic findings use `FIND-<rule-id>-<scope-hash>`. Identity hashes
  rule, category, scope identities, and affected identities; it never includes
  snapshot IDs, line numbers, or timestamps.
- AI review hypotheses use `HYP-` identities and carry provider, model, prompt
  version, and input hashes. They never share the deterministic `FIND-` space.
- AI hypotheses cite generated evidence references and may point at an existing
  deterministic finding or candidate rule. They never modify deterministic
  findings and never provide an approval, rejection, or verdict.
- Human confirm, reject, dismiss, and needs-investigation annotations live in
  local review metadata and are never erased by re-analysis.

### Evidence and confidence

- Every finding cites generated IDs or stable source anchors. References must
  exist in the snapshot.
- Confidence uses the generated spec enum:
  `observed | inferred | ambiguous | unknown`. There are no numeric confidence
  scores.
- Scope identifies the affected entry point, component, symbol, lineage path,
  scenario, or session. Runtime findings must identify their scenario and
  session; they remain scenario-scoped evidence and never claim complete
  runtime behavior.
- Unknowns stay explicit. A finding with insufficient evidence uses
  `confidence: unknown` rather than an unsupported claim.

### Comparative snapshot view

- Snapshot comparison matches findings by stable identity, not line numbers.
- `change` records `new`, `persisted`, `changed`, or `resolved`.
- New, persisted, and changed findings appear in the current snapshot findings.
  Resolved entries appear only in the comparative view and retain the base
  finding identity and evidence delta.
- Comparative views cover lineage endpoint and crossing changes, path changes,
  and review finding changes.

## Consequences

Positive:

- Review findings have stable identities and categories for workbench, query,
  packets, bundles, and comparative views.
- Deterministic findings and AI hypotheses remain visibly separate and
  calibrated.
- Enum confidence removes arbitrary numeric scores.

Negative:

- Existing v5 numeric finding confidence and `ai_assisted` naming require a
  versioned migration when implemented.
- Comparative views need stable identity across snapshots and careful handling
  of resolved findings.

## Rules

- Never mix deterministic findings and AI hypotheses in the same evidence
  class or identity space.
- Never emit numeric confidence scores for review findings.
- Never let AI approve, reject, or certify a finding or codebase.
- Never erase human annotations during re-analysis.
- Never emit a runtime finding without scenario and observation scope.
- Never cite evidence that does not exist in the snapshot.
