# 0032 — Interview and validation pipeline

Status: accepted. Complements the refinement loop of
[0024](0024-refinement-loop.md) and the comprehension questions of
[0029](0029-comprehensible-capability-graph.md). Amended by
[0038](0038-behavioral-equivalence.md),
[0040](0040-stale-report-recovery.md),
[0043](0043-interview-consistency-evidence.md), and
[0045](0045-verifiable-source-review-and-answer-budget.md). Amended by
[0053](0053-output-quality-tests.md) and
[0094](0094-report-only-quality-metrics-and-corpus.md): the legacy
comprehension pipeline was refactored into the output-quality harness, and
quality metrics and calibration remain report-only pending a later threshold
decision.

## Context

The refinement loop proves whether generated output improves, but a full run
costs one to two hours because it creates isolated candidates, runs the complete
gate, and verifies every revision. The five fixed comprehension questions are
useful for comparable scoring, but they do not probe the specific behavior a
repository actually contains.

A fast development signal is needed between full refinement runs: ask
repository-specific questions, answer them from the generated output alone, and
gate the resulting improvement suggestions before a human spends effort on
them.

## Decision

### One pipeline, two independent stages

- `/spec-interview` creates one report per interview and writes it under
  `.spec/interviews/<report-id>/`.
- `/spec-validate` runs independently later, scans every report that is still
  unvalidated, and gates it against the current generated output.
- A report is considered unimplemented while its recorded output hash still
  matches the refreshed generated output. A changed output marks the report
  `stale`; it needs a new interview.
- Validation marks a report `validated` or `rejected`. It never implements,
  patches, or starts a refinement run.

### Interview stage

- The `spec-interview` primary agent reads the analyzed repository snapshot and
  writes three to five dynamic questions. It has no packet access before the
  questions are recorded.
- The interview packet is a complete compact generated-output view: all
  elements, relations, findings with recommendations, coverage counts, data
  stores, external systems, pipeline group counts, representative ordered
  flows, and B2 behavior contracts. It is separate from the bounded refinement
  packet.
- The `spec-answerer` subagent sees only the frozen generated packet sections
  described by [0033](0033-paged-frozen-interview-evidence.md). It records its
  own answers, so the orchestrator cannot rewrite them.
- The five fixed anchors stay: purpose, composition, responsibilities,
  interactions, and boundaries. Dynamic questions add repository-specific
  behavior without breaking anchor comparability.
- The primary grades every answer against source and records source evidence.
  A fair answer that is partial, incorrect, or unanswerable requires at least
  one improvement suggestion. An answer marked unanswerable from output forces
  the question to be graded unfair.
- The report records output awareness, question awareness, coverage, and an
  overall score.

### Equivalence coverage is the target

[0038](0038-behavioral-equivalence.md) replaces question coverage as the only
interview goal.

- The interview consumes a source-derived equivalence matrix.
- A deterministic source projection answers every matrix row; a source-only
  reviewer records discrepancies and one representative row per required area.
- The validator acts as the equivalence judge, comparing the output-only answers
  with the matrix, the frozen source review, and source evidence.
- Questions must cover entry-point groups, public contracts, in-scope callables,
  branches, returns, errors, data channels, and external boundaries.
- Reports map answers to matrix rows, not only to packet sections.
- Coverage metrics describe represented behavior, not the share of answers
  marked clear.

The matrix, source-only role, row-mapped reports, and coverage gates are
implemented. A validated report is still not proof of output/code equivalence
and does not imply complete runtime behavior.

### Validation stage

- The `spec-validate` primary agent refreshes generated output once, then gates
  each pending report against its frozen packet view, frozen equivalence matrix,
  and the current source.
- Fixed criteria make verdicts comparable: `gap-still-present`,
  `answer-improvement`, `implementation-worth`, `evidence-strength`,
  `scope-safety`, `novelty`, `structural-coverage`, `behavior-recall`,
  `claim-precision`, `answer-consistency`, `contract-completeness`,
  `unknown-calibration`, `output-source-agreement`, and `run-stability`.
- A validated verdict requires every criterion to score at least 2, every
  matrix threshold to pass, every required matrix area to be covered, every
  suggestion to improve the output, and every suggestion to be worth
  implementing.
- Validation artifacts live beside the report as `validation.json` and
  `validation.md`.

### Runtime shape

- Interviews reuse the generated packet builder, source browser, and workbench
  assets. They run one repository analysis and one packet build.
- Validation runs one repository analysis, then uses the frozen report packet.
- Neither stage creates a worktree, runs the full test suite, or writes
  generated output after analysis.

## Consequences

Positive:

- A comprehension report costs a few model calls and one analysis instead of a
  full refinement candidate cycle.
- The output-only boundary tests what the product actually communicates.
- Dynamic questions catch repository-specific gaps the fixed five miss.
- Unimplemented reports are gated later without re-interviewing.
- Stale reports cannot silently become invalid evidence.

Negative:

- Interview reports are not verified implementations; they remain evidence.
- Dynamic questions add subjective judgment, so question fairness is scored.
- Validation refreshes analysis before scanning reports.
- A changed output invalidates every pending report, even when the change is
  unrelated to that report's suggestions.

## Rules

- Never let the answerer read repository source.
- Never let the interview primary read the packet before questions are recorded.
- Never let validation edit files, implement suggestions, or start refinement.
- Never treat a validated report as product approval or a check verdict.
- A report with changed output, packet view, or frozen matrix is stale and
  requires a new interview.
- Keep generated output free of AI-written prose.
- The human decides whether a validated report is worth implementing.
- Never treat a validated report as proof of output/code equivalence.
- Never accept matrix coverage as complete when large behavior areas were not
  asked about.
