# 0047 — Bounded operational completeness

Status: accepted. Amends [0038](0038-behavioral-equivalence.md) and
[0039](0039-source-derived-equivalence.md).

## Context

Static A/B2 equivalence proves that generated output represents source-derived
architecture and behavior. It does not show which behavior actually ran. A
validated static report can still miss every branch and side effect exercised by
the configured test suite.

Absolute runtime completeness is not achievable. The product needs a bounded,
evidence-backed operational claim instead.

## Decision

### Definition

Operational completeness is scoped to declared runtime scenarios:

- every first-party production callable in scope is classified as observed or
  unobserved;
- every production behavior node in scope is classified as observed or
  unobserved;
- unobserved behavior is an explicit unknown, never hidden;
- a report claims operational completeness only for the scenarios it names.

No surface may claim complete runtime behavior outside the declared scenarios.

### Evidence

- Runtime evidence is a separate artifact bound to the analysis snapshot,
  source hash, and callable inventory hash.
- The first evidence source is LCOV line coverage produced by a declared
  scenario.
- A callable or behavior node is `observed` when its source range has at least
  one executed line.
- Unobserved rows are `unknown`, not missing and not wrong.
- Later evidence can add branch outcomes, returns, throws, side effects, and
  traces without changing the bounded-claim rule.

### Equivalence matrix

- Add level C to the equivalence matrix for runtime rows.
- C areas group production callables and behavior nodes by owning component.
- Static A/B2 thresholds remain unchanged.
- When runtime evidence is present, matrix thresholds include runtime
  classification and mismatch counts.
- Without runtime evidence, a report remains valid as static evidence only and
  cannot claim operational completeness.

### Human surfaces

- Reports name the runtime scenario and observed/unobserved totals.
- Workbench and packet surfaces show runtime evidence separately from static
  evidence.
- Unobserved families remain visible.

## Consequences

- Operational claims are bounded, reproducible, and falsifiable.
- Existing static reports stay valid as static evidence.
- Runtime evidence can be absent without inventing behavior.
- Absolute runtime completeness remains a non-goal.
