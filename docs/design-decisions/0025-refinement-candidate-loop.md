# 0025 — Refinement candidate loop

Status: accepted. Gate-only checks and retry budgets are refined by
[0026](0026-gate-only-check-and-retry-budget.md); judged-candidate retries and
candidate evidence are refined by
[0027](0027-refinement-verification-retries.md); candidate-output guards and
expected deltas are refined by
[0028](0028-candidate-delta-guard.md).

## Context

Decision [0024](0024-refinement-loop.md) made refinement an opencode feature.
The first implementation reused one worktree for every evaluation. Checkpoints
were cumulative, revisions accumulated before judgment, and the final patch was
only available after a full run. A real run showed the cost: the reviser took 58
minutes because it ran the full test suite, lint, typecheck, format check, and
determinism before the gate repeated the same checks. The run also showed that
free-form criterion names made scorecards incomparable across evaluations.

The loop needs to optimize for a faithful description of the system, not for an
arbitrary classification. A candidate revision must be judged before it becomes
part of the accepted representation, and a rejected candidate must not
contaminate later work.

## Decision

- The budget is `max_revisions`, default 1. It counts isolated candidate
  revisions. Every candidate is verified before promotion.
- The baseline evaluation judges the current accepted representation.
- Each candidate is created in a separate worktree from the last accepted
  commit.
- The reviser edits only the candidate and runs targeted tests plus typecheck.
  The reviser formats the candidate but does not run the full suite, lint, or
  determinism.
- The gate runs in the candidate and owns format checking, lint, typecheck, the
  full test suite, path guards, subject-literal guards, and double-analysis
  determinism.
- A gate pass builds a full candidate packet.
- A candidate is promoted only when the full blind judgment does not regress
  the accepted representation and improves it.
- An improved candidate is promoted even when actionable defects remain. The
  next candidate starts from the improved accepted state. A verified
  improvement is never thrown away.
- A rejected candidate is discarded. The accepted worktree is unchanged.
- The final patch is generated from the accepted commit, never from a dirty
  candidate.
- Cancel discards any in-progress candidate and finalizes the last accepted
  revision. Apply remains final-only.
- Criteria are fixed: `component-model`, `behavior-and-flow-accuracy`,
  `data-and-external-boundaries`, `package-and-interface-accuracy`,
  `coverage-completeness`, `usefulness-for-human-engineer`,
  `evidence-traceability`, and `confidence-calibration`. Every judgment must
  include each criterion exactly once.
- The judge does not see prior scorecards or plans. It judges the current packet
  and blind artifact.
- Phase timing and per-role usage are persisted as phases complete.
- State schema version 2 records revision, max revisions, accepted revision,
  and phase timing. Version 1 runs remain readable but are not resumed.

## Consequences

Positive:

- A failed candidate cannot pollute the accepted patch.
- Applying the last accepted revision works after cancel or finish.
- A default run performs one revision and one verification instead of two
  revisions and a speculative final pass.
- Full checks and determinism run once per candidate, in the gate.
- Fixed criteria make scorecards comparable and stop decisions deterministic.
- The report distinguishes accepted and rejected evaluations.

Negative:

- Candidate worktree creation adds filesystem and git worktree operations.
- The orchestrator gains an explicit verification stage.
- Version 1 run state is inspectable but not resumable.

## Rules

- Never let the blind reader read subject source.
- Never let the judge see the plan, revision diff, or prior scorecard.
- Never let the reviser touch the accepted worktree, main checkout, subject
  repository, `spec/`, `design/`, `.spec/`, existing tests, or analyzer files
  outside the allowed paths.
- Never promote a candidate before the gate and blind judgment pass.
- Never include a rejected candidate in the final patch.
- Never apply a patch before the run is finalized.
- Never add subject-specific names, paths, routes, or expected output to
  analyzer code.
- Keep generated output free of AI-written prose.
- The workbench remains the human review surface; the loop is evidence for
  analyzer improvement, not approval or a verification verdict.
