# Analysis schemas

All generated artifacts carry a `version`. Incompatible versions fail closed.

Status: version 8 is implemented for behavior-derived architecture with
relationship code evidence, complete behavior contracts, behavior outlines,
type/value definitions, branch-aware flow paths, directional boundary
endpoints and crossings, branch-aware source → processing/state → sink lineage
paths, and review finding records with comparative snapshot fields. Older
versions fail closed; stored generated specs with a stale version or invalid
structure are detected and never served, and the workbench requires version 8.
Snapshot schema version 3 and analysis export version 6 carry the current
shared record model. Runtime capture
artifacts are separate version 1 artifacts implemented from decision
[0057](../design-decisions/0057-runtime-capture-contracts.md); fail-closed
Linux sandbox launch is implemented from decision
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
the CLI live capture adapter with session artifact persistence is implemented
from decision
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
the HTTP request composer is implemented from decision
[0061](../design-decisions/0061-http-capture-adapter.md), and the queue/event
adapter over sandbox stdin is implemented from decision
[0065](../design-decisions/0065-queue-event-capture-adapter.md); the shared
input-adapter contract and default registry are implemented from decision
[0091](../design-decisions/0091-capture-input-adapter-seam.md), while the
deferred proxied-UI adapter and broker-native queue transports remain
target direction.

## Input configuration

Path: `spec-framework.json`.

```json
{
  "version": 2,
  "project": { "name": "my-project" },
  "analysis": {
    "roots": ["."],
    "exclude": ["dist", "coverage"],
    "entry_points": { "include": [], "exclude": [] },
    "flow_analysis": true
  },
  "diagnostics": {
    "ARC-002": { "threshold": 12 },
    "ARC-003": { "threshold": 12 },
    "ARC-004": { "max_symbols": 40, "max_lines": 800 },
    "ARC-008": {
      "boundaries": [{ "from": "src/adapters/**", "forbid": ["src/workbench/**"] }]
    },
    "REV-006": {
      "forbid": [{ "component": "Orders", "channel": "database", "role": "sink" }]
    },
    "REV-007": {
      "forbid": [{ "source_channel": "environment", "sink_channel": "http" }]
    }
  },
  "checks": [],
  "ai": { "provider": "local" }
}
```

Inputs live outside `spec/`. No secrets in committed configuration.
Configuration version 2 adds runnable capture scenarios under `runtime.scenarios`
alongside LCOV `coverage` scenarios. Capture scenarios are `kind: "start"`
entries with `name`, `command`, `args`, `cwd`, `env_allowlist`, `readiness`,
`stop`, `adapters`, and `sandbox` policy fields from decision 0057. `attach` is
reserved and rejected until a later decision defines it. `cwd` is a safe
relative path; environment allowlists contain variable names only.

## Generated spec artifact

Path: `spec/generated/spec.gen.json`.

```json
{
  "version": 8,
  "snapshot": {
    "id": "SNAP-...",
    "project_id": "PROJ-...",
    "commit": "a1b2c3d",
    "dirty": false,
    "analyzer_version": "1",
    "schema_version": 3
  },
  "project": {
    "id": "PROJ-...",
    "name": "my-project",
    "root": ".",
    "language": "typescript"
  },
  "architecture": {
    "system": {},
    "subsystems": [],
    "components": [],
    "interfaces": [],
    "data_stores": [],
    "external_systems": [],
    "relationships": [],
    "coverage": {}
  },
  "boundaries": {
    "endpoints": [],
    "crossings": []
  },
  "lineage": {
    "nodes": [],
    "paths": []
  },
  "implementation": {
    "files": [],
    "symbols": []
  },
  "mappings": [],
  "requirements": [],
  "behaviors": [],
  "contracts": [],
  "verification": [],
  "flows": [],
  "findings": [],
  "evidence": [],
  "unknowns": []
}
```

Rules:

- generated output is sorted and serialized by the canonical JSON writer;
  boundaries, lineage paths, and findings are ordered by identity, nested
  evidence and unknown lists are sorted, and the same record order is used by
  the spec writer, repository, audit bundle, and query surfaces;
- confidence, boundary basis, finding family, and flow evidence values
  validate against the canonical vocabularies and normalize to the four
  evidence labels from decision
  [0082](../design-decisions/0082-evidence-labels.md): `observed`,
  `static-inferred`, `unknown`, and `ai-hypothesis`. Unknown records carry
  confidence `unknown` and collect explicit unknown markers across spec
  records;
- no absolute paths;
- conceptual elements contain no file or directory nodes;
- implementation elements contain no conceptual labels;
- mappings are explicit and evidence-bound;
- no status is `approved`.

## Conceptual element

