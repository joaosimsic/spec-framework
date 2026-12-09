# 0040 — Stale interview report recovery

Status: accepted. Amends [0032](0032-interview-validation-pipeline.md) and
[0033](0033-paged-frozen-interview-evidence.md).

## Context

Decision 0033 made a report valid only for its recorded packet view hash and
had `spec_validate_start` mark a report stale when a fresh presentation hash
differed from the recorded one. The transition was one-way: the validation scan
skipped every report already marked stale.

That made validator process state a correctness input. A long-lived process
loaded before a presenter change re-rendered the frozen packet with old code and
marked a report stale even though the frozen manifest, report packet view hash,
matrix, source review, and generated output all still matched. The report was
internally consistent; only the validator's loaded code was old.

Evidence that matches again must not require a new interview. The stale label
describes a current mismatch, not a permanent verdict.

## Decision

### Stale is re-evaluated

`spec_validate_start` checks every report with a frozen packet view, including
reports already marked stale. For each report it recomputes:

- the generated output hash;
- the packet view hash from the frozen report packet and questions;
- the stored manifest hash;
- the frozen equivalence matrix hash;
- the frozen source review hash.

A report without a frozen packet view remains stale and needs a new interview.

### Recovery

When every binding matches again, the report returns to `interviewed`, its stale
verdict and message are cleared, and it enters the pending validation set. The
report is re-gated; a prior `validated` or `rejected` verdict is not restored
because it was recorded before the stale transition.

When any binding still differs, the report stays stale. An already stale report
is not rewritten on every validation start unless its failure reason changed.

Output drift still wins. A code change that alters generated output is a real
stale, not a recoverable one, even when the same change fixes the validator.

### Determinism

Validation still gates the frozen packet sections the answerer saw. Recomputing
the packet view hash detects presenter drift without rewriting frozen evidence.
Validator code drift can produce a false stale once, but a later start with
current code clears it.

## Consequences

Positive:

- A false stale caused by an old validator process self-heals.
- Frozen evidence that still matches is not discarded.
- Recovery reuses the existing validation gate instead of re-interviewing.

Negative:

- Every validation start re-renders packets for stale reports.
- A recovered report that was previously validated must be validated again.
- A validator process running old code can still mark a false stale until it is
  restarted.

## Rules

- Never treat `stale` as a terminal status for a report with a frozen view.
- Never recover a report unless output, packet view, manifest, matrix, and
  source review all match.
- Never auto-restore a previous validation verdict after a stale transition.
- Never recover a report by rewriting its frozen output hash.
- Never hand-edit the interview registry to recover a report.
