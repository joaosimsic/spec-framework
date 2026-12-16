# 0059 — CLI capture adapter and session persistence

Status: accepted. Implements the first live input adapter, session artifact
persistence across the session lifecycle, and artifact-backed workbench read
routes over the contracts from decisions
[0052](0052-interactive-runtime-capture.md),
[0057](0057-runtime-capture-contracts.md), and
[0058](0058-linux-sandbox-backend-and-launch-authority.md). The HTTP request
composer is implemented by decision
[0061](0061-http-capture-adapter.md), and the Run surface is implemented by
decision
[0064](0064-workbench-run-surface.md), and the queue/event adapter is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface static linkage
is implemented by decision
[0067](0067-capture-static-linkage.md), and the first runtime reconciliation
rule is implemented by decision
[0068](0068-runtime-reconciliation.md); broker-native queue transports,
internal callable-level linkage, static trace overlays, and remaining
static/runtime reconciliation remain target direction.

## Context

Decision 0058 launched and stopped declared scenarios inside the fail-closed
Linux sandbox, but launch only kept an in-memory receipt. It did not persist
capture artifacts, accept live inputs, or expose captured sessions from
artifacts. The CLI adapter is the narrowest end-to-end slice because it needs
only controlled stdin/stdout wiring inside the existing sandbox boundary.

## Decision

### Session binding and persistence

- Capture launch requires a current analysis snapshot. The active session is
  bound to the snapshot's commit, snapshot ID, and analyzer version; launch
  fails closed when no snapshot is available.
- A launch writes an active session artifact under
  `.spec/runtime/<scenario>/<session>/` with zero observations before returning
  the receipt. Each input appends one validated observation and rewrites the
  binding, exact artifact hashes, and observation hash chain.
- Explicit stop finalizes status `stopped`; natural exit code zero finalizes
  `completed`; nonzero exit or cleanup failure finalizes `failed`. Inputs are
  accepted only while the session is active.
- Updates preserve the immutable commit, snapshot, analyzer version, scenario
  hash, and session identity. A changed binding is rejected. Tampered or
  incomplete local artifacts are never overwritten.
- Store operations serialize in-process so readers do not observe a partially
  rewritten multi-file artifact. A terminal session releases its concurrency
  slot and sandbox resources.

### CLI input adapter

- A scenario declaring the `cli` adapter receives a stdin pipe in the Linux
  sandbox. Other scenarios keep stdin closed.
- `POST /api/v1/capture/sessions/:id/inputs` sends one CLI input to the active
  sandbox process. The adapter writes a newline-terminated line and waits a
  bounded output window for immediate stdout/stderr activity.
- Each input produces one `basis: "observed"` observation. The raw input is
  retained only in sandbox memory; the observation carries a redacted fixed
  summary, raw-input hash, `cli-input` redaction marker, and explicit
  `unknown_reason` because sandbox stdin and output are not yet linked to
  static callables, unless decision
  [0067](0067-capture-static-linkage.md) uniquely matches the declared scenario
  command to a static CLI entry point. Observed output is recorded only as
  stdout/stderr character counts and an explicit unknown; raw output is never
  persisted.
- The observation result status is `unknown`: delivery is observed, but a
  callable-level outcome is not observable. Sandbox output from one input may
  be asynchronous and is not attributed to a specific callable.
- HTTP live inputs are implemented by decision
  [0061](0061-http-capture-adapter.md). Queue live inputs are implemented by
  decision
  [0065](0065-queue-event-capture-adapter.md) over canonical JSON event lines on
  sandbox stdin.

### Workbench read routes

- `GET /api/v1/projects/:id/capture/sessions` lists local sessions from
  artifacts with status, observation count, integrity, staleness, and reasons.
- `GET /api/v1/capture/sessions/:id` returns a valid session's detail and
  observations. Tampered or missing artifacts remain visible with integrity,
  staleness, and reasons but without session, observation, or manifest payloads.
- These routes and input submission exist only on a loopback-bound workbench
  and keep normal origin and CSRF checks. CLI, plugin, and agent callers remain
  read-only and have no launch or input route.

## Consequences

Positive:

- A launched scenario now yields a valid local capture artifact immediately,
  accepts CLI inputs, appends hash-chained observations, and reaches explicit
  terminal status.
- Tampered artifacts remain visible without leaking payloads, and input/output
  redaction happens before persistence.
- The adapter and output buffer keep the session/observation contract unchanged
  for future HTTP, queue, and proxied-UI adapters.

Negative:

- Live capture currently supports only CLI stdin/stdout interaction and cannot
  yet attribute observations to static symbols or callables.
- Output capture is bounded to an immediate window and recorded as counts, not
  detailed events.
- Snapshots are required before launch, so a repository must be analyzed first.