```json
{
  "id": "CMP-...",
  "type": "component",
  "label": "Config endpoint",
  "summary": "Handles configuration read and update behavior.",
  "confidence": "observed",
  "status": "observed",
  "provenance": "analysis:anchor",
  "evidence": ["ENTRY-http-GET-/config"],
  "entry_points": ["ENTRY-http-GET-/config"],
  "public_surface": [],
  "data_access": [],
  "tests": [],
  "unknowns": []
}
```

## Mapping

```json
{
  "id": "MAP-...",
  "conceptual_id": "CMP-...",
  "implementation_id": "FILE-src/config.ts",
  "confidence": "observed",
  "provenance": "analysis:behavior-reachability",
  "evidence": ["ENTRY-http-GET-/config"]
}
```

## Detailed analysis artifact

Path: `spec/generated/analysis.gen.json`.

Contains the IR details (export version 6):

- files and hashes;
- modules, symbols, and references;
- imports, calls, inheritance, and data access;
- entry points;
- flows and steps;
- behavior contracts, control-flow nodes, normalized expressions, and anchors;
- an independent callable census, including anonymous callbacks and
  production/test/fixture scope;
- findings and evidence;
- directional boundaries, lineage nodes and paths, and review findings with
  deterministic record and evidence ordering;
- coverage.

The analysis export applies the same canonical ordering and key-sorted JSON
serialization to its records as the generated spec writer.

## Flow

```json
{
  "id": "FLOW-ENTRY-cli-bin/spec.ts",
  "entry_point_id": "ENTRY-cli-bin/spec.ts",
  "steps": [],
  "sources": [],
  "sinks": [],
  "returns": [],
  "errors": [],
  "evidence": "static",
  "confidence": "inferred",
  "unknowns": [],
  "limits_reached": []
}
```

## Runtime capture artifacts (implemented records; capture partial)

Decisions [0052](../design-decisions/0052-interactive-runtime-capture.md) and
[0057](../design-decisions/0057-runtime-capture-contracts.md) define separate
runtime capture artifacts, implemented as version 1 records outside the static
spec. A session groups sequential inputs that share state, and observations
record inputs, calls, branches, state changes, data access, sink crossings,
results, errors, and unresolved steps linked to static symbols and flows.

Local captures live under `.spec/runtime/<scenario-id>/<session-id>/` with
`manifest.json`, `session.json`, and `observations.ndjson`. Promoted replay
fixtures live under `scenarios/<scenario-id>/` with `scenario.json`,
`manifest.json`, and `observations.ndjson`. `scenario.json` carries the
redacted scenario definition and captured session record. Capture writes only
these locations, never `spec/generated/`, source files, or `design/`.

