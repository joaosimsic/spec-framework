# Generated spec model

Status: version 8 implemented with behavior-derived conceptual architecture,
relationship code evidence, complete B2 behavior contracts, type/value
definitions, source-free comprehension surfaces, directional boundary
endpoints and crossings from decisions
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and
[0054](../design-decisions/0054-directional-boundary-model.md), branch-aware
lineage paths from decision
[0055](../design-decisions/0055-lineage-path-contract.md), and review finding
records with comparative snapshots from decision
[0056](../design-decisions/0056-review-finding-contract.md). Runtime capture
records and fail-closed Linux sandbox launch with human-only workbench authority
are separate artifacts from decisions
[0057](../design-decisions/0057-runtime-capture-contracts.md),
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
network allowlists and TCP/HTTP readiness from decision
[0060](../design-decisions/0060-network-allowlist-and-readiness.md), and the
HTTP request composer from decision
[0061](../design-decisions/0061-http-capture-adapter.md), and the Run surface
from decision
[0064](../design-decisions/0064-workbench-run-surface.md), and the queue/event
adapter from decision
[0065](../design-decisions/0065-queue-event-capture-adapter.md), the shared
input-adapter seam from decision
[0091](../design-decisions/0091-capture-input-adapter-seam.md), and
entry-surface static linkage from decision
[0067](../design-decisions/0067-capture-static-linkage.md); the CLI, HTTP, and
queue/event adapters, network broker/readiness, artifact-backed session routes,
Run surface, and entry-surface static linkage are implemented while
broker-native queue transports, internal callable linkage, and deeper internal
static trace overlays remain target direction (the entry-surface overlay is
implemented from decision [0070](../design-decisions/0070-capture-trace-overlay.md)).

The generated spec is one deterministic artifact produced from one analysis
snapshot.

Canonical path:

```text
spec/generated/spec.gen.json
```

The canonical writer applies `GeneratedSpecOrder` and key-sorted JSON
serialization before writing, storing, and exporting specs so the same records
produce identical bytes regardless of input order.

## Version 8 shape

