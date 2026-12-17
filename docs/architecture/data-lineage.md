# Source-system-sink data lineage

Status: directional boundary endpoints and crossings from decision
[0054](../design-decisions/0054-directional-boundary-model.md) and
branch-aware lineage nodes and paths from decision
[0055](../design-decisions/0055-lineage-path-contract.md) are implemented in
generated spec v7+ and analysis IR v7+. Snapshot comparison covers lineage
endpoint, crossing, and path changes from decision
[0056](../design-decisions/0056-review-finding-contract.md). Review queries and
workbench lineage presentation (Pipeline panel and Map node dossiers) are
implemented from decisions
[0076](../design-decisions/0076-boundary-lineage-read-surfaces.md)–
[0080](../design-decisions/0080-map-boundary-lineage-evidence.md), and the
entry-surface runtime overlay from decision
[0070](../design-decisions/0070-capture-trace-overlay.md); Map-wide geometry,
comparative runtime-capture views, and deeper internal overlays remain target
direction. Captured inputs link to matched static entry-point symbols and lineage path IDs
from decision
[0067](../design-decisions/0067-capture-static-linkage.md); current v8 output
also exposes data access and entry-point source/sink reachability through
[functional flows](functional-flows.md).

## Purpose

Data lineage answers where information enters the system, how the owned system
processes it, and where it leaves. It makes review questions concrete without
requiring the reviewer to read source:

- where does an input come from?
- which behaviors and components touch or transform it?
- which conditions, branches, calls, and state changes affect it?
- which boundary crossings occur on the way?
- where does it leave the system?
- does any unexpected component access a source or sink directly?
- which path or crossing is unresolved?

## Boundary roles

| Role            | Meaning                                                          | Examples                                                                                                                           |
| --------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Source boundary | An external input or origin crossing into the system             | environment/configuration, file read, network/API input, database read, queue message, standard input, CLI argument, library input |
| System interior | Owned components, interfaces, callables, state, and control flow | capability processing, validation, transformation, branching, persistence logic, routing                                           |
| Sink boundary   | An external output or effect crossing out of the system          | file write, network call or response, database write, queue publish, standard output, external process, exported result            |

Source and sink are roles, never internal architecture nodes. A store or
channel can be a source role for reads and a sink role for writes. Source and
sink endpoints live outside the internal region in the boundary map; crossing
edges are directed and carry evidence.

## Lineage model

A lineage path is a deterministic, branch-aware path through one entry point:

```text
Source boundary endpoint
  -> source crossing (read / input)
  -> processing steps: callables, calls, declarations, conditions, mutations
  -> optional state or persistence reads/writes
  -> sink crossing (write / output / external call)
  -> Sink boundary endpoint
```

A record carries:

- stable path and endpoint identities;
- channel and resolved target, or an explicit unresolved marker;
- processing steps linked to behavior nodes and callee contracts;
- branch conditions, case values, and loop context where statically visible;
- state reads, writes, declarations, and mutations on the path;
- evidence anchors, confidence, and unknowns;
- explicit unresolved call, branch, and target markers.

Traversal is bounded by configurable expansion, step, per-entry path, and total
path limits under `analysis.lineage` from decision
[0089](../design-decisions/0089-lineage-scale-limits-and-process-guard.md).
Traversal terminates deterministically through cycle detection,
repeated-state deduplication, and those explicit cutoffs. Every cutoff emits a
truncated path carrying a `cutoff-limit` unknown; a silent cap is never
allowed. Branching itself is not a traversal limit. Exact record shapes live in
[0055](../design-decisions/0055-lineage-path-contract.md).

## Trace directions

- **Source to sink**: start from a source boundary crossing and follow
  processing and state to sinks.
- **Sink to source**: start from a sink boundary crossing and walk backward to
  origins and transforms.

Both directions read the same generated lineage graph and preserve evidence,
confidence, and unknowns.

## Review use

The model supports deterministic review signals for:

- duplicated behavior and unresolved/ambiguous boundary crossings
  (`REV-001`, `REV-002`);
- unresolved or truncated lineage paths (`REV-003`);
- scattered behavior repeated across derived components (`REV-005`);
- configured boundary ownership violations (`REV-006`), configured unexpected
  source-to-sink paths (`REV-007`), repeated boundary work (`REV-008`), shared
  boundary ownership (`REV-009`), mixed boundary responsibility (`REV-010`),
  single-owner boundary bypasses (`REV-011`), and direct cross-component
  boundary leaks (`REV-012`);
- logic inefficiency patterns inside callables: unnecessary indirection
  (`REV-013`), repeated conditions (`REV-014`), and redundant branches
  (`REV-015`);
- consistency drift across comparable callables: error handling (`REV-016`),
  state mutation (`REV-017`), parameter types (`REV-018`), configuration
  handling (`REV-019`), and data access handling (`REV-020`);
- unclear behavior and implementation ownership: missing or conflicting
  component owners (`REV-021`) and unassigned, ambiguous, or unowned coverage
  entries (`REV-022`);
- target direction: unconfigured unexpected source-to-sink reachability and
  long or cross-callable processing paths.

AI-assisted hypotheses may suggest interpretation or missing findings, but never
become boundary facts or verdicts.

## Invariants

- Source and sink boundary roles are separate from internal components.
- Every crossing has a direction, evidence, and confidence.
- Unresolved crossings and any future limit cutoffs stay visible as unknowns.
- Channel names are never substituted for resolved targets.
- Secrets are redacted before persistence or delivery; raw source bodies are
  never emitted.
- Static analysis never executes repository code and never claims complete
  runtime behavior.
- Runtime capture from decisions
  [0052](../design-decisions/0052-interactive-runtime-capture.md) and
  [0057](../design-decisions/0057-runtime-capture-contracts.md) adds
  scenario-scoped observed evidence to lineage paths at entry-surface scope
  from decision
  [0067](../design-decisions/0067-capture-static-linkage.md); internal callable
  observation and deeper overlays remain target direction. Unresolved and
  unobserved steps stay explicit unknowns, never completeness.
