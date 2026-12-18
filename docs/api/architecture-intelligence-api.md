# Architecture intelligence API

Status: implemented for the current endpoints. Runtime capture scenario
listing, launch, stop, CLI and HTTP input, session listing, session detail, and
promotion routes are implemented from decisions
[0052](../design-decisions/0052-interactive-runtime-capture.md),
[0057](../design-decisions/0057-runtime-capture-contracts.md),
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
[0061](../design-decisions/0061-http-capture-adapter.md),
[0062](../design-decisions/0062-workbench-promotion-action.md), and
[0064](../design-decisions/0064-workbench-run-surface.md).
Collection boundary/lineage endpoints (`/projects/:id/boundaries` and
`/projects/:id/lineage`) and findings routes are implemented; dedicated
per-item `/sources`, `/sinks`, `/lineage/:id`, and `/review-findings`
endpoints remain target direction.

Base path: `/api/v1`.

The API is local-only by default. It follows the localhost, origin, and CSRF
rules for mutation endpoints. Analysis and query endpoints are read-only over
generated output. Runtime-capture routes are explicit mutating, local-only
human actions under decisions 0052, 0057, 0058, 0059, 0061, 0062, 0064, and
0065; scenario listing, launch, stop, session listing/detail, CLI/HTTP/queue
inputs, and promotion are implemented.

## Projects

| Method | Endpoint                 | Purpose                     |
| ------ | ------------------------ | --------------------------- |
| POST   | `/projects`              | Register a local repository |
| GET    | `/projects`              | List registered projects    |
| GET    | `/projects/current`      | Current workbench project   |
| GET    | `/projects/:id`          | Project details             |
| DELETE | `/projects/:id`          | Remove a project            |
| POST   | `/projects/:id/analyze`  | Start analysis              |
| GET    | `/projects/:id/analysis` | Analysis history            |

Registration:

```json
{
  "name": "my-project",
  "repository_path": "/workspace/my-project",
  "analysis_options": {
    "static_analysis": true,
    "semantic_analysis": true,
    "flow_analysis": true
  }
}
```

Rules:

- `repository_path` must resolve inside a registered analysis root.
- Registration does not grant write access to source files.
- Analysis writes only snapshots and generated artifacts.

## Jobs

| Method | Endpoint           | Purpose      |
| ------ | ------------------ | ------------ |
| GET    | `/jobs/:id`        | Job status   |
| GET    | `/jobs/:id/events` | SSE progress |
| POST   | `/jobs/:id/cancel` | Cancel a job |

## Generated spec

| Method | Endpoint                               | Purpose                         |
| ------ | -------------------------------------- | ------------------------------- |
| GET    | `/projects/:id/spec`                   | Generated spec summary          |
| GET    | `/projects/:id/spec/sections/:section` | Generated section               |
| GET    | `/projects/:id/architecture`           | Generated architecture summary  |
| GET    | `/projects/:id/elements`               | List generated elements         |
| GET    | `/elements/:id`                        | Element details                 |
| GET    | `/elements/:id/children`               | Expand hierarchy                |
| GET    | `/elements/:id/relationships`          | Incoming and outgoing relations |
| GET    | `/elements/:id/implementation`         | Linked source artifacts         |
| GET    | `/projects/:id/graph`                  | Graph visualization data        |
| GET    | `/projects/:id/behaviors?symbol=`      | Behavior contracts              |
| GET    | `/projects/:id/evidence-labels`        | Canonical evidence-label counts |
| GET    | `/projects/:id/source?path=`           | Snapshot source file            |

Graph query:

```http
GET /projects/:id/graph?depth=8&include_relationships=true&limit=2000
```

Rules:

- depth is bounded;
- pagination is required for large result sets;
- truncation is explicit;
- absolute paths are never returned;
- generated output is read-only;
- source files must be recorded in the latest snapshot, resolve inside the
  repository root, and remain below the source size limit.

## Design

