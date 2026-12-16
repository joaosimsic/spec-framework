# Architecture intelligence API

Status: implemented for the current endpoints. Source-system-sink lineage,
review-finding endpoints, and runtime capture endpoints are target direction
from decisions
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and
[0052](../design-decisions/0052-interactive-runtime-capture.md) and are not yet
implemented.

Base path: `/api/v1`.

The API is local-only by default. It follows the localhost, origin, and CSRF
rules for mutation endpoints. Analysis and query endpoints are read-only over
generated output. Target runtime-capture routes are explicit mutating,
local-only human actions under decision 0052.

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

## Target review endpoints (0051, not yet implemented)

| Method | Endpoint                        | Purpose                                          |
| ------ | ------------------------------- | ------------------------------------------------ |
| GET    | `/projects/:id/sources`         | Directional source boundary catalog              |
| GET    | `/projects/:id/sinks`           | Directional sink boundary catalog                |
| GET    | `/projects/:id/lineage`         | Bounded source → processing → sink lineage paths |
| GET    | `/lineage/:id`                  | Lineage path detail and unknowns                 |
| GET    | `/projects/:id/review-findings` | Evidence-bound quality review findings           |

These endpoints must preserve direction, evidence, confidence, and explicit
unknowns, and must never expose secrets or raw source bodies.

## Findings

| Method | Endpoint                 | Purpose                     |
| ------ | ------------------------ | --------------------------- |
| GET    | `/projects/:id/findings` | List findings               |
| GET    | `/findings/:id`          | Finding detail and evidence |
| PATCH  | `/findings/:id`          | Local status and annotation |

Patch request:

```json
{
  "status": "needs_investigation",
  "annotation": "Static dispatch obscures the call target."
}
```

Patch writes local review metadata only. It never edits generated artifacts.

## Runtime capture launch endpoints (0058 implemented; capture inputs target)

These routes exist only on a loopback-bound workbench and require the normal
same-origin, CSRF, and JSON checks. CLI, plugin, and agent callers have no
launch route. All launch routes accept a JSON body with `confirmed: true`.

| Method | Endpoint                             | Purpose                                                             |
| ------ | ------------------------------------ | ------------------------------------------------------------------- |
| POST   | `/projects/:id/capture/launch-token` | Issue a one-time scenario-scoped launch token with a short expiry   |
| POST   | `/projects/:id/capture/sessions`     | Consume the token and launch a declared start scenario in a sandbox |
| POST   | `/capture/sessions/:id/stop`         | Stop and clean up an active sandbox session                         |
| GET    | `/projects/:id/capture/sessions`     | Target: list captured sessions from artifacts                       |
| GET    | `/capture/sessions/:id`              | Target: session detail and observations                             |
| POST   | `/capture/sessions/:id/inputs`       | Target: send a console input and record an observation              |
| POST   | `/capture/sessions/:id/promote`      | Target: promote the session to a replayable scenario                |
| GET    | `/projects/:id/capture/observations` | Target: list captured observations                                  |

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

Decisions [0052](../design-decisions/0052-interactive-runtime-capture.md),
[0057](../design-decisions/0057-runtime-capture-contracts.md), and
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
define the sandbox, observation, authority, and artifact contracts. Launch runs
only declared start scenarios through the fail-closed OS-level backend; one
active session per scenario and bounded concurrency apply. Unsupported policy
fields fail closed. Capture inputs, observation persistence, promotion, and
artifact-backed session listing remain target direction; capture writes only
runtime artifacts under `.spec/runtime/` and explicitly promoted scenarios under
`scenarios/`, never `spec/generated/`, source files, or `design/`.

## Snapshots

| Method | Endpoint                          | Purpose               |
| ------ | --------------------------------- | --------------------- |
| GET    | `/projects/:id/snapshots`         | Snapshot history      |
| GET    | `/projects/:id/compare?from=&to=` | Compare two snapshots |
| GET    | `/snapshots/:id/compare/:other`   | Compare two snapshots |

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

- localhost-only default;
- explicit allowed origins for non-local access;
- CSRF for mutation endpoints;
- repository root allowlist;
- static analysis and workbench rendering are read-only and execute no code;
- target direction: runtime capture is an explicit human-confirmed, OS-level
  sandboxed step from decisions 0052 and 0057; CLI, plugin, and agents are
  read-only;
- SSE scoped to the requesting session.
