# 0062 — Workbench promotion action

Status: accepted. Exposes the existing validated promotion and replay path from
decision [0057](0057-runtime-capture-contracts.md) through the local workbench
from decision
[0059](0059-cli-capture-adapter-and-session-persistence.md). The Run surface
UI is implemented by decision
[0064](0064-workbench-run-surface.md), and the queue/event adapter is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface static linkage
is implemented by decision
[0067](0067-capture-static-linkage.md). Broker-native queue transports,
internal callable-level linkage, static trace overlays, and remaining
static/runtime reconciliation remain target direction.

## Context

The capture store could already copy validated redacted local evidence into
`scenarios/` and replay promoted scenarios without a live process, but the
workbench had no route to invoke promotion. Promotion is a human repository
write and must stay local, explicit, and separate from launch authority.

## Decision

- `POST /api/v1/capture/sessions/:id/promote` is available only on the
  loopback-bound workbench with normal origin, CSRF, and JSON checks. CLI,
  plugin, and agent callers still have no promotion route or tool.
- The request body must include `confirmed: true`. An unconfirmed request fails
  with a bad-request response before any write.
- Promotion rejects an active session with a conflict; the capture must be
  stopped and finalized first. It resolves the session from local artifacts,
  loads the matching declared scenario from `spec-framework.json`, and calls the
  capture store's validated promotion path.
- The store revalidates the redacted local session, scenario hash, artifacts,
  and hash chain before writing the replayable fixture under
  `scenarios/<scenario-id>/`. Existing promoted scenarios are never overwritten
  and return a conflict.
- A successful response returns the promoted session detail with the original
  session binding, observations, manifest, integrity, and current-snapshot
  staleness. Replay remains read-only and never executes a live process; live
  launching still uses the separate launch-token route.

## Consequences

Positive:

- A reviewer can finalize a capture and promote its redacted evidence into a
  committed replay scenario through the same local-only authority boundary.
- Promotion cannot overwrite an existing fixture, promote an active session, or
  bypass artifact/scenario hash validation.

Negative:

- Promotion controls live on the Run surface from decision
  [0064](0064-workbench-run-surface.md); a dedicated promoted-scenario list UI
  remains target direction.
- Promotion does not refresh snapshot staleness or mutate generated output.