| Method | Endpoint                        | Purpose                    |
| ------ | ------------------------------- | -------------------------- |
| GET    | `/design/target`                | Authored target design     |
| GET    | `/design/proposals`             | Every design proposal      |
| GET    | `/design/proposals/:id/preview` | Before/after proposal view |
| POST   | `/design/proposals/:id/accept`  | Accept a pending proposal  |
| POST   | `/design/proposals/:id/reject`  | Reject a pending proposal  |
| GET    | `/design/gap`                   | Derived versus target gaps |

Proposal preview and decision routes never edit generated output. Acceptance
writes `design/architecture.json` only after schema validation.

## Flows

| Method | Endpoint                     | Purpose           |
| ------ | ---------------------------- | ----------------- |
| GET    | `/projects/:id/flows`        | List flows        |
| GET    | `/projects/:id/entry-points` | List entry points |
| GET    | `/flows/:id`                 | Flow details      |
| GET    | `/flows/:id/trace-to-origin` | Reverse trace     |

## Boundary and lineage endpoints (0076 implemented)

| Method | Endpoint                   | Purpose                                         |
| ------ | -------------------------- | ----------------------------------------------- |
| GET    | `/projects/:id/boundaries` | Directional boundary endpoints and crossings    |
| GET    | `/projects/:id/lineage`    | Branch-aware source → processing → sink lineage |

These endpoints preserve direction, evidence, confidence, and explicit unknowns
and never expose secrets or raw source bodies. Dedicated `/sources`, `/sinks`,
`/lineage/:id`, and `/review-findings` endpoints remain target direction;
current review findings use `/projects/:id/findings` and `/findings/:id`.

## Findings

| Method | Endpoint                         | Purpose                                                                                 |
| ------ | -------------------------------- | --------------------------------------------------------------------------------------- |
| GET    | `/projects/:id/findings`         | List findings                                                                           |
| GET    | `/findings/:id`                  | Finding detail and evidence                                                             |
| PATCH  | `/findings/:id`                  | Local status and annotation                                                             |
| GET    | `/projects/:id/capture/findings` | Recomputed runtime findings with capture context and local annotations                  |
| GET    | `/projects/:id/capture/overlay`  | Read-only Map/Pipeline overlay from current stopped captures (`?session=<id>` optional) |

Patch request:

```json
{
  "status": "needs_investigation",
  "annotation": "Static dispatch obscures the call target."
}
```

Patch writes local review metadata only. It never edits generated artifacts.
For generated findings it stores target kind `finding`; for current-snapshot
runtime findings it stores target kind `runtime_finding`. Status-only patches
preserve the existing rationale, and annotations remain stored when a runtime
finding disappears. Runtime findings come only from valid, current, stopped
local or promoted captures, dedupe by finding ID with local evidence preferred,
and are never persisted into generated spec or capture artifacts.

## Runtime capture endpoints (0058, 0059, 0061, 0062, 0064, 0065 implemented)

These routes exist only on a loopback-bound workbench and require the normal
same-origin, CSRF, and JSON checks. CLI, plugin, and agent callers have no
launch or input route. Launch routes accept a JSON body with `confirmed: true`;
CLI input submission uses only the loopback workbench and CSRF protection.

| Method | Endpoint                             | Purpose                                                                                  |
| ------ | ------------------------------------ | ---------------------------------------------------------------------------------------- |
| GET    | `/projects/:id/capture/scenarios`    | List declared runnable start scenarios; coverage scenarios are omitted                   |
| POST   | `/projects/:id/capture/launch-token` | Issue a one-time scenario-scoped launch token with a short expiry                        |
| POST   | `/projects/:id/capture/sessions`     | Consume the token and launch a declared start scenario in a sandbox                      |
| GET    | `/projects/:id/capture/sessions`     | List local captured sessions from artifacts with integrity and staleness                 |
| GET    | `/capture/sessions/:id`              | Session detail and observations; invalid artifacts omit payloads                         |
| POST   | `/capture/sessions/:id/inputs`       | Send one CLI, HTTP, or queue event input to the active sandbox and record an observation |
| POST   | `/capture/sessions/:id/stop`         | Stop, clean up, and finalize an active sandbox session                                   |
| POST   | `/capture/sessions/:id/promote`      | Promote a stopped session to a replayable scenario under `scenarios/`                    |
| GET    | `/projects/:id/capture/findings`     | Read-only recomputed runtime findings for Review                                         |
| GET    | `/projects/:id/capture/overlay`      | Read-only Map/Pipeline overlay from current stopped captures (`?session=<id>` optional)  |
| GET    | `/projects/:id/capture/observations` | Target: list captured observations                                                       |

