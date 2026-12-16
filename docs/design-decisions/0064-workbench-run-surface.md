# 0064 — Workbench Run surface and scenario listing

Status: accepted. Implements the declared-scenario listing route and the
human-confirmed workbench Run surface for decisions
[0052](0052-interactive-runtime-capture.md),
[0057](0057-runtime-capture-contracts.md),
[0059](0059-cli-capture-adapter-and-session-persistence.md),
[0061](0061-http-capture-adapter.md), and
[0062](0062-workbench-promotion-action.md). The queue/event adapter is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface static linkage
is implemented by decision
[0067](0067-capture-static-linkage.md); broker-native queue transports,
deeper internal trace overlays in Map and Pipeline, internal callable-level
linkage, and remaining static/runtime reconciliation remain target direction;
decision
[0068](0068-runtime-reconciliation.md) adds scenario-scoped divergence findings
to session detail and the Run panel, and decision
[0069](0069-runtime-findings-review-query.md) surfaces those recomputed
findings in Review with local annotations and read-only query/plugin access.

## Context

The local workbench already exposed capture launch, stop, CLI/HTTP input,
session read, and promotion routes, and the plugin exposed read-only capture
tools from decision
[0063](0063-read-only-plugin-capture-tools.md). A human reviewer still had no
workbench UI for discovering declared scenarios, launching a sandboxed session,
driving it from the console, inspecting observations, or promoting a stopped
capture.

## Decision

### Declared scenario listing

- `GET /api/v1/projects/:id/capture/scenarios` is available only on a
  loopback-bound workbench through the capture router's local authority.
- It returns declared runnable `kind: "start"` scenarios in declaration order
  with their command, args, cwd, readiness, stop policy, adapters, environment
  allowlist names, and sandbox policy. LCOV `coverage` scenarios are excluded.
  No environment values are returned.
- Invalid configuration or an unknown project fails explicitly; the route does
  not silently return an empty list.

### Run surface

- The workbench rail adds a Run surface with a navigator listing declared
  scenarios and captured sessions. Session rows show status, observation count,
  and integrity/staleness warnings when they apply.
- The scenario panel shows what will run, including command, readiness, network
  policy, and sandbox limits. Launch requires an analysis snapshot and explicit
  confirmation; the UI requests a one-time token immediately before launch,
  keeps it in memory only, and never launches implicitly on render.
- The session panel shows integrity, staleness, status, reasons, and technical
  details on demand. Active sessions expose a console with CLI input, HTTP
  request, and queue event forms matching the server validation shape. Stopped
  sessions close the console.
- Stop and promotion each require explicit confirmation. Promotion is offered
  only for verified non-active sessions; duplicate, tampered, stale, missing,
  and API errors are surfaced with their reasons.
- Observations are labeled as observed in the captured run. Each shows input
  summary, result, bounded steps, explicit linked/unlinked and unknown markers,
  linked static labels when decision
  [0067](0067-capture-static-linkage.md) matches a static entry surface, and
  redaction markers; raw inputs, headers, bodies, queries, and responses are
  never displayed or persisted.
- The surface refreshes after every action, offers manual refresh, and polls
  while a session is active without running repository code implicitly.

### Client model

- Pure Run model helpers cover selection resolution, action eligibility,
  labels, CLI/HTTP payload composition, and validation of header/body inputs so
  those decisions stay deterministic and unit-tested apart from React.

## Consequences

Positive:

- A reviewer can exercise declared scenarios end to end from the local
  workbench and inspect hash-bound, redacted observations without source reads.
- Launch, stop, and promotion authority stays human, local, explicit, and
  separated from plugin/agent read tools.

Negative:

- Observations link to static entry surfaces from decision
  [0067](0067-capture-static-linkage.md), but internal callables remain
  unlinked and observations are not yet overlaid on Map/Pipeline or surfaced as
  Review evidence.
- Queue/event inputs are delivered by decision
  [0065](0065-queue-event-capture-adapter.md) as JSON envelopes on sandbox
  stdin; broker-native queue transports remain target direction.
