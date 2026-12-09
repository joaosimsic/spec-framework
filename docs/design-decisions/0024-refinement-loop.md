# 0024 — Opencode-native refinement loop

Status: accepted; loop mechanics superseded by
[0025](0025-refinement-candidate-loop.md).

## Context

The generated architecture is judged by whether a human can understand a
repository from it. Deterministic checks catch schema, reference, determinism,
and coverage failures, but they cannot tell whether the representation is
faithful enough to the codebase and its relations.

A blind reader of the output can describe what the output claims. A reader with
access to the source can judge whether those claims are right. That judgment can
drive analyzer changes without putting AI inside the generated artifact.

The first implementation put the loop in a standalone CLI script that shelled
out to `opencode run`. That duplicated opencode's agent orchestration, model
selection, and session surface. The loop belongs in the opencode plugin.

The second iteration moved setup, monitoring, review, cancellation, and patch
application into opencode commands and plugin tools. A human should not need a
separate shell to build workbench assets, inspect a run, or apply its patch.

## Decision

The refinement loop is an opencode feature.

- `/spec` starts the `spec-refine` primary agent for the current working
  directory. It accepts no subject path.
- `spec-refine` delegates exactly one role at a time with the task tool.
- `spec-blind-reader` receives `spec_refine_packet` and
  `spec_refine_packet_section`. The first returns a section table of contents
  plus workbench screenshots as attachments; the second returns frozen sections.
  It has no filesystem, shell, or generic read access. [0044](0044-paged-complete-packets.md)
  removes the one-shot packet text path.
- `spec-judge` receives the packet and only bounded source tools over files from
  the latest analyzed snapshot. It has no shell or edit access.
- `spec-refiner` reads analyzer code with ordinary read tools and maps defects
  to analyzer root causes. It does not inspect the analyzed repository.
- `spec-reviser` edits only the isolated analyzer worktree through dedicated
  worktree tools. It has no ordinary edit or shell access.
- The primary agent records each role result with a validating tool. The
  validating tools enforce the phase order, JSON schema, and cited evidence.
- `spec-refine-maintainer` handles human control through
  `/spec-refine-list`, `/spec-refine-status`, `/spec-refine-review`,
  `/spec-refine-patch`, `/spec-refine-apply`, `/spec-refine-cancel`, and
  `/spec-refine-doctor`. It has no source, shell, edit, or orchestration
  access. Control runs from a second opencode session while orchestration is
  active. `/spec-status` is generated-spec status, not loop status.
- The maintainer apply tool validates patch paths, runs `git apply --check`,
  applies with `git apply`, and leaves changes unstaged. It never stages or
  commits.
- Workbench assets build automatically when missing. `spec_workbench`,
  `spec_refine_start`, and the doctor use the same asset check.
- Run state persists in `.spec/refinement/<run>/state.json` after every phase
  transition. Status, review, patch, apply, and doctor read it after a restart.
- Deterministic packet building, analysis, gates, rollback, reporting, and the
  isolated worktree live in `src/refinement/`.
- The standalone runner, shell entrypoint, and `bun run refine` script are
  removed. The opencode command is the only product surface.
- Models are selected per agent in opencode config, not through loop flags.
- The loop never writes `spec/`, `design/`, `.spec/analysis.sqlite`, or
  `spec/generated/`. Every iteration regenerates output with `spec analyze`.
- A changed iteration passes only when format, lint, typecheck, tests, allowed
  paths, subject-literal guards, and double-analysis determinism pass.
- The start gate runs a baseline preflight. A failing baseline stops the run
  before any model role.
- The iteration budget counts judgment passes. The final pass is judgment-only,
  so an accepted revision is never finalized without judgment.
- A judgment that increases weighted severity reverts the previous revision
  and stops. Repeated blockers, or blockers that require out-of-scope changes,
  stop for handoff.
- Gate execution stops at the first path or command failure and runs
  determinism only after the mechanical gates pass.
- The reviser must run the real double-analysis determinism tool before
  recording a revision. The record step fails without a passing result.
- Failed iterations are reverted. Accepted changes remain uncommitted in the
  worktree for human review.
- Reports include severity, stop reason, final-revision judgment state, and
  per-role token, cost, and duration usage.
- Packets include a delta against the previous iteration. Source reads are
  cached for the run.
- Artifacts live under `.spec/refinement/<run>/`.

The loop is evidence for analyzer improvement. It is not approval, not a
verification verdict, and not a second generated model.

## Consequences

Positive:

- One user surface: opencode command, agents, and tools.
- Model selection uses opencode agent configuration.
- Information boundaries are enforced by tool sets, not prompt discipline.
- The blind stage measures what the end-user surface actually communicates.
- The judge cites snapshot source; refinement remains general and
  deterministic.

Negative:

- The plugin grows a development-only tool family.
- Screenshot capture depends on local Chrome/Chromium.
- The loop needs an analyzer plugin build with the new tools.
- Active orchestration lives in the opencode server process. Restarting the
  server stops the loop; persisted state remains inspectable and applicable.
- Automatic workbench builds run a local bun process on first use.

## Rules

- Never let the blind reader read subject source.
- Never let the judge see the plan, revision diff, or prior scorecard.
- Never let the reviser touch the main checkout, subject repository,
  `spec/`, `design/`, `.spec/`, existing tests, or analyzer files outside the
  allowed paths.
- Never add subject-specific names, paths, routes, or expected output to
  analyzer code.
- Never present a refinement judgment as product approval or a check verdict.
- Keep generated output free of AI-written prose.
- Human review is required before applying the final patch.
- Applying a patch is explicit human intent. It leaves changes unstaged and
  never commits, stages, or pushes.
- The maintainer agent never starts, advances, or edits a refinement run.