Launch token request:

```json
{ "scenario_id": "SCN-checkout-smoke", "confirmed": true }
```

Launch request:

```json
{
  "scenario_id": "SCN-checkout-smoke",
  "launch_token": "<one-time token>",
  "confirmed": true
}
```

CLI input request:

```json
{ "adapter": "cli", "input": "status" }
```

HTTP input request:

```json
{
  "adapter": "http",
  "request": {
    "method": "POST",
    "url": "http://127.0.0.1:3000/orders?token=hidden",
    "headers": { "authorization": "Bearer hidden" },
    "body": "raw body"
  }
}
```

Queue event input request:

```json
{
  "adapter": "queue",
  "event": {
    "topic": "orders.created",
    "headers": { "x-trace-id": "hidden" },
    "body": "raw payload"
  }
}
```

The CLI adapter sends a newline-terminated input to the active scenario's
sandbox stdin and waits a bounded output window. The observation records a
redacted summary and raw-input hash, `result.status: "unknown"`, no raw input
or output, and either a delivery step linked to a uniquely matched static CLI
entry symbol or an explicit unlinked reason from decision
[0067](../design-decisions/0067-capture-static-linkage.md).

The HTTP adapter validates method, URL, header, and body bounds, requires
loopback targets to match the scenario's tcp/http readiness port, and requires
non-loopback targets to be listed in `sandbox.network_allowlist`. It sends
through the resolved sandbox endpoint and records only `METHOD /pathname`,
a canonical request hash, and the numeric response status as observed steps
that link to the uniquely matched static HTTP route symbol or carry explicit
unknowns when unmatched or ambiguous. Raw query strings, headers, request
bodies, response headers, and response bodies are never persisted.

The queue adapter validates topic, header, and body bounds, serializes one
canonical newline-delimited JSON envelope (`kind: "queue.event"`, `version: 1`)
to the sandbox worker's stdin, and records only `Event <topic>`, the canonical
input hash, `result.status: "unknown"`, delivery paired with a uniquely
matched static event-handler symbol or an explicit unlinked reason, worker
unknowns, and redaction markers for omitted headers and body. Raw events,
headers, and bodies are never persisted. External broker-native transports
remain target direction.

Capture session detail and promotion detail include `links` entries derived
from the bound snapshot: one per observation and linked static ref with entry
point IDs and labels, mapped component/subsystem IDs and labels, flow IDs,
lineage path IDs, and boundary crossing IDs. A linked step only claims static
entry-surface linkage; internal callable execution remains an explicit
unknown.

`GET /projects/:id/capture/overlay` returns the derived Map/Pipeline overlay
from valid, current, stopped local and promoted captures under decision
[0070](../design-decisions/0070-capture-trace-overlay.md). It returns session
summaries, linked entry points and static context IDs, unlinked captured
inputs, counts, and explicit unknowns; duplicate local/promoted sessions prefer
local evidence. `session` selects one stopped current session and returns 400
for malformed IDs or 404 for unknown/ineligible sessions. Overlay reads write
nothing.

They also include `findings` recomputed read-only from the bound snapshot and
stored observations under decision
[0068](../design-decisions/0068-runtime-reconciliation.md): deterministic
scenario/session-scoped `REV-004` (`runtime_unexpected_path`) entries for
observed inputs that match no static entry point. Decision
[0069](../design-decisions/0069-runtime-findings-review-query.md) exposes
current-snapshot runtime findings through
`GET /projects/:id/capture/findings` and read-only query/plugin tools. Findings are empty for
invalid/tampered sessions or unavailable snapshot indexes and are not persisted
in generated spec or capture artifacts. Runtime-derived paths and topics in
unlinked reasons are redacted before persistence.