```json
{
  "version": 8,
  "snapshot": {},
  "project": {},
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
  "hypotheses": [],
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

## Conceptual architecture

Only behavior-derived elements appear here:

- system;
- subsystem;
- component;
- interface;
- data store;
- external system.

Files and directories are not conceptual elements.

Every conceptual element contains:

```json
{
  "id": "CMP-...",
  "type": "component",
  "label": "Config endpoint",
  "label_role": "HTTP",
  "label_anchor": "/config",
  "label_evidence": ["http:/config"],
  "summary": "Registers 2 routes under /config.",
  "confidence": "observed",
  "status": "observed",
  "provenance": "analysis:anchor",
  "evidence": ["ENTRY-http-GET-/config"],
  "entry_points": [],
  "public_surface": [],
  "data_access": [],
  "tests": [],
  "unknowns": []
}
```

## Implementation

Implementation contains source identities:

```json
{
  "files": [{ "id": "FILE-src/config.ts", "path": "src/config.ts" }],
  "symbols": [{ "id": "SYM-src/config.ts#loadConfig", "file_id": "FILE-src/config.ts" }]
}
```

Implementation records never carry conceptual labels.

## Mappings

Mappings join conceptual elements to implementation:

```json
{
  "conceptual_id": "CMP-...",
  "implementation_id": "FILE-src/config.ts",
  "confidence": "observed",
  "evidence": ["ENTRY-http-GET-/config"],
  "provenance": "analysis:behavior-reachability"
}
```

A component can map to many files. A file can map to more than one component,
but the primary owner should be explicit and ambiguous mappings must be marked.

## Identity

| Prefix   | Kind                  | Stable key                                                  |
| -------- | --------------------- | ----------------------------------------------------------- |
| `SYS-`   | system                | project                                                     |
| `SUB-`   | subsystem             | behavior family                                             |
| `CMP-`   | component             | sorted anchor keys                                          |
| `IFACE-` | interface             | entry kind and stable key                                   |
| `DATA-`  | data store            | channel and stable target                                   |
| `EXT-`   | external system       | package or service                                          |
| `FILE-`  | implementation file   | repository-relative path                                    |
| `SYM-`   | implementation symbol | file and qualified name                                     |
| `MAP-`   | mapping               | conceptual and implementation identity                      |
| `REQ-`   | observed behavior     | evidence key                                                |
| `BEH-`   | behavior contract     | file and qualified callable                                 |
| `CON-`   | observed contract     | surface key                                                 |
| `VER-`   | verification record   | check or test key                                           |
| `FLOW-`  | flow                  | entry point                                                 |
| `FIND-`  | deterministic finding | rule, category, scope, and affected IDs                     |
| `EVD-`   | evidence              | input hashes and tool identity                              |
| `HYP-`   | AI hypothesis         | scope/affected IDs or conceptual element and model identity |

Conceptual IDs do not depend on directory paths.

## Status

Conceptual records use:

- `observed`: supported by entry points, public surfaces, or direct behavior;
- `inferred`: derived from call/import reachability or clustering;
- `ambiguous`: multiple plausible owners or clusters;
- `unknown`: insufficient evidence.

There is no approval lifecycle. Generated output is evidence, not normative
intent.

## Evidence labels

Decision [0082](../design-decisions/0082-evidence-labels.md) normalizes existing
generated fields into four canonical evidence labels without adding stored
fields to generated spec version 8:

- `observed`: confidence `observed`, `basis: observed` crossings, runtime
  observation evidence, and observed test/verification evidence;
- `static-inferred`: confidence `inferred` or `ambiguous`, `basis:
static-inferred` crossings, and static flows unless confidence is unknown;
- `unknown`: confidence `unknown`, unresolved flow evidence, unknown records,
  and invalid or missing labels (fail closed);
- `ai-hypothesis`: finding family `ai_hypothesis`, AI hypotheses, and
  AI-inferred flow evidence.

AI hypotheses always use the `ai-hypothesis` label even when their confidence is
observed or unknown; they never collapse into a deterministic label. Generated
record validation checks canonical confidence, family, basis, and flow evidence
values. Unknown records collect explicit unknown markers from findings, flows,
elements, requirements, behaviors, boundaries, lineage, and hypotheses with
confidence `unknown`. Counts over all evidence-bearing records are derived once
from the spec and reused by query `evidence-labels`, packet
`evidence-labels.json` and its `Evidence Labels` section, the workbench
`/evidence-labels` route and Review summary, and the audit bundle
`evidence-labels.json`. The four counts always sum to the total.

## Relationships

Conceptual relationships:

| Relation           | Meaning                           |
| ------------------ | --------------------------------- |
| `calls`            | Cross-component call              |
| `exposes`          | Component exposes an interface    |
| `implements`       | Component implements an interface |
| `imports`          | Cross-component import            |
| `inherits`         | Cross-component inheritance       |
| `reads` / `writes` | Component data access             |
| `references`       | Symbol reference                  |
| `uses_external`    | Component uses an external system |

Implementation relationships remain imports, calls, references, inheritance,
data access, and containment.

## AI hypotheses

AI output is optional and stored separately. It never changes labels, identity,
summaries, status, or conceptual relationships.

```json
{
  "id": "HYP-...",
  "conceptual_id": "CMP-...",
  "text": "AI responsibility hypothesis.",
  "evidence": [{ "element_id": "SYM-...", "file_path": "src/config.ts", "line": 4 }],
  "confidence": 0.5,
  "provider": "local",
  "model": "model-id",
  "prompt_version": "1",
  "input_hashes": [],
  "status": "valid"
}
```

## Findings

Findings are deterministic rules or AI hypotheses from decision
[0056](../design-decisions/0056-review-finding-contract.md). Confidence uses
the enum `observed | inferred | ambiguous | unknown`; numeric confidence is
invalid. AI hypotheses use `HYP-` identities, carry provider, model, prompt
version, and input hashes, and never share the deterministic `FIND-` identity
space. Human confirm/reject/dismiss/needs-investigation annotations are local
review metadata, not generated finding fields.

```json
{
  "id": "HYP-<scope-hash>",
  "rule_id": "ARC-005",
  "category": "scattered_behavior",
  "family": "ai_hypothesis",
  "title": "Mixed request responsibilities",
  "severity": "warning",
  "scope": {
    "entry_point_id": null,
    "component_id": "CMP-...",
    "symbol_id": null,
    "lineage_path_id": null,
    "scenario_id": null,
    "session_id": null
  },
  "affected_ids": ["CMP-..."],
  "evidence": [
    {
      "ref": "SYM-...",
      "anchor": { "file": "src/config.ts", "line": 4 },
      "note": "AI diagnosis source evidence"
    }
  ],
  "explanation": "The component serves unrelated request paths.",
  "recommendation": "Review whether the behavior should be split.",
  "confidence": "inferred",
  "unknowns": [],
  "comparative": null,
  "provider": "local",
  "model": "model-id",
  "prompt_version": "1",
  "input_hashes": ["..."]
}
```

## Requirements

Generated behavior records link to conceptual components:

```json
{
  "id": "REQ-...",
  "kind": "observed_behavior",
  "title": "Analyze",
  "component": "CMP-...",
  "entry_point": "ENTRY-cli-analyze",
  "evidence": [],
  "confidence": "observed",
  "status": "observed",
  "unknowns": []
}
```

## Behavior contracts

[0038](../design-decisions/0038-behavioral-equivalence.md) adds a B2 behavior
record for every first-party callable.

```json
{
  "id": "BEH-src/config.ts#loadConfig",
  "symbol_id": "SYM-src/config.ts#loadConfig",
  "owner": "CMP-...",
  "parameters": [{ "name": "root", "type": "string", "optional": false }],
  "returns": [{ "expression": "config", "anchor": "src/config.ts:18:10" }],
  "throws": [{ "expression": "new ConfigError(\"missing root\")", "anchor": "src/config.ts:12:9" }],
  "side_effects": [],
  "data_access": [],
  "external_calls": [],
  "nodes": [],
  "unknowns": [],
  "confidence": "observed",
  "evidence": []
}
```

Behavior targets:

- parameters, returns, throws, side effects, and external calls;
- exactly one contract per census callable (function, method, constructor,
  getter, setter, function expression, and arrow, including anonymous,
  private/internal, class-expression, nested-class, and anonymous
  default-export forms); the IR validator rejects callables without a
  contract and call nodes whose callee ID does not resolve;
- calls and side effects in parameter default initializers, declaration
  initializers, conditions, loop headers, switch discriminants and case
  expressions, return/throw expressions, arguments, await, and new
  expressions, with inner calls ordered before their enclosing call or
  statement node;
- declarations with binding names/types/initializers, assignments and mutations;
- control-flow nodes and edges, including switch case labels, fallthrough,
  loop headers, break/continue, and catch bindings;
- normalized statements, conditions, returns, throws, and side-effect
  arguments;
- callee IDs on call nodes linking to behavior/type definitions;
- data access with source and line preserved in generated records, plus the
  contract's test files;
- exact source anchors and deterministic fingerprints;
- behavior outlines rendered deterministically from normalized contracts, with
  node ids on every node and edge line (grouped fallthrough case labels such
  as `case 1, case 2` stay visible), rest/default parameters in signatures,
  callee links, returns, throws, state changes, data access, external calls,
  and unknowns; the same outline text is served by query, plugin, packet, and
  workbench surfaces;
- explicit unknowns for dynamic or unresolved calls, missing bodies,
  truncated statements, and the behavior node limit.

Secret-like literals are redacted before persistence. The source anchor remains
exact for human inspection. Raw function bodies and full source files never
appear in a behavior record.

Type/value definitions are generated contract records with kinds
`type_definition` and `value_definition` for interfaces, type aliases, enums,
class shapes, and exported values. Exported values render their object- and
array-literal initializer shapes (config-shaped literals are not truncated
at the first `{`); secret-named leaves are redacted, including quoted keys
and array items. A definition with an empty signature is an `unknown` record
with an explicit unknown rather than being dropped. `json_schema` records
carry a readable, deterministically sorted surface — `$id`/`title`/`$schema`,
top-level type, required fields, and per-property types, enum/`const`/
`default` values (nested defaults redacted), and array item types — and
unparseable, empty, or unavailable schema files become `unknown` records.
Contract unknowns feed the spec-level unknowns list. Generated flows include
`paths`: bounded deterministic paths per entry point, alongside the primary
deepest chain.

The generated spec version is 8 when behavior records, type/value definitions,
source-free flow paths, directional boundary endpoints and crossings, and
branch-aware lineage paths are present.

## Directional boundaries

Generated spec contains a separate `boundaries` section with `BND-` endpoints
and `CROSS-` crossings. Endpoints carry kind, channel, resolved or explicitly
unresolved target, aggregated source/sink roles, evidence, confidence, and
unknowns. Crossings carry direction, internal owner component and symbol,
operation, resolution, static-inferred or observed basis, evidence, confidence,
and unknowns. Boundary endpoints and crossings are not conceptual architecture
elements; unresolved targets stay visible and identities exclude line numbers
and timestamps. Record shapes are defined by decision
[0054](../design-decisions/0054-directional-boundary-model.md) and summarized in
[analysis schemas](analysis-schemas.md).

## Source-system-sink lineage

Generated spec contains a separate `lineage` section with `LN-` nodes and
`LIN-` paths from decision
[0055](../design-decisions/0055-lineage-path-contract.md). Paths start at source
crossings and end at sink crossings or explicit unresolved unknowns, carry
ordered processing, branch, loop, and state steps, and use cycle detection,
repeated-state deduplication, and configurable scale limits with explicit
`cutoff-limit` truncated paths from decision
[0089](../design-decisions/0089-lineage-scale-limits-and-process-guard.md). One
lineage graph supports both trace directions; reverse paths are not
duplicated.

The record model separates:

- **source boundaries** — external inputs/origins crossing into the system;
- **system interior** — owned components, interfaces, behaviors, state, and
  control flow;
- **sink boundaries** — external outputs/effects crossing out of the system;
- **lineage paths** — branch-aware source → processing/state → sink chains
  with evidence, confidence, and explicit unresolved unknowns; no initial
  configured budgets.

Source and sink are roles on boundary endpoints, never internal components. A
store or channel may be both. Lineage record shapes and stable identity
prefixes are summarized in [analysis schemas](analysis-schemas.md) and
[data lineage](data-lineage.md).

## Runtime capture artifacts (implemented records; CLI adapter live)

Decision
[0052](../design-decisions/0052-interactive-runtime-capture.md) adds runtime
capture records separate from the static spec: sessions group sequential inputs
that share state, and observations record inputs, calls, branches, state
changes, data access, sink crossings, results, errors, and unresolved steps
linked to static symbols and flows. Decision 0067 links captured HTTP, CLI, and
queue inputs to uniquely matched static entry-point symbols and derives entry
point, component, flow, lineage, and boundary context while keeping internal
execution unknown. Captures are hash-bound to commit,
snapshot, analyzer version, scenario, and session, and are labeled
scenario-scoped observed evidence. Decision 0057 version 1 records, local and
promoted artifact storage, hash chains, redaction helpers, validation, replay,
and read-only CLI/query inspection are implemented. Decision 0058 adds
fail-closed Linux bubblewrap launch and loopback-only human workbench launch
authority. Decision 0059 adds the CLI live input adapter, active-session
artifact persistence and terminal statuses, redacted CLI observations, and
artifact-backed workbench session list/detail routes. Decision 0060 adds the
pasta/nftables network broker for allowlisted TCP endpoints and implements TCP
and HTTP readiness probes with loopback port forwarding. Decision 0061 adds the
HTTP request composer over the same session and observation contract. Decision
0064 adds the Run surface and declared scenario listing. Decision 0065 adds the
queue/event adapter over sandbox stdin. Decision 0067 links uniquely matched
HTTP, CLI, and queue inputs to static entry-point symbols and derives entry
point, component, flow, lineage, and boundary context. Decision 0068 recomputes
scenario/session-scoped `REV-004` unexpected-entry-surface findings read-only
on capture session detail, and decision
[0069](../design-decisions/0069-runtime-findings-review-query.md) exposes the
same catalog in Review, query, and plugin read surfaces with local annotations
stored outside capture artifacts, and decision
[0070](../design-decisions/0070-capture-trace-overlay.md) derives the
Map/Pipeline entry-surface overlay from the same catalog; broker-native queue
transports, internal callable-level linkage, deeper internal trace overlays, and
remaining reconciliation remain target direction.

## Contracts

Contract records link to interfaces and components. They describe observed
public surfaces, not compatibility approval.

## Verification

Verification records link tests and configured checks to behavior records,
interfaces, contracts, and conceptual components.

## Versioning

- Version 2 replaces the mixed conceptual/implementation architecture model.
- Version 3 adds behavior-derived conceptual architecture and relationship code
  evidence.
- Version 4 adds B2 behavior contracts, control-flow nodes, normalized
  expressions, and exact source anchors.
- Version 5 adds complete statement/declaration semantics, switch/loop/catch
  details, callee IDs, behavior outlines, type/value definitions, and bounded
  branch-aware flow paths.
- Version 6 adds directional source-system-sink boundary endpoints and
  crossings from decisions 0051 and 0054.
- Version 7 adds branch-aware lineage nodes and paths from decisions
  [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and 0055.
- Version 8 migrates findings to decision 0056: review categories, stable
  `FIND-`/`HYP-` identities, structured scope and evidence, enum confidence,
  and comparative snapshot fields.
- Runtime capture session/observation records are separate version 1 artifacts
  from decisions 0052 and 0057, not fields of the static generated spec.
- Verification runs and AI interpretations are derived artifacts outside the
  canonical spec.
- Readers reject unsupported major versions.
- Stored generated specs are inspected for freshness: unsupported versions are
  reported as stale, invalid structure or references as invalid, and neither is
  rendered or served.
- The workbench refuses to render incompatible snapshots.
- Version 1 validation remains historical.
