# 0026 — Gate-only checks and retry budgets

Status: accepted. Judged-candidate retries extend this budget model in
[0027](0027-refinement-verification-retries.md).

## Context

Decision [0025](0025-refinement-candidate-loop.md) isolated candidate revisions
and made the gate authoritative. A real run still spent about 53 minutes and
then failed on `generated spec is not deterministic`. The gate itself took 51
seconds; blind, judge, refiner, and reviser consumed the rest. A single gate
failure also exhausted a one-revision run, so the loop could not use the gate
artifact to make one targeted retry.

## Decision

- Add `/spec-check`, backed by `spec_refine_check`. It snapshots the current
  working tree, prepares a disposable subject, and runs only deterministic
  gates and determinism. It never starts or advances a refinement run.
- Add a separate `max_gate_retries` budget, default 1. Gate retries do not
  consume `max_revisions`.
- Keep a candidate revision number across gate retries and add an attempt
  number. Artifacts use `iterations/<revision>/attempts/<attempt>/`.
- A gate failure discards the candidate and keeps the gate artifact available
  to the refiner and reviser. The next attempt starts from the last accepted
  commit.
- Gate reports include first and second determinism hashes.
- Add `gate` as an artifact kind.
- Retry usage capture when a role delta is still zero after a child session
  completes.
- Gate tests inject a determinism port so they run in seconds without model
  calls or full-analysis work.

## Consequences

Positive:

- Gate and analyzer changes can be validated in about a minute.
- Loop tests run in seconds with fake packet, analyzer, and gate ports.
- One nondeterministic candidate no longer ends a default run by itself.
- The next attempt can diagnose determinism from recorded hashes.
- Candidate attempts remain isolated and rejected work never enters the final
  patch.

Negative:

- Artifact paths gain an attempt level.
- State and status carry attempt and gate-retry fields.
- A retry can add one more expensive reviser phase when the gate fails.

## Rules

- `/spec-check` never changes run state and never promotes a candidate.
- `max_gate_retries` is independent of `max_revisions`.
- A gate retry starts from the last accepted commit, never from the rejected
  candidate.
- The gate artifact is evidence for the next attempt, not approval.
- Full refinement remains the final smoke test, not the development test loop.
