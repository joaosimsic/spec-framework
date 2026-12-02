# 0027 — Verification retries and candidate evidence

Status: accepted. Candidate delta guards and expected deltas are added by
[0028](0028-candidate-delta-guard.md).

## Context

Decision [0026](0026-gate-only-check-and-retry-budget.md) made the gate
authoritative and added gate retries without consuming the revision budget. A
real run then showed the same failure mode one stage later: the candidate
passed the gate, the judge rejected it for adding a new major defect, and the
loop stopped immediately because it had one revision and no verification retry.

The rejected candidate was not noise. It traded an evidence-traceability
improvement for a new ownership dump and an incomplete design/gap fix. The loop
rejected it correctly. What failed was the recovery path: the next planner could
not use the rejected judgment or patch, so the run ended with an empty final
patch.

Two other gaps made the failure harder to diagnose:

- Promotion compared raw scorecards from independent blind and judge runs. A
  criterion could fall even when the candidate did not target it.
- A determinism failure recorded only two hashes. The planner had to guess what
  changed, and it guessed that an analyzer version bump was the fix.

## Decision

- Add `max_verification_retries`, default 1. A verification retry does not
  consume `max_revisions` or `max_gate_retries`.
- A candidate rejected by judgment is discarded. When a verification retry
  remains, the run stays at the same revision, advances its attempt, and returns
  to refiner with the rejected judgment, blind analysis, and candidate patch
  available as artifacts.
- Gate retries and verification retries have independent counters. The attempt
  number only numbers artifact directories.
- The candidate starts from the last accepted commit, never from the rejected
  candidate.
- Promotion uses blockers and actionable defects, not the sum of unanchored
  criteria scores. A candidate with more actionable defects than the accepted
  representation is a regression even when a criterion improves.
- A plan may address only judgment issues that are present in the current
  judgment. A gate retry may add a `GATE-*` item because the gate artifact is
  current evidence.
- A plan item must state a reproduction. The reproduction is the observable
  behavior or test that fails on the accepted representation and passes after
  the change.
- The gate writes the first generated spec, the second generated spec, and a
  bounded text diff when determinism fails. The gate artifact carries the diff.
- Reviews show the accepted revision and any rejected candidate patches. An
  empty final patch is shown as "no accepted changes", not as a silent success.
- State schema version 3 records verification retry counters and candidate
  patch paths. Version 2 and version 1 runs remain readable but are not resumed.

## Consequences

Positive:

- A rejected candidate is evidence for the next attempt instead of a dead end.
- The planner can fix the actual new defect and keep accepted improvements.
- Promotion no longer depends on movement in criteria the candidate did not
  target.
- Nondeterminism retries have an actual diff to work from.
- A stopped run shows rejected patches and why the patch is empty.

Negative:

- A verification retry adds one more reviser and blind/judge cycle.
- State schema version 3 adds a migration path for older runs.
- The candidate patch artifact grows the refiner/reviser input surface.

## Rules

- Never promote a rejected candidate.
- Never apply a rejected candidate patch.
- Never spend a verification retry on a repeated blocker; blockers stop for
  handoff.
- Never let a plan cite an unknown judgment issue.
- Never include a candidate patch in the final patch.
- Keep the accepted worktree unchanged until the gate and blind judgment accept
  the candidate.
