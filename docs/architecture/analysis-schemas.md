# Analysis schemas

All generated artifacts carry a `version`. Incompatible versions fail closed.

Status: version 5 is implemented for behavior-derived architecture with
relationship code evidence, complete behavior contracts, behavior outlines,
type/value definitions, and branch-aware flow paths. Version 2 remains readable
for historical snapshots; the workbench requires version 5. Directional
source-system-sink lineage is target direction from decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and
will require a later schema version.

## Input configuration

Path: `spec-framework.json`.

```json
{
  "version": 1,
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
    }
  },
  "checks": [],
  "ai": { "provider": "local" }
}
```

Inputs live outside `spec/`. No secrets in committed configuration.

## Generated spec artifact

Path: `spec/generated/spec.gen.json`.

```json
{
  "version": 5,
  "snapshot": {
    "id": "SNAP-...",
    "project_id": "PROJ-...",
    "commit": "a1b2c3d",
    "dirty": false,
    "analyzer_version": "1",
    "schema_version": 2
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

- generated output is sorted;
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

Contains the IR details:

- files and hashes;
- modules, symbols, and references;
- imports, calls, inheritance, and data access;
- entry points;
- flows and steps;
- behavior contracts, control-flow nodes, normalized expressions, and anchors;
- an independent callable census, including anonymous callbacks and
  production/test/fixture scope;
- findings and evidence;
- coverage.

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

## Runtime capture artifacts (target)

Decisions [0052](../design-decisions/0052-interactive-runtime-capture.md) and
[0057](../design-decisions/0057-runtime-capture-contracts.md) add separate
runtime capture artifacts. A session groups sequential inputs that share state,
and observations record inputs, calls, branches, state changes, data access,
sink crossings, results, errors, and unresolved steps linked to static symbols
and flows. Artifacts are hash-bound to the repository commit, snapshot,
analyzer version, scenario, and session. Secrets and raw payloads are redacted
at capture. Decision 0057 defines the observation schema, local `.spec/runtime/`
layout, committed `scenarios/<scenario-id>/` promotion layout, enum evidence
fields, and hash chain; the next schema version implements them.

Current `runtime.scenarios` configuration supports LCOV ingestion only.
Runnable scenario configuration for console capture is target direction and
will require a later configuration version; its fields are defined by decision 0057.

## Source-system-sink lineage (target)

The target lineage model from decisions
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md),
[0054](../design-decisions/0054-directional-boundary-model.md), and
[0055](../design-decisions/0055-lineage-path-contract.md) is not part of
generated-spec version 5. It adds directional boundary endpoints and crossings
and branch-aware source → processing/state → sink paths with explicit evidence
and unknowns.

Conceptual shape (not a current v5 contract; exact fields are defined by
decisions 0054 and 0055):

```json
{
  "boundaries": {
    "endpoints": [],
    "crossings": []
  },
  "lineage": {
    "nodes": [],
    "paths": []
  }
}
```

Rules:

- source and sink records are directional boundary roles, never internal
  components;
- a channel or store may appear as both source and sink role;
- crossings name a resolved target or an explicit unresolved marker, never raw
  secret or multiline expression text;
- lineage paths are deterministic and branch-aware with no initial configured
  budgets; unresolved calls, branches, and targets are explicit unknowns, and
  any later limit cutoff is also an explicit unknown;
- the next schema version will define stable identities and exact field names
  when implemented.

## Finding

```json
{
  "id": "FIND-ARC-001-...",
  "rule_id": "ARC-001",
  "family": "deterministic",
  "title": "Circular dependency detected",
  "severity": "warning",
  "status": "open",
  "affected_elements": [],
  "evidence": [],
  "explanation": "",
  "recommendation": "",
  "confidence": 1.0
}
```

Rules:

- `family` is `deterministic` or `ai_assisted` in v5; decision
  [0056](../design-decisions/0056-review-finding-contract.md) defines the target
  review finding contract with `deterministic | ai_hypothesis`, enum confidence
  (`observed | inferred | ambiguous | unknown`), stable `FIND-` identities, and
  comparative snapshot fields;
- AI findings include provider, model, prompt version, and input hashes;
- finding status is local review metadata;
- every affected element and evidence reference must exist;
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
- Next version (target): directional source-system-sink boundary endpoints and
  branch-aware lineage paths from decisions
  [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md),
  [0054](../design-decisions/0054-directional-boundary-model.md), and
  [0055](../design-decisions/0055-lineage-path-contract.md); review finding
  fields from decision
  [0056](../design-decisions/0056-review-finding-contract.md); runtime capture
  session/observation artifact fields from decisions
  [0052](../design-decisions/0052-interactive-runtime-capture.md) and
  [0057](../design-decisions/0057-runtime-capture-contracts.md).
- Readers reject unknown major versions.
- Workbench refuses to render incompatible snapshots.
