# 0057 — Runtime capture contracts

Status: accepted contracts. Capture session/observation records, runnable
scenario configuration (configuration version 2), `.spec/runtime/` and
`scenarios/` artifact storage with hash binding and hash chains, redaction
helpers, structural/reference validation, stale/tamper detection, and read-only
CLI/query inspection and replay are implemented. The fail-closed Linux
bubblewrap sandbox backend and human-only workbench launch authority are
implemented by decision
[0058](0058-linux-sandbox-backend-and-launch-authority.md). The CLI live input
adapter, active-session artifact persistence, and artifact-backed workbench
session routes are implemented by decision
[0059](0059-cli-capture-adapter-and-session-persistence.md), and network
allowlist enforcement and TCP/HTTP readiness are implemented by decision
[0060](0060-network-allowlist-and-readiness.md), and the HTTP request composer
is implemented by decision
[0061](0061-http-capture-adapter.md), and the workbench promotion action is
implemented by decision
[0062](0062-workbench-promotion-action.md), and read-only plugin capture tools
are implemented by decision
[0063](0063-read-only-plugin-capture-tools.md), and the Run surface is
implemented by decision
[0064](0064-workbench-run-surface.md), and the queue/event adapter is
implemented by decision
[0065](0065-queue-event-capture-adapter.md), and entry-surface observation
static linkage is implemented by decision
[0067](0067-capture-static-linkage.md), and the first runtime reconciliation
rule (`REV-004` unexpected entry-surface path) is implemented by decision
[0068](0068-runtime-reconciliation.md), with Review/query/plugin exposure and
local annotations implemented by decision
[0069](0069-runtime-findings-review-query.md), with the shared input-adapter
seam implemented by decision
[0091](0091-capture-input-adapter-seam.md). Broker-native queue transports,
internal callable-level linkage, static trace overlays, and remaining
static/runtime reconciliation remain target direction. Amends
[0052](0052-interactive-runtime-capture.md) by defining the sandbox boundary,
capture artifact storage and hash binding, observation schema, run
configuration, authority, and input-adapter contract. Amended by
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md), and
[0056](0056-review-finding-contract.md).

## Context

Decision [0052](0052-interactive-runtime-capture.md) accepted interactive
runtime capture as target direction and left the sandbox boundary, capture
artifact storage and hash binding, observation schema, run configuration,
authority, and input-adapter contract to follow-up definition. Implementation
cannot start without fixing these contracts.

## Decision

### Sandbox boundary

- Capture launches only a declared start command inside an OS-level sandbox.
- Sandbox policy is a contract field, independent of a specific backend:
  filesystem scope, network policy, environment allowlist, resource limits,
  and cleanup.
- No container runtime or daemon is required. The backend uses operating-system
  isolation primitives and must fail closed when unavailable. A plain child
  process with only a working directory and environment filter is not an
  acceptable sandbox fallback.
- Filesystem policy: the repository is readable or copied as configured;
  writable state lives in an ephemeral overlay, temporary directory, or
  sandbox-local database. Host files outside the declared scope are not
  mounted or writable.
- Network policy: deny by default; declared allowlist entries are explicit.
- Environment policy: only declared variable names pass into the sandbox.
  Values are resolved from the human launch environment and never persisted.
- Limits: CPU, memory, and wall-clock timeout are enforced. Cleanup stops the
  process tree and removes ephemeral state.
- Each session starts from fresh ephemeral state. Resetting session state means
  recreating the sandbox, not clearing selected files in a shared process.
- Initial capture supports sandboxed start only. Attaching to an already
  running host process is deferred because it escapes the sandbox boundary; it
  requires a later decision.

### Run configuration

Declared scenarios live in `spec-framework.json` under `runtime.scenarios` and
commit no secrets. The contract fields are:

```json
{
  "runtime": {
    "scenarios": [
      {
        "id": "SCN-...",
        "name": "checkout smoke",
        "kind": "start",
        "command": "bun",
        "args": ["run", "src/server.ts"],
        "cwd": ".",
        "env_allowlist": ["NODE_ENV", "PORT"],
        "readiness": {
          "kind": "tcp|http|log",
          "target": "http://127.0.0.1:3000/health",
          "timeout_ms": 30000
        },
        "stop": { "signal": "SIGTERM", "timeout_ms": 5000 },
        "adapters": ["http", "cli", "queue"],
        "sandbox": {
          "filesystem": "read-only|copy",
          "network_allowlist": [],
          "limits": { "cpu": 1, "memory_mb": 512, "timeout_ms": 300000 }
        }
      }
    ]
  }
}
```

Configuration version 2 implements this runnable scenario shape alongside LCOV
`coverage` scenarios; earlier configuration version 1 supported LCOV ingestion
only. The `kind` field reserves `attach` for the deferred contract; initial
scenarios use `start`, and `attach` is rejected by validation.

### Authority

- Capture launch is a human action in the workbench Run surface with explicit
  confirmation. The workbench enforces local-only binding, origin and CSRF
  checks, and a launch token that is not exposed to CLI, plugin, or agent
  callers.
- CLI `spec runtime` commands may read, validate, collect, and export capture
  artifacts and scenarios. They never launch a sandbox session.
- Plugin tools and agents are read-only over capture evidence. No launch,
  stop, or promotion tool is exposed to them.
