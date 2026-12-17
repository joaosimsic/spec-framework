# 0087 — Autonomous refinement driver and session rotation

Status: accepted. Refines loop mechanics of
[0024](0024-refinement-loop.md), [0025](0025-refinement-candidate-loop.md),
and [0027](0027-refinement-verification-retries.md).

## Context

The refinement supervisor was both the loop orchestrator and the loop's memory.
A long run accumulated every role result in one model context. The default
budget stopped after one accepted revision, and a single issue that exhausted
its retry budget stopped the whole run even when other actionable issues
remained.

## Decision

- A deterministic driver in the plugin owns the refinement loop.
- The driver launches each blind-reader, judge, refiner, and reviser step in a
  fresh opencode session, with only the run id and role instruction. Each role
  records its own validated result through its role-specific
  `spec_refine_record_*` tool. The driver removes the session after every step.
- Context is not summarized or carried forward. Durable run artifacts and state
  remain the source of truth, and role permissions preserve the existing
  information boundaries.
- The gate is deterministic and runs directly in the driver.
- `/spec` starts an autonomous run with no accepted-revision cap by default.
  An explicit positive revision cap keeps bounded runs available.
- When an issue exhausts its gate or verification retry budget, it is deferred
  for the current revision and the refiner plans the remaining actionable
  issues. The run stops when no plannable issue remains, when blockers repeat,
  or when a blocker requires out-of-scope changes.
- Deferred issues reset after an accepted candidate opens the next revision so
  fresh judgment identities are not blocked by stale IDs.
- A role that finishes without advancing the phase is retried in a fresh
  session once; a second failure stops the run as failed.
- Run state schema version 4 stores nullable `max_revisions` and deferred issue
  IDs. Older state remains readable.
- Active orchestration still does not resume after an opencode server restart;
  persisted status, review, patch, apply, and doctor remain available.

## Consequences

Positive:

- Long runs do not accumulate model context across revisions.
- Runs continue across many accepted revisions without a default stop.
- A hard issue does not prevent attempting other current judgment issues.
- Role information boundaries remain enforced by tools and session prompts.

Negative:

- Each role step creates and removes an opencode session.
- A failed role can consume one extra session before the run fails.
- The deterministic driver must observe phase transitions after each role.

## Rules

- Never let the driver edit analyzer code or decide promotion.
- Never promote without the deterministic gate and blind judgment.
- Never include role transcripts in later role sessions; pass only the run id and
  allowed artifacts.
- Never carry an unaccepted candidate into the next revision.
- Never let a model decide stop, promotion, or approval.