```json
{
  "version": 1,
  "sessions": [
    {
      "id": "CAP-...",
      "scenario_id": "SCN-...",
      "binding": {
        "commit": "a1b2c3d",
        "snapshot_id": "SNAP-...",
        "analyzer_version": "2",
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

Rules:

- `CAP-` identities derive from scenario, session seed, and session scope;
  `OBS-` identities derive from scenario, session, sequence, and input hash.
  Timestamps are metadata only and never identity material;
- linked steps carry a static identity and no `unknown_reason`; unlinked steps
  carry `ref: null` and an explicit `unknown_reason`;
- observation records reject unknown fields so raw headers, bodies, environment
  values, and sink payloads cannot be persisted; redaction helpers replace them
  with summaries, hashes, or markers before persistence;
- manifests record commit, snapshot ID, analyzer version, scenario ID, session
  ID, schema version, exact artifact hashes, and the sequential observation hash
  chain; `session_hash` binds the chain;
- local and promoted capture artifacts serialize session/scenario records,
  observations in sequence order, artifact hashes, and hash-chain entries in
  canonical order with key-sorted JSON, so repeated serialization of the same
  records is byte-identical;
- artifact integrity (hashes and chain) is validated separately from
  current-snapshot staleness; tampered or missing artifacts are rejected and
  remain visible in catalog/query listings with explicit reasons;
- promotion copies validated redacted local evidence into `scenarios/`;
  replay validates stored hashes and renders the fixture without executing a
  live process;
- read-only CLI, query, and plugin surfaces expose captures, sessions, and
  observations;
  the Linux bubblewrap sandbox runner and loopback-only workbench launch
  authority from decision
  [0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
  launch declared start scenarios fail-closed with log, TCP, or HTTP readiness,
  read-only or ephemeral copy filesystem, deny-by-default network with
  allowlisted TCP endpoints, environment allowlist, resource limits, and
  cleanup. Decision
  [0060](../design-decisions/0060-network-allowlist-and-readiness.md) implements
  the pasta/nftables network broker for allowlisted endpoints and TCP/HTTP
  readiness, failing closed when the broker tools are unavailable. Decision
  [0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md)
  adds the CLI live input adapter, active-session artifact updates, terminal
  status finalization, redacted input/output observations, and artifact-backed
  workbench session list/detail routes. Decision
  [0061](../design-decisions/0061-http-capture-adapter.md) adds the HTTP request
  composer with allowlist/loopback target checks, resolved-endpoint transport,
  status-only observations, and request/response redaction. Decision
  [0065](../design-decisions/0065-queue-event-capture-adapter.md) adds the
  queue/event adapter with canonical newline-delimited JSON envelopes on
  sandbox stdin, topic/header/body validation, and capture-time redaction;
  broker-native queue transports, deeper internal trace overlays, and remaining
  reconciliation remain target direction; entry-surface observation static
  linkage is implemented by decision
  [0067](../design-decisions/0067-capture-static-linkage.md), with linked steps
  using the matched entry-point node symbol and a scope unknown that internal
  callable execution was not observed. Decision
  [0068](../design-decisions/0068-runtime-reconciliation.md) implements
  `REV-004` unexpected-entry-surface findings recomputed read-only on session
  detail; decision
  [0069](../design-decisions/0069-runtime-findings-review-query.md) reuses the
  same read-only catalog for Review, query, and plugin surfaces with local
  annotations, and decision
  [0070](../design-decisions/0070-capture-trace-overlay.md) derives the
  Map/Pipeline entry-surface overlay from the same stopped current captures.
  They are not written into generated spec or capture artifacts.

## Directional boundaries (implemented since v6)

Generated spec carries the boundary contract from decision
[0054](../design-decisions/0054-directional-boundary-model.md):

```json
{
  "boundaries": {
    "endpoints": [
      {
        "id": "BND-...",
        "kind": "storage|network|platform|process|configuration|stream|unknown",
        "channel": "database|filesystem|http|https|environment|queue|cli|stdin|stdout|stderr|process|library|unknown",
        "target": {
          "status": "resolved|unresolved|ambiguous",
          "identity": "sqlite:app.db",
          "reason": null
        },
        "roles": ["source", "sink"],
        "label": "SQLite database app.db",
        "evidence": ["EVD-..."],
        "confidence": "inferred",
        "unknowns": []
      }
    ],
    "crossings": [
      {
        "id": "CROSS-...",
        "endpoint_id": "BND-...",
        "role": "source|sink",
        "direction": "in|out",
        "owner": { "component_id": "CMP-...", "symbol_id": "SYM-...", "interface_id": null },
        "operation": "read|write|send|receive|exec|return",
        "resolution": "resolved|unresolved|ambiguous",
        "basis": "static-inferred|observed",
        "evidence": ["EVD-..."],
        "confidence": "inferred",
        "unknowns": []
      }
    ]
  }
}
```

Rules:

- source and sink are roles on crossings, never internal components;
- a channel or store may appear as both source and sink role;
- crossings name a resolved target or an explicit unresolved/ambiguous marker,
  never a raw secret or multiline expression;
- `BND-` and `CROSS-` identities exclude line numbers, snapshots, timestamps,
  and moving file paths;
- static analysis marks crossings `basis: static-inferred`; runtime capture may
  overlay `basis: observed` on the same records;
- legacy conceptual `data_store` and `external_system` elements remain in v8
  for existing architecture surfaces pending migration to the boundary model.

## Source-system-sink lineage (implemented in v7)

Generated spec carries `lineage.nodes` and `lineage.paths` over the boundary
crossings from decision
[0055](../design-decisions/0055-lineage-path-contract.md):

```json
{
  "lineage": {
    "nodes": [
      {
        "id": "LN-...",
        "kind": "endpoint|crossing|callable|condition|loop|state|unknown",
        "ref": "BND-...|CROSS-...|SYM-...|BEH-...|ENTRY-...|null",
        "label": "Read config from environment",
        "evidence": ["EVD-..."],
        "confidence": "inferred",
        "unknowns": []
      }
    ],
    "paths": [
      {
        "id": "LIN-...",
        "entry_point_id": "ENTRY-...",
        "source_crossing_id": "CROSS-...",
        "sink_crossing_id": "CROSS-...",
        "status": "complete|unresolved|truncated",
        "steps": [
          {
            "node_id": "LN-...",
            "branch": { "condition": null, "case": null, "edge": null },
            "state": { "operation": "declare", "target": "config", "ref": "SYM-..." }
          }
        ],
        "unknowns": [
          {
            "kind": "unresolved-call|unresolved-target|unresolved-branch|cutoff-limit",
            "node_id": "LN-...",
            "detail": "dynamic module resolution"
          }
        ],
        "evidence": ["CROSS-...", "BEH-..."],
        "confidence": "inferred"
      }
    ]
  }
}
```

Rules:

- lineage paths are deterministic and branch-aware with configurable scale
  limits under `analysis.lineage` from decision
  [0089](../design-decisions/0089-lineage-scale-limits-and-process-guard.md);
  unresolved calls, branches, and targets are explicit unknowns, and every limit
  cutoff is also an explicit `cutoff-limit` unknown on a truncated path;
- paths start at source crossings and end at sink crossings or explicit
  unknowns, and reverse queries walk the same graph without duplicated reverse
  paths;
- `complete` paths reach a sink with no unknowns; paths without a sink and
  `truncated` paths carry explicit unknowns;
- `LN-` and `LIN-` identities exclude line numbers, snapshots, timestamps, and
  moving file paths;
- cycle detection and repeated-state deduplication terminate traversal and
  record the cycle explicitly;
- state steps record variable or store identity and operation, never raw
  values or secrets;
- static analysis emits `inferred` confidence; the entry-surface runtime
  observation overlay is implemented on the same graph from decision
  [0070](../design-decisions/0070-capture-trace-overlay.md); deeper internal
  overlays remain target direction from decision
  [0057](../design-decisions/0057-runtime-capture-contracts.md).

## Finding (implemented in v8)

Generated spec v8 carries review findings from decision
[0056](../design-decisions/0056-review-finding-contract.md):

```json
{
  "id": "FIND-ARC-001-<scope-hash>",
  "rule_id": "ARC-001",
  "category": "logic_inefficiency",
  "family": "deterministic",
  "title": "Circular dependency detected",
  "severity": "warning",
  "scope": {
    "entry_point_id": null,
    "component_id": null,
    "symbol_id": null,
    "lineage_path_id": null,
    "scenario_id": null,
    "session_id": null
  },
  "affected_ids": ["CMP-..."],
  "evidence": [
    {
      "ref": "REL-...",
      "anchor": { "file": "src/orders/index.ts", "line": 12 },
      "note": "edge CMP-A -> CMP-B"
    }
  ],
  "explanation": "The two modules depend on each other.",
  "recommendation": "Investigate whether a shared interface or domain abstraction would clarify ownership.",
  "confidence": "inferred",
  "unknowns": [],
  "comparative": null
}
```

Rules:

- families are `deterministic` or `ai_hypothesis`;
- deterministic findings use `FIND-<rule-id>-<scope-hash>` hashing rule,
  category, scope identities, and affected identities without snapshot IDs,
  line numbers, or timestamps;
- AI hypotheses use `HYP-` identities, include provider, model, prompt version,
  and input hashes, and never share deterministic identity space;
- confidence uses `observed | inferred | ambiguous | unknown`; numeric scores
  are invalid;
- every finding cites existing generated IDs or stable relative source anchors;
- runtime findings must carry both scenario and session scope;
- human status and annotations are local review metadata, not generated finding
  fields, and survive re-analysis;
- comparative finding fields record `new`, `persisted`, `changed`, or
  `resolved` plus evidence deltas; resolved findings appear only in the
  comparative view;
- findings are never approval records.

## Snapshot summary

```json
{
  "id": "SNAP-...",
  "project_id": "PROJ-...",
  "commit": "a1b2c3d",
  "analyzer_version": "1",
  "rule_version": "1",
  "node_count": 0,
  "edge_count": 0,
  "flow_count": 0,
  "finding_count": 0,
  "created_at": "2026-11-13T00:00:00Z"
}
```

`created_at` is metadata only.

## Versioning

- Version 1: directory-based architecture mixed with implementation.
- Version 2: behavior-derived conceptual architecture plus implementation
  mappings.
- Version 5: complete behavior contracts, behavior outlines, type/value
  definitions, and branch-aware flow paths.
- Version 6: directional source-system-sink boundary endpoints and crossings
  from decisions
  [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and
  [0054](../design-decisions/0054-directional-boundary-model.md).
- Version 7: branch-aware lineage nodes and paths from decisions 0051 and
  [0055](../design-decisions/0055-lineage-path-contract.md).
- Version 8: review finding records, enum confidence, family separation, and
  comparative snapshot fields from decision
  [0056](../design-decisions/0056-review-finding-contract.md).
- Snapshot schema version 3 and analysis export version 6 capture the current
  shared boundary, lineage, finding, and runtime-goal record model; generated
  spec and runtime capture artifacts remain version 8 and version 1.
- Stored generated specs with an unsupported version are reported as stale and
  invalid stored specs as invalid; neither is rendered or served.
- Runtime capture session/observation artifacts are version 1 records from
  decisions [0052](../design-decisions/0052-interactive-runtime-capture.md) and
  [0057](../design-decisions/0057-runtime-capture-contracts.md), stored
  separately from the generated spec.
- Readers reject unknown major versions.
- Workbench refuses to render incompatible snapshots.
