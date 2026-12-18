# 0093 — Cooperative trace emission and scenario-complete reconciliation

Status: accepted. Amends decisions
[0052](0052-interactive-runtime-capture.md),
[0057](0057-runtime-capture-contracts.md),
[0068](0068-runtime-reconciliation.md), and
[0070](0070-capture-trace-overlay.md) for the internal-observation and
reconciliation direction of checklist items 4.6, 4.15, and 11.2.

## Context

The schema for captured observation steps already defines calls, branches,
state changes, data access, sink crossings, results, errors, timings, and
unknowns, but HTTP, CLI, and queue adapters only emit entry delivery and
result/error/output steps. Decisions 0052, 0057, 0067, 0068, and 0070 defer how
internal execution is observed. A heavy runtime-specific preload tracer was
rejected as an unacceptable complexity and coupling risk.

Separately, the first reconciliation slice emits only entry-surface
unexpected-path findings. Deeper dead-behavior, resolved-unknown, and
contradicted-edge findings need explicit completeness semantics rather than
assuming that absence of an event proves absence of behavior.

## Decision

### Cooperative trace emission

- Internal runtime observation uses **explicit, cooperative trace emission**:
  a target application or its declared harness emits a bounded, runtime-neutral
  JSONL trace inside the sandbox. The capture system does not install preload
  hooks, rewrite target code, or add a Bun/Node-specific tracer.
- Trace records map into the existing observation schema and preserve step
  kind, timing, redacted summary or hash, and explicit unknowns. Raw bodies,
  headers, environment values, and sink payloads are never persisted.
- Per-input attribution is deterministic. Async or unattributed events,
  overflow or truncation, unsupported event kinds, and scenarios that do not
  emit traces become explicit unknowns or truncated steps rather than dropped
  or inferred as observed.
- Trace input and artifacts stay scenario-scoped, hash-bound, and integrity
  checked like other capture artifacts. A scenario without cooperative trace
  output continues to state that internal execution was not observed.
- Internal steps are linked to static symbols, components, flows, and boundary
  crossings only when uniquely attributable against the session's bound
  snapshot. Ambiguous or unmatched steps carry `linked: false` and a concrete
  `unknown_reason` and appear in observation unknowns. The internal-execution
  linkage-scope unknown is removed only for observations that actually contain
  internal steps; it remains where tracing was absent or incomplete.
- Workbench entry-surface and deeper path overlays may show observed trace
  steps only with their declared coverage, explicit unknowns, and never as
  complete behavior or approval.

### Scenario-complete reconciliation

- Dead behavior, resolved static unknowns, and contradicted static edges are
  reported only relative to a **human-declared complete scenario set**. The
  declaration identifies which scenarios and trace coverage claim to exercise
  the reviewed scope; outside a declared complete set, absence remains an
  explicit unknown.
- Within a declared complete set, reconciliation emits deterministic findings
  with documented rule identities, evidence references, and confidence. Dead
  behavior is never claimed from a single session, an unlabeled collection, or
  LCOV line coverage unless the declaration explicitly defines that bounded
  completeness scope.
- Contradicted-edge and resolved-unknown predicates must be stated and tested
  against fixture evidence. Missing, stale, tampered, or truncated trace
  artifacts invalidate the completeness claim and surface explicit unknowns
  instead of findings.
- If a scenario set is declared complete for only part of the reviewed scope,
  findings are limited to that scope and the remaining scope stays explicitly
  unknown.

## Consequences

Positive:

- Internal capture is runtime-neutral, opt-in, and avoids executing a heavy
  instrumentation layer inside the sandbox.
- Absence of trace events is never silently converted into dead behavior or
  contradicted static edges.
- The existing capture schema, redaction, hashing, and linkage contracts are
  reused rather than replaced.

Negative:

- Applications or harnesses must emit trace events; scenarios without
  cooperative emission remain limited to entry-surface observations.
- Completeness claims require a human-declared scenario set and coverage
  declaration, so reconciliation is intentionally scoped rather than automatic
  for arbitrary repositories.
