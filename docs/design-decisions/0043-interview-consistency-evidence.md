# 0043 — Interview consistency evidence

Status: accepted. Amends [0032](0032-interview-validation-pipeline.md),
[0038](0038-behavioral-equivalence.md), and
[0042](0042-interview-packet-counts.md). Amended by
[0050](0050-source-free-comprehension.md).

## Context

A frozen interview reported 97.72 percent source agreement. The remaining 74
rows were all `represented` matrix rows marked `unknown` by the source-only
reader. The rows pointed at large callable anchors, while source reads silently
capped pages and the reviewer did not page to the anchor end. The same run also
reported unused-code findings for exported variables and for file-local values
used through object shorthand.

The report was arithmetically consistent but not evidence-consistent: its
agreement percentage hid the mismatch class, and one repeated finding was a
false positive.

## Decision

### Source reads state their limits

- Source reads report `line_count`, `end_line`, `truncated`, and
  `next_start_line`.
- A truncated read is never presented as a complete range. Callers page until
  the requested range or anchor is fully read.
- An `unknown` source-review verdict must cover the whole matrix row anchor with
  evidence. "Could not read the anchor" is not an unknown verdict.

### Agreement is counted, not inferred

- One deterministic source-agreement calculation reports reviewed, matched,
  mismatched, unknown-verdict, and total rows, plus the mismatches by expected
  status and source verdict.
- The report, status view, and validation gate use the same calculation.
- A validated gate fails on any `represented` row marked `missing` or `wrong`.
  The 95 percent agreement threshold of decision 0038 remains, but it no longer
  hides the mismatch class.

### Answers emit canonical claims

- Each answer records claims with a canonical key, value, and cited packet
  section.
- The five anchor questions require claims for the system label and confidence,
  element and subsystem counts, relationship total, and boundary counts.
- Claim values are recomputed from the frozen generated spec. Unknown keys,
  wrong values, uncited sections, missing required claims, and conflicting
  values across answers are rejected before the report is written.
- Validation adds an `answer-consistency` criterion and rechecks the claims
  against the current generated output.

### Findings must be true before they are repeated

- `export const` keeps its exported status for variable declarations.
- Object-shorthand identifiers resolve to their value symbols, so local
  references count as uses.
- Unused-code findings exclude exported symbols and symbols with local
  references.

## Consequences

- Source-only review can read every sampled anchor without silent truncation.
- Reports show the mismatch class instead of a single percentage.
- Cross-answer count and label drift fails before assessment.
- Unused-code findings no longer repeat analyzer false positives into the
  interview packet.
- Frozen reports without the new claim and agreement fields must be rerun.
