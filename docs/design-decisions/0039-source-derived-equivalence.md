# 0039 — Source-derived equivalence evidence

Status: accepted. Amends [0032](0032-interview-validation-pipeline.md),
[0037](0037-interview-pipeline-hardening.md), and
[0038](0038-behavioral-equivalence.md). Amended by
[0047](0047-bounded-operational-completeness.md) and
[0053](0053-output-quality-tests.md): source-derived matrix pipeline pending
output-quality test refactor.

## Context

Decision 0038 defined A/B2 equivalence, but the first implementation had three
gaps:

- the matrix compared generated records with themselves;
- source-only review was prompt guidance without a persisted artifact;
- validation trusted report-supplied coverage and threshold summaries.

The result proved output inventory and interview mechanics, not equivalence
between generated output and source.

## Decision

### Deterministic source reference

The source side of the matrix is the raw analysis export at
`spec/generated/analysis.gen.json`:

- raw IR elements, relationships, flows, callables, and behavior contracts;
- exact source anchors;
- callable scope (`production`, `test`, `fixture`);
- a hash of the export and a separate hash of the callable inventory.

Expected B2 behavior comes from the source reference. Actual behavior comes from
the generated spec. A missing expected record is `missing`; a differing record
is `wrong`; unresolved source extraction is `unknown`.

A element, relationship, and flow rows are traceability rows over the generated
conceptual architecture. Their source anchors point at the raw evidence that
supports each generated item; they are not a claim that the conceptual label is
the only possible source interpretation. Flows are compared by entry point and
step count.

### Complete callable census

A TypeScript AST census enumerates every callable independently of IR element
coverage:

- declarations, methods, constructors, accessors, function expressions, arrows,
  object methods, and nested callbacks;
- anonymous callables receive stable positional identities and synthetic
  implementation symbols;
- test and fixture callables are labeled and excluded from product thresholds;
- inventory misses appear as `missing` callable rows.

### Matrix v3

`EquivalenceReport` v3 records `source_hash`, `inventory_hash`, required and
optional areas, row scope, and anchor precision.

Areas cover:

- architecture elements, relationships, flows, and entry-point groups;
- public contracts;
- callable families;
- branches, returns, errors, side effects, unknowns, and control-flow edges;
- data channels and external boundaries.

Rows use stable ids with category keys and ordinals/fingerprints, so duplicate
expressions or edges cannot collide.

### Source-only review

The interview freezes a deterministic review sample:

- every `missing`, `wrong`, `unknown`, and redacted row;
- one represented row per required area.

A source-only subagent reads the source anchors and records verdicts. It never
sees generated actual values or the packet. The review is persisted as
`source-review.json` and bound to the matrix hash.

The deterministic source projection covers every row. The LLM source-only
review audits discrepancies and area representatives; it is not the primary
truth source.

### Validation integrity

The validator recomputes:

- coverage from frozen matrix areas and report question `matrix_row_ids`;
- matrix metrics and thresholds from the frozen matrix;
- source-output agreement from the frozen source review.

Report summaries are compared with the recomputed values. A validated verdict
requires:

- every required area covered;
- callable, deterministic, and inventory thresholds passed;
- source agreement at least 95 percent;
- all 13 gate criteria at or above the pass score.

A report without a frozen source review cannot validate.

### Thresholds and stability

Production callables and deterministic behavior rows are threshold-bearing.
Test and fixture callables remain visible but do not fail product thresholds.
Repeated matrix builds from the same analysis export must produce the same
matrix fingerprint. Runtime evidence remains optional follow-up work.

## Implementation order

1. Add callable census and anonymous/test-scope extraction. Done.
2. Add source projection, anchors, matrix v3, and stable row ids. Done.
3. Add frozen source review, tools, subagent, and report artifact. Done.
4. Recompute coverage, thresholds, and agreement in validation. Done.
5. Add category-aware question mappings and bounded review pages. Done.
6. Update tests, docs, and evaluation. Done.
7. Add optional runtime evidence. Follow-up.

## Consequences

Positive:

- Source/output mismatches can produce `missing` or `wrong`, not automatic
  `represented`.
- Every matrix row has a source anchor or explicit `no anchor` precision.
- Anonymous callbacks and test callables are visible rather than silently
  missing.
- Validation can no longer be satisfied by editing report summaries alone.
- Interview coverage is tied to the matrix, not only to selected packet
  sections.

Negative:

- Callable rows grow with callback-heavy code; tools page by offset.
- Source review adds one delegated stage to the interview.
- Test/fixture scope needs explicit labeling to avoid inflating product
  thresholds.
- A validated report still does not prove runtime equivalence.
