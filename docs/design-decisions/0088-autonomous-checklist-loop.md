# 0088 — Autonomous checklist implementation loop

Status: accepted.

## Context

`CHECKLIST.md` is the single tracked backlog for acquiring the product. Working
through it manually requires repeated context-heavy implementation and review
turns. The refinement driver of decision
[0087](0087-autonomous-refinement-driver.md) only improves the analyzer inside
the refinement scope and deliberately stops at a human-applied patch, so it
cannot implement product checklist items across docs, plugin, and workbench.

## Decision

- An attached run host owns a deterministic checklist driver that works through
  unchecked `CHECKLIST.md` items on an isolated local branch and worktree. The
  host runs in the foreground CLI (`bun run checklist`) or inside the
  workbench server when started from its Checklist surface. Closing the host or
  cancelling the run stops active work; there is no detached supervisor or
  background keeper. A single-owner lease prevents two hosts owning one run.
  The plugin remains a control surface for status, review, cancel, unblock, and
  role artifact recording.
- The run base is a snapshot commit of the current working tree, created with a
  temporary git index. The main checkout, index, and branch are not modified.
- Each item uses fresh short-lived `opencode run` processes for triager,
  worker, and reviewer in the worktree. The process exits after recording its
  artifact, so its model context is deterministically freed. No role transcript
  carries into another item or worker window.
- Implementation runs in bounded worker windows. When a window ends without a
  recorded implementation artifact, the host keeps the worktree and starts a
  fresh worker process with a deterministic handoff: item, triage artifact,
  previous defects, changed files, diff stat, bounded current diff, and latest
  gate/test output. It passes no transcript and no generated summary.
- Triage classifies an item as `implementable`, `human_decision`, or
  `already_done` and defines acceptance criteria and governing decisions.
  Human-decision and already-done items are blocked for human follow-up rather
  than decided by the loop. Automated checklist roles may not add or modify
  files under `docs/design-decisions/`; a gate policy failure rejects such a
  candidate and blocks the item after retry. A decision needed by an item is
  human-authored work, not an automated output.
- Blocked items are remembered in a repository-local ledger
  (`.spec/checklist/blocked.json`) keyed by checklist path and item hash. A new
  run carries those entries into its state and skips them before spawning a
  triager, so a human-decision block cannot be re-triaged or flipped by a
  later run. An explicit human unblock clears the ledger entry and returns the
  item to the eligible set.
- A worker implements one item, adds required tests and docs, and runs
  formatting. It cannot commit or edit the checklist checkbox.
- The deterministic driver runs full gates: format check, lint, typecheck, full
  tests, and the workbench build when workbench sources change. Only after a
  passing gate does a fresh read-only reviewer accept or reject the item.
- Rejected and gate-failed attempts reset to the last accepted commit. After
  two content attempts the item is blocked with evidence and the loop continues
  to the next eligible item. Two consecutive worker windows with no file
  progress also block the item and continue.
- Role processes and gate commands have wall-clock deadlines and kill their
  process group on expiry. The active role process group is recorded so a
  restarted host or cancellation can kill orphaned work. Process crashes,
  timeouts, and OpenCode unavailability are infrastructure failures: they keep
  the durable current phase and partial candidate, retry with backoff in fresh
  processes, and never consume item attempts or block an item. A fresh worker
  still receives only the durable handoff for partial changes. Each role
  writes a bounded output log under the run directory.
- Acceptance marks the checklist checkbox in the candidate, commits the whole
  item on the run branch, records the commit, and immediately continues.
- Run state, phase checkpoints, artifacts, cancellation marker, active-role
  record, bounded role logs, a structured event journal (`events.jsonl`), and a
  single-host lease live under `.spec/checklist/<run>/`. The run worktree lives
  under the repository-local ignored path
  `.spec/checklist/worktrees/<run>/worktree` so a reboot or `/tmp` cleanup does
  not delete in-progress work; accepted items remain on the run branch.
  Interrupted hosts resume at the durable phase when attached again: triage
  restarts cleanly, implementation, gate, review, and commit preserve the
  unaccepted candidate, and a commit already on the branch is adopted after
  verification. Host heartbeats distinguish a live run from a stale lease.
  Cancellation finalizes `state.json` atomically before the host exits so a
  stale `running` run never remains after a restart. The host has no long-lived
  OpenCode client connection.
- Visibility has two attached surfaces over the same durable journal and state:
  the terminal live dashboard (`bun run checklist`) and the workbench Checklist
  surface with live run details and SSE updates. Both show the active item and
  phase, worker windows and stalls, live role output, accepted commits, blocked
  items, and working diff. Starting from the workbench attaches the run to the
  workbench server; stopping the server or the run cancels active work.
- When no eligible item remains but blocked items exist, the run enters
  `waiting` and polls for checklist changes or an explicit unblock. It finishes
  only when every checklist item is checked. Cancellation discards the current
  candidate and keeps accepted commits on the run branch.
- The run branch is for human review and is never merged automatically.

## Consequences

Positive:

- Checklist progress persists as one commit per accepted item.
- The run is observable in a foreground terminal dashboard or workbench page
  instead of a hidden background process.
- Context resets at every role, item, and worker-window boundary without lossy
  summaries.
- Undecided product direction is surfaced as blocked human work, not invented.
- Rejected work cannot contaminate later items.
- Transient process or host failures preserve partial worker progress while
  keeping each model context bounded.

Negative:

- Every item and worker rollover creates and removes processes and runs the
  full gate after implementation.
- The driver takes ownership of branching, resets, and commits in its isolated
  worktree.
- Each worker rollover pays to re-inspect the worktree; the bounded handoff
  deliberately carries no conversational continuity.

## Rules

- Never commit to the main checkout or merge the run branch automatically.
- Never check a checklist item before gate and independent review accept it.
- Never let a worker edit the checklist checkbox or commit.
- Never auto-decide a human-decision item or let automated roles add or modify
  decision records under `docs/design-decisions/`.
- Never reopen a durably blocked item in a new run except through an explicit
  human unblock; unblocking clears the repository-local blocked ledger entry.
- Never accept an item whose tests, docs, or required decision records are
  missing.
