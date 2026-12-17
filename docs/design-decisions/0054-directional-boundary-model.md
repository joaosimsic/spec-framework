# 0054 — Directional boundary model contract

Status: accepted contract. Boundary endpoint and crossing records are
implemented in generated spec v6 and analysis IR v6; review and lineage read
surfaces are implemented from decisions
[0076](0076-boundary-lineage-read-surfaces.md)–
[0080](0080-map-boundary-lineage-evidence.md); Map-wide directional geometry
remains pending.
Defines the boundary model required by
[0051](0051-ai-generated-code-review-and-lineage.md). Amended by
[0055](0055-lineage-path-contract.md), [0056](0056-review-finding-contract.md),
and [0057](0057-runtime-capture-contracts.md).

## Context

Decision [0051](0051-ai-generated-code-review-and-lineage.md) makes source and
sink boundary roles directional and explicit. The current generated spec v5
carries conceptual `data_store` and `external_system` elements and
component-level data access, but it has no dedicated boundary contract:

- endpoint identity is mixed with internal architecture elements;
- reads and writes are not represented as directed crossings with owners;
- channel names can stand in for unresolved targets;
- evidence basis and unknown markers are not standardized across static and
  runtime evidence.

Implementation needs one deterministic record contract for boundary endpoints
and crossings before schema, lineage, review, or runtime capture work begins.

## Decision

### Separate boundary section

Boundary endpoints and crossings are a separate generated section named
`boundaries`. They are never conceptual architecture elements and never appear
in `architecture.components`, `architecture.interfaces`, `architecture.data_stores`,
or `architecture.external_systems`.

Source and sink are roles on crossings, not endpoint kinds. An endpoint that is
read and written carries both roles in aggregated views.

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
        "label": "SQLite database",
        "evidence": ["ENTRY-...", "EVD-..."],
        "confidence": "observed",
        "unknowns": []
      }
    ],
    "crossings": [
      {
        "id": "CROSS-...",
        "endpoint_id": "BND-...",
        "role": "source|sink",
        "direction": "in|out",
        "owner": {
          "component_id": "CMP-...",
          "symbol_id": "SYM-...",
          "interface_id": null
        },
        "operation": "read|write|send|receive|exec|return",
        "resolution": "resolved|unresolved|ambiguous",
        "basis": "static-inferred|observed",
        "evidence": ["SYM-...#anchor", "EVD-..."],
        "confidence": "observed",
        "unknowns": []
      }
    ]
  }
}
```

### Endpoints

- Endpoint kinds: `storage`, `network`, `platform`, `process`, `configuration`,
  `stream`, `unknown`.
- Channel names describe the transport or mechanism only. A channel never
  substitutes for a resolved target.
- Resolved targets use a canonical identity such as a normalized database and
  store key, URL host and path, filesystem path, environment variable name,
  queue name, or process command.
- Unresolved targets keep `status: unresolved` with reason `dynamic`,
  `unknown-source`, `ambiguous-target`, `not-observed`, or `redacted`. Ambiguous
  targets keep `status: ambiguous` and list candidates in evidence or unknowns.
- Generic channel records without an observed identity collapse into one
  endpoint per channel with kind `unknown`; never invent a service name.
- Secrets and raw payloads are never part of endpoint identity, labels, or
  evidence.

### Crossings

- A crossing is directed: `source` crosses `in` from endpoint to internal
  owner; `sink` crosses `out` from internal owner to endpoint.
- An owner is always an internal component and, when available, the owning
  symbol or callable. When the crossing passes an interface port, the
  interface ID is recorded alongside the component and symbol.
- `operation` records what the owner does at the boundary: `read`, `write`,
  `send`, `receive`, `exec`, or `return`.
- Crossings are evidence-bound. `basis` is `static-inferred` for analysis and
  `observed` for runtime capture. AI hypotheses never create, change, or
  confirm boundary endpoints or crossings.
- `confidence` uses the generated spec enum:
  `observed | inferred | ambiguous | unknown`.

### Identity

- `BND-` identities hash kind, channel, and canonical resolved identity, or
  kind, channel, reason, and the unresolved owner/expression fingerprint.
- `CROSS-` identities hash endpoint ID, role, owner component and symbol,
  operation, and normalized expression fingerprint.
- Identities never include line numbers, snapshot IDs, timestamps, or file
  paths that may move. Equivalent endpoints and crossings keep the same ID
  across snapshots unless ownership or resolution changes.

### Invariants

- Source and sink are boundary roles on endpoints and crossings, never internal
  components.
- Every crossing has direction, owner, operation, basis, evidence, and
  confidence.
- Unresolved and ambiguous endpoints and crossings remain visible; they are
  never dropped.
- Runtime observation overlays the same endpoints and crossings with
  `basis: observed`; it never turns a boundary into an internal component or
  claims completeness.
- Boundary records never carry raw source bodies or unredacted secrets.

## Consequences

Positive:

- Boundary evidence has one directed contract shared by static lineage, review
  findings, runtime capture, Map, Pipeline, query, and bundles.
- Stable endpoint and crossing identities make comparative snapshot views
  deterministic.
- Unresolved I/O stays explicit instead of collapsing into a channel name.

Negative:

- The generated spec requires a new versioned section and validation rules.
- Existing v5 conceptual data stores and relationships need mapping to the new
  endpoint and crossing records when implemented.
- Unresolved endpoints need careful deduplication to avoid noisy records.

## Rules

- Never place boundary endpoints or crossings in internal architecture
  collections.
- Never use a channel name as a resolved target.
- Never drop an unresolved, ambiguous, or redacted endpoint or crossing.
- Never let AI hypotheses create or alter boundary facts.
- Never emit raw source bodies, payloads, or secrets in boundary records.
