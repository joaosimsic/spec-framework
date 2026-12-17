# 0078 — Repeated boundary work detector

Status: accepted. Implements `REV-008` (`logic_inefficiency`, title “Repeated
boundary work”) over behavior contracts from decisions
[0051](0051-ai-generated-code-review-and-lineage.md) and
[0066](0066-review-signal-detectors.md). Unnecessary indirection, repeated
conditions, and redundant branches are implemented by decision
[0084](0084-inefficiency-indirection-detectors.md); cross-callable repeated
work and complex control flow remain target direction; consistency drift
detectors are implemented by decision
[0085](0085-consistency-drift-detectors.md), and behavior and implementation
ownership detectors by decision
[0086](0086-ownership-detectors.md).

## Context

Behavior contracts already carry static data-access records with kind,
channel, source, target, and line, plus normalized behavior node expressions.
Repeated identical boundary work inside one callable is visible in those
records but not surfaced as a review finding.

## Decision

- For each production behavior contract (test/fixture contracts excluded), group
  its static data accesses by kind, channel, source, target, and normalized
  enclosing expression.
  - Enclosing expressions come from behavior nodes on the access line; a
    declaration assignment prefix (`name = `) is removed, whitespace and
    parameter names are normalized, and line numbers are excluded from the key.
  - A group with two or more accesses emits one `REV-008` finding per behavior.
- Finding fields:
  - category `logic_inefficiency`, family `deterministic`, severity `warning`;
  - symbol scope and affected behavior contract ID;
  - evidence references the behavior contract with one anchor per access line
    and a note naming kind, channel, source, and target;
  - explanation names the callable, repeated pattern count, static access count,
    and channels;
  - confidence `inferred`;
  - unknown states that repeated static access does not prove redundant runtime
    work because branches, retries, or intentional freshness may justify it.
- Identity is `FIND-REV-008-<scope-hash>` from rule, category, symbol scope, and
  behavior contract ID; line movement and access ordering do not change it.
- Recommendation suggests reusing the earlier result or extracting one helper
  unless retries, freshness, or distinct branches require the repeated access.

## Consequences

Positive:

- Reviewers see repeated reads/writes/calls inside a callable with exact source
  anchors and explicit uncertainty about runtime redundancy.
- The rule is deterministic, source-free, and uses existing behavior records.

Negative:

- Different local variable names in otherwise identical declarations can
  prevent matches.
- Repeated work across multiple callables or components remains later
  direction; broader indirection and accidental-logic rules are implemented by
  decision [0084](0084-inefficiency-indirection-detectors.md).
