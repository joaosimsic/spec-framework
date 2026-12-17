# 0089 — Lineage scale limits and checklist process memory guard

Status: accepted.

## Context

A checklist worker applying item `2.2` ran whole-repository `spec analyze`.
Lineage traversal explored call/branch combinations while copying full trace,
visited, and call-stack state for every pending branch. On this repository it
exhausted memory and contributed to a machine reboot; `/tmp` cleared the run
worktree. Decision
[0055](0055-lineage-path-contract.md) anticipated this class of scale failure
and requires any limits added later to be explicit and recorded, never silent.

Checklist role and gate processes also ran without an OS memory bound, so one
analyzer child could consume the whole host.

## Decision

### Lineage scale limits

- Lineage traversal and output are bounded by deterministic limits in
  `spec-framework.json` under `analysis.lineage`:
  - `max_expansions_per_entry` (default 1000),
  - `max_paths_per_entry` (default 50),
  - `max_steps_per_path` (default 64),
  - `max_paths_total` (default 5000).
- Limits are positive integers; invalid or missing values use the defaults.
- Every limit cutoff emits at least one path with `status: "truncated"`, an
  explicit `cutoff-limit` unknown with limit details, and a trailing
  `cutoff-limit` branch step so its identity differs from the untruncated path.
- Normal paths stop being emitted once a per-entry or total path budget is
  reached, but the cutoff marker is still emitted. No limit is hidden.
- Traversal checks expansion and step limits before expanding a state; cycle
  detection remains explicit unknown output rather than recursion.
- Limits are recorded in the decision and may be overridden per repository
  without schema changes. Whole-repository analysis must finish within the
  default limits and the checklist memory guard.

### Checklist process memory guard

- Checklist role processes and gate commands are wrapped in bounded user
  scopes when `systemd-run --user --scope` is available:
  - role `MemoryMax=6144M`, `MemorySwapMax=0`;
  - gate `MemoryMax=4096M`, `MemorySwapMax=0`.
- The guard is probed once per process; if unavailable it falls back to the
  unwrapped command so non-systemd environments still work. Setting
  `CHECKLIST_MEMORY_GUARD=0` disables wrapping explicitly.
- Process-group deadline kills remain in place; an exited role with code 137 or
  OOM output is reported as a memory/forced-kill infrastructure failure.
- Repeated memory-limit failures on one item (three consecutive infrastructure
  retries) block that item with evidence and continue to the next eligible item
  instead of repeatedly stressing the host.

## Consequences

Positive:

- Whole-repository analysis completes in bounded memory and records cutoffs
  explicitly instead of rebooting the host or silently dropping paths.
- One runaway role or gate process cannot consume the entire machine.
- Fixture outputs remain unchanged when they are below the limits.

Negative:

- Highly branching repositories can produce truncated path markers rather than
  exhaustive enumeration; raising limits trades memory for completeness.
- Hosts without a user systemd manager do not get the OS memory bound and rely
  on the fallback behavior.