Promotion request:

```json
{ "confirmed": true }
```

Promotion requires a stopped, valid local session, and an existing promoted
scenario directory is never overwritten. The response returns the promoted
session detail; replay stays read-only and never runs a live process.

Decisions [0052](../design-decisions/0052-interactive-runtime-capture.md),
[0057](../design-decisions/0057-runtime-capture-contracts.md),
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
and
[0061](../design-decisions/0061-http-capture-adapter.md)
define the sandbox, observation, authority, artifact, and HTTP adapter
contracts; decision
[0067](../design-decisions/0067-capture-static-linkage.md) defines entry-surface
static linkage and derived capture link context; decision
[0068](../design-decisions/0068-runtime-reconciliation.md) defines the first
scenario-scoped runtime reconciliation findings. Launch
requires a current analysis snapshot, runs only declared start scenarios
through the fail-closed OS-level backend, and applies one active session per
scenario plus bounded concurrency. Active session artifacts persist under
`.spec/runtime/<scenario>/<session>/` at launch, on every input, and at terminal
status. Unsupported policy fields and adapters fail closed. Promotion is
implemented; the dedicated observation-list route remains target direction;
capture writes only
runtime artifacts under `.spec/runtime/` and explicitly promoted scenarios under
`scenarios/`, never `spec/generated/`, source files, or `design/`.

## Snapshots

| Method | Endpoint                          | Purpose               |
| ------ | --------------------------------- | --------------------- |
| GET    | `/projects/:id/analysis`          | Snapshot history      |
| GET    | `/projects/:id/compare?from=&to=` | Compare two snapshots |
| GET    | `/snapshots/:id/compare/:other`   | Compare two snapshots |

Snapshot comparison endpoints from decision
[0074](../design-decisions/0074-workbench-snapshot-comparison-api.md) return
the full `SnapshotComparison`: elements, relationships, flows, findings
(including comparative `new`, `persisted`, `changed`, and resolved entries
with evidence deltas), boundary endpoints/crossings, lineage paths, entry
points, and coverage deltas. Missing `from` or `to` returns 400; unknown,
malformed, or cross-project snapshots return 404.

## AI

| Method | Endpoint                                 | Purpose                      |
| ------ | ---------------------------------------- | ---------------------------- |
| POST   | `/projects/:id/ask`                      | Ask about generated evidence |
| POST   | `/projects/:id/analyze/responsibilities` | Responsibility hypotheses    |
| POST   | `/projects/:id/analyze/architecture`     | Architecture hypotheses      |

AI responses include explanation, element IDs, file references, evidence class,
confidence, and validation status. Invalid references fail the request.

## Retired endpoints

The legacy `/api/graph`, `/api/context`, `/api/change`, `/api/impact`,
`/api/diff`, `/api/mapping`, `/api/architecture-graph`, `/api/repo-graph`,
`/api/check`, and proposal operation routes are retired.

## Errors

```json
{
  "error": {
    "code": "ANALYSIS-NOT-FOUND",
    "message": "analysis snapshot unavailable",
    "details": {}
  }
}
```

No stack traces, secrets, or absolute paths.

## Security

- localhost-only default; a non-loopback host refuses to start without at
  least one explicitly configured allowed origin;
- explicit allowed origins for non-local access; unconfigured origins are
  rejected for mutations;
- CSRF for mutation endpoints;
- repository root allowlist, with canonical (`realpath`) containment for
  registered roots, latest-snapshot source reads, and static assets, so
  symlink escapes outside the root are rejected;
- static analysis and workbench rendering are read-only and execute no code;
- runtime capture is an explicit human-confirmed, OS-level sandboxed step from
  decisions 0052, 0057, and 0058; local workbench routes accept CLI inputs and
  expose artifact-backed session listing/detail, while CLI, plugin, and agents
  remain read-only;
- SSE scoped to the requesting session.
