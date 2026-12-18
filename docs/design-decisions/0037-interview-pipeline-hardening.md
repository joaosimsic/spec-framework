# 0037 — Interview pipeline hardening

Status: accepted. Amends [0032](0032-interview-validation-pipeline.md) and
[0033](0033-paged-frozen-interview-evidence.md). Amended by
[0038](0038-behavioral-equivalence.md),
[0041](0041-validator-cited-packet-evidence.md), and
[0050](0050-source-free-comprehension.md). Amended by
[0053](0053-output-quality-tests.md) and
[0094](0094-report-only-quality-metrics-and-corpus.md): the legacy
comprehension pipeline was refactored into the output-quality harness, and
quality metrics and calibration remain report-only pending a later threshold
decision.

## Context

The first interview run against the generated output exposed four weaknesses:

- The primary grader could read source but not the frozen packet the answerer
  saw. It treated a bounded representative list as the total affected count,
  produced a false partial grade, and proposed `affected=20` while the packet
  explanation said 21.
- The flows section exposed only one representative per entry-point group. The
  Library API representative had no reads/writes even though 57 of 204 flows
  did, so the interactions answer overgeneralized.
- The flows section had no step histogram or total step count, making a
  dynamic question unfairly unanswerable.
- One invalid suggestion rejected a report that contained a valid flow-access
  gap. The validation criteria also lacked fixed score anchors.

A later validated run exposed two presentation gaps:

- A dynamic census question asked for zero-count kinds and edge types, but the
  census listed only kinds and types that occurred. The answerer could only say
  the zero categories were not shown.
- The interactions answer said Analysis reads Config even though the packet
  printed the relation as `calls`. The output was correct; the answerer replaced
  the verb.

## Decision

### Grading uses the frozen packet

- The `spec-interview` primary may read frozen packet sections only during the
  assessment phase, and only sections cited by a recorded answer.
- Grades carry `evidence_sections`. The service rejects unknown section ids.
- The primary must not infer totals from bounded representative lists; it
  grades what the answerer saw plus source.
- The answerer still cannot read source, and the primary still cannot read the
  packet before questions are recorded.

### Complete flow summary

- The interview flows section reports, for the whole system and each
  entry-point group: flow count, total steps, the one/two/three/four-plus step
  histogram, flows with reads, flows with writes, and distinct read/write
  channels.
- [0044](0044-paged-complete-packets.md) replaces representative-only flow
  detail with every entry point, every ordered flow, and a no-downstream marker.

### Finding totals are truthful

- Analysis no longer truncates `affectedElements` or evidence rows.
- Presentation bounds long lists but always shows the full count, for example
  `5 shown (+16 more)`.
- The `affected` total and the finding explanation therefore agree.

### Complete census vocabulary

- The interview census prints every canonical element kind:
  `system`, `subsystem`, `component`, `interface`, `data_store`,
  `external_system`.
- It prints every canonical relationship type:
  `calls`, `exposes`, `implements`, `imports`, `inherits`, `reads`,
  `references`, `uses_external`, `writes`.
- Missing kinds and relationship types print an explicit zero count.
- Every subsystem prints its component count, including zero.
- A non-canonical kind or relationship type seen in the graph is appended, never
  silently dropped.

### Relation fidelity

- Key component relations include a legend: arrows and verbs are literal.
- `calls` means component invocation. `reads` and `writes` mean data-store
  access, never component invocation.
- The answerer must reproduce the printed relation verb exactly.
- The answerer must reproduce printed zero-count census lines exactly instead
  of inferring an absent vocabulary.

### Equivalence target

[0038](0038-behavioral-equivalence.md) extends these delivery fixes into a
behavior-equivalence contract.

- Architecture/static-behavior equivalence (A) is measured by a source-derived
  matrix.
- Line-level behavior equivalence (B2) covers every first-party callable,
  including private and internal callables.
- Normalized condition, return, throw, and side-effect expressions are allowed
  with exact anchors. Raw source excerpts remain forbidden.
- Secret-like literals are redacted before persistence, packet delivery, and AI
  delivery.
- The interview is matrix-gated but remains a sampled comprehension test;
  `/spec-equivalence` audits the full matrix with the source-only reader.

### Validation

- Add fixed 0–4 anchors for the original six gate criteria. Decision 0038 adds
  seven equivalence and coverage criteria.
- A recorded gate must match the stored frozen manifest and the validation
  batch view hash.
- The validator reads every packet section cited by report answers and grades.
  The frozen answerer receipt proves every required section was served.
- Keep report-level `validated | rejected`; expose
  `actionable_suggestions` for reviews marked improve and worth implementing.
- Report text and validation reports are rewritten when status changes.

### Interview output drift

- The interview freezes the generated output hash at start.
- Every recording phase rechecks that hash before writing questions, answers,
  source review, or the report.
- A changed output fails the recording phase and requires a new interview; no
  report is written from output that changed mid-interview.

### Persistence and delivery

- Persist interview phase, questions, answers, packet metadata, and report path
  in `state.json`; reload on service start so an interrupted run can resume.
- Persist validator section receipts in `validation-served.json`.
- Page the packet table of contents and cap answer, grade, and validation text
  lengths so tool results cannot silently exceed the host cap.
- Validate report ids before filesystem access.
- Treat repository, packet, and answer text as untrusted data in every
  interview agent prompt.

## Consequences

Positive:

- Grading judges what the answerer actually saw.
- Interactions, flow-census, and zero-count census questions are answerable from
  deterministic counts.
- Finding counts no longer depend on a hidden truncation.
- Relation answers use the generated verbs instead of paraphrases.
- A valid suggestion survives a mixed validation run as an actionable item.
- Interrupted interviews and validations can resume without data loss.

Negative:

- Full finding arrays increase analysis payload size; homes with very large
  findings pay for it.
- The primary makes extra frozen-section calls while grading.
- Report state is another local artifact to keep consistent.
- Census output is longer because it prints zero-count vocabulary.

## Rules

- Never grade a bounded list as if it were the total.
- Never let the primary read the packet before questions are recorded.
- Never return an unbounded packet table of contents or report text.
- Never use a report id as a filesystem path without validation.
- Never omit a canonical census kind or relationship type because its count is
  zero.
- Never replace a generated relation verb with a different verb.
- Never claim the current interview proves output/code equivalence.
- Never deliver a normalized behavior expression without redaction and an exact
  source anchor.
