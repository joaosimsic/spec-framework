# 0045 — Verifiable source review and answer-budgeted questions

Status: accepted. Amends [0032](0032-interview-validation-pipeline.md),
[0038](0038-behavioral-equivalence.md), and
[0044](0044-paged-complete-packets.md). Amended by
[0050](0050-source-free-comprehension.md).

## Context

A validation run rejected an interview although matrix coverage passed. Three
causes were structural:

- Every source-review row said only that an anchor existed. The source-only role
  could not read source during the answers phase, so it never compared the
  expected value with source.
- Dynamic questions asked for exact element ids the packet never printed and for
  thousands of per-item facts that cannot fit the 4,000-character answer schema.
- The analyzer collapsed `path[3] === "accept" || path[3] === "reject"` to one
  route, so the packet omitted the accept endpoint.

## Decision

### Verifiable source review

- The source review sample is bounded deterministically: all discrepancy rows
  with anchors, then one row per required area category, then remaining area
  rows sorted by id, up to 120 rows.
- A source-review row carries `expected_excerpt`, `observed_excerpt`, and
  `comparison`.
- Validation requires the expected excerpt to occur in the matrix row expected
  value and the observed excerpt to occur in the cited source range.
- Comparison must agree with the verdict: represented=match, wrong=mismatch,
  missing=absent, unknown=unknown, not_applicable=not_applicable.
- Generic statements that an anchor is readable are invalid.
- Source reads are available during the answers phase to the source-only role.
  The output-only answerer still has no source tools.

### Answer-budgeted questions

- Dynamic questions must be answerable from the packet within the
  4,000-character answer schema.
- For large inventories, questions ask for exact totals, group counts, exception
  identifiers, and representative anchors or ordered flows. They do not demand
  per-item anchors or steps for hundreds of flows or callables.
- The validator marks a question unfair when it demands unprinted fields or
  cannot fit the answer budget.
- Matrix coverage remains complete through `matrix_row_ids`.

### Packet fields for fairness

- The interview packet prints exact ids for every element and boundary.
- A compact entry-point census lists every flow entry identifier, trigger group,
  step count, and no-downstream marker.
- The behavior census lists family members, representative anchors, per-callable
  anchors, data-access counts and channels, and external-boundary counts.

## Consequences

- Source agreement is evidence about a disclosed bounded sample, not a hollow
  every-row claim.
- The source reviewer can actually read source during the review phase.
- Dynamic questions stay answerable and matrix coverage stays complete.
- Structural and boundary questions can name exact ids.
- Packet views, source-review artifacts, and matrices change, so old reports go
  stale.

## Rules

- Never mark a source row represented without an expected/source comparison.
- Never accept an observed excerpt that is not in the cited source.
- Never ask for fields the packet does not print.
- Never demand an answer that cannot fit the answer schema.
- Never use a bounded summary as a total when a complete packet section exists.
- Never let the output-only answerer read source.