- Launch limits apply even to the human path: one active session per scenario,
  a bounded number of concurrent sessions, and the scenario timeout. A later
  decision is required to grant launch authority to CLI or agents.

### Artifact storage and hash binding

Local working captures live under `.spec/runtime/`:

```text
.spec/runtime/<scenario-id>/<session-id>/
  manifest.json
  session.json
  observations.ndjson
```

Promoted replayable scenarios are committed under a tracked directory:

```text
scenarios/<scenario-id>/
  scenario.json
  manifest.json
  observations.ndjson
```

- Promotion is an explicit human action in the workbench that copies redacted
  evidence into `scenarios/` ready to commit.
- `manifest.json` records commit, snapshot ID, analyzer version, scenario ID,
  session ID, schema version, artifact hashes, and the session hash chain over
  sequential observations.
- Captured binding is immutable provenance. Replay validates artifact and
  observation hashes without a live process. Current-snapshot staleness is
  computed at read time separately from fixture integrity.
- Stale or tampered artifacts are rejected and remain visible as stale. Local
  captures are deleted explicitly; promoted scenarios follow repository review
  and git history.
- Capture writes only `.spec/runtime/` and `scenarios/` through explicit
  promotion. It never writes `spec/generated/`, source files, or `design/`.

### Observation schema

A session groups sequential inputs that share sandbox state. An observation
records one step:

```json
{
  "sessions": [
    {
      "id": "CAP-...",
      "scenario_id": "SCN-...",
      "binding": {
        "commit": "a1b2c3d",
        "snapshot_id": "SNAP-...",
        "analyzer_version": "1",
        "scenario_hash": "sha256:...",
        "session_hash": "sha256:..."
      },
      "status": "active|completed|stopped|failed",
      "observations": ["OBS-..."]
    }
  ],
  "observations": [
    {
      "id": "OBS-...",
      "session_id": "CAP-...",
      "sequence": 1,
      "basis": "observed",
      "input": {
        "adapter": "http|cli|queue",
        "summary": "POST /checkout",
        "hash": "sha256:..."
      },
      "steps": [
        {
          "kind": "call|branch|state|data_access|sink_crossing|result|error|unknown",
          "ref": "SYM-...|CROSS-...|FLOW-...|null",
          "linked": true,
          "summary": "validateCart()",
          "unknown_reason": null,
          "timing_ms": 4
        }
      ],
      "result": { "status": "ok|error|unknown", "summary": "201 Created" },
      "unknowns": [],
      "redactions": ["authorization", "request-body"]
    }
  ]
}
```

- Observations link to static symbol, component, flow, and boundary crossing
  identities. When no static identity links, `ref` is `null`, `linked` is
  `false`, and `unknown_reason` is explicit.
- Timestamps are metadata only and never part of identity. `CAP-` and `OBS-`
  identities derive from scenario, session, sequence, and input hash.
- Redaction happens at capture before persistence or AI delivery. Headers,
  bodies, environment values, and sink payloads are replaced by summaries,
  hashes, or redaction markers. Raw values remain only in sandbox memory.
- Every observation is scenario-scoped evidence. Unobserved behavior remains
  inferred or unknown.

### Input-adapter contract

All capture inputs implement one contract over the session and observation
records:

- open a session for a declared scenario inside a fresh sandbox;
- send one input and emit one observation record;
- close or stop the session, clean up the sandbox, and finalize the manifest.

The HTTP request composer, CLI command runner, and queue/event injector are the
reference adapters. A deferred proxied-UI adapter implements the same contract
without changing graph, lineage, review, or observation schema. The shared
contract and default registry behind this seam are implemented by decision
[0091](0091-capture-input-adapter-seam.md); the proxied-UI adapter itself
remains deferred.

### Replay and reconciliation

- A promoted scenario replays stored redacted observations by validating and
  rendering the fixture without executing a live process; it does not re-run
  the repository.
- Runtime evidence overlays statically inferred architecture, flows, and
  lineage with `basis: observed`. Divergence findings follow
  [0056](0056-review-finding-contract.md) with scenario and session scope:
  dead behavior, unexpected runtime path, and resolved unknown.
- Unobserved behavior stays inferred or unknown. Capture never grants approval.

## Consequences

Positive:

- Capture can be implemented without a container runtime dependency.
- Sessions are explicitly human-controlled and bounded against runaway launch
  loops.
- Promoted scenarios are reviewable, committed, hash-verifiable, and replay
  without live execution.
- Redaction and authority boundaries are fixed before execution code exists.

Negative:

- OS-level sandbox support is platform-dependent; unsupported platforms fail
  closed until a backend exists.
- Host-process attach remains unavailable.
- Committed replay fixtures require human review for redaction before commit.

## Rules

- Never execute repository code during static analysis or workbench rendering.
- Never require a container runtime for capture.
- Never fall back to an unsandboxed child process.
- Never attach capture to an already-running host process without a later
  decision.
- Never expose capture launch to CLI, plugin, or agent callers.
- Never persist unredacted secrets, headers, bodies, environment values, or
  sink payloads.
- Never replay a promoted scenario by executing a live process.
- Never write `spec/generated/`, source files, or `design/` from capture.
- Never present observed evidence as complete runtime behavior or approval.
