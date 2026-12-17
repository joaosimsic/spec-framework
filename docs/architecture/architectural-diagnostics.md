# Architectural diagnostics

Status: current rule catalog, the review finding record contract from decision
[0056](../design-decisions/0056-review-finding-contract.md), and deterministic
review detectors through decision
[0086](../design-decisions/0086-ownership-detectors.md) are implemented.
Remaining review-oriented quality detectors and source-system-sink findings
remain target direction from decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md).

## Purpose

Diagnostics identify potential architectural and code-quality problems and make
them reviewable with evidence. They exist so a reviewer can judge an
AI-generated codebase without relying on its source: duplicated or scattered
behavior, bad boundaries, inefficient or accidental logic, and inconsistent
handling should become concrete findings with generated evidence. Diagnostics
do not redesign the system and do not approve changes.

Two finding families remain distinct:

| Family                 | Source                       | Authority          |
| ---------------------- | ---------------------------- | ------------------ |
| Deterministic rule     | Graph, metrics, reachability | Reproducible check |
| AI-assisted hypothesis | Structured evidence plus AI  | Review candidate   |

Both appear in the findings panel. They never share an evidence class.

## Rule catalog

| ID      | Rule                                | Detection                                             | Family        |
| ------- | ----------------------------------- | ----------------------------------------------------- | ------------- |
| ARC-001 | Circular component dependency       | Conceptual component call-cycle detection             | Deterministic |
| ARC-002 | High fan-in                         | Incoming capability relationship threshold            | Deterministic |
| ARC-003 | High fan-out                        | Outgoing capability relationship threshold            | Deterministic |
| ARC-004 | Large component                     | Runtime symbol/type declaration budget                | Deterministic |
| ARC-005 | Multiple responsibilities           | Responsibility classification                         | AI-assisted   |
| ARC-006 | Duplicate functionality             | Similarity and semantic comparison                    | AI-assisted   |
| ARC-007 | Unused code                         | Reference and reachability analysis                   | Deterministic |
| ARC-008 | Dependency direction violation      | Configured boundary rules                             | Deterministic |
| ARC-009 | Excessive abstraction               | Indirection versus variation                          | AI-assisted   |
| ARC-010 | Leaky abstraction                   | Implementation details crossing boundaries            | AI-assisted   |
| ARC-011 | Missing test coverage               | Test-to-code mapping                                  | Deterministic |
| ARC-012 | Unclear architectural ownership     | Unmapped or ambiguous mapping                         | Deterministic |
| REV-001 | Duplicated behavior                 | Normalized nontrivial behavior contracts              | Deterministic |
| REV-002 | Unresolved boundary access          | Unresolved/ambiguous boundary crossings               | Deterministic |
| REV-003 | Unresolved lineage path             | Unresolved/truncated lineage paths                    | Deterministic |
| REV-005 | Scattered behavior                  | Same normalized behavior across components            | Deterministic |
| REV-006 | Boundary ownership violation        | Configured owner/channel/role boundary policy         | Deterministic |
| REV-007 | Unexpected source-to-sink path      | Configured forbidden source/sink channel pair         | Deterministic |
| REV-008 | Repeated boundary work              | Repeated matching static access in one callable       | Deterministic |
| REV-009 | Shared boundary ownership           | One boundary endpoint crossed by multiple components  | Deterministic |
| REV-010 | Mixed boundary responsibility       | One owner crossing both source and sink boundaries    | Deterministic |
| REV-011 | Bypassed boundary                   | Single-owner complete source-to-sink lineage path     | Deterministic |
| REV-012 | Leaked boundary flow                | Direct cross-component source-to-sink flow            | Deterministic |
| REV-013 | Unnecessary indirection             | Direct pass-through call wrapper                      | Deterministic |
| REV-014 | Repeated condition                  | Repeated control condition in one callable            | Deterministic |
| REV-015 | Redundant branch                    | Conditional with identical immediate branch outcomes  | Deterministic |
| REV-016 | Inconsistent error handling         | Divergent throw/catch profiles across peer callables  | Deterministic |
| REV-017 | Inconsistent state handling         | Divergent shared state mutation across peer callables | Deterministic |
| REV-018 | Inconsistent type handling          | Divergent parameter contracts across equivalent peers | Deterministic |
| REV-019 | Inconsistent configuration handling | Divergent fallback handling for one environment key   | Deterministic |
| REV-020 | Inconsistent data handling          | Divergent data-access kind/channel across peers       | Deterministic |
| REV-021 | Unclear behavior ownership          | Missing or conflicting component owner mappings       | Deterministic |
| REV-022 | Unclear implementation ownership    | Unassigned, ambiguous, or unowned coverage entries    | Deterministic |

The threshold rules are context-sensitive. Twenty dependencies are not
automatically a problem; role, size, complexity, and architecture matter.
Architecture rules operate on conceptual components and emit one scoped finding
per component/cycle/symbol instead of merging unrelated matches into a single
file list. Implementation boundary rules remain file-scoped.

### Review-oriented diagnostics (first slice implemented)

Decision [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md)
adds review signals over behavior contracts and source-system-sink lineage.
Decision [0066](../design-decisions/0066-review-signal-detectors.md) implements
`REV-001` duplicated behavior, `REV-002` unresolved boundary access, and
`REV-003` unresolved lineage path; decision
[0071](../design-decisions/0071-scattered-behavior-detector.md) splits
cross-component behavior matches into `REV-005` scattered behavior, and
decision
[0072](../design-decisions/0072-boundary-ownership-policy.md) implements
configured boundary ownership violations as `REV-006`, and decision
[0073](../design-decisions/0073-source-to-sink-policy-detector.md) implements
configured unexpected source-to-sink paths as `REV-007`, and decision
[0078](../design-decisions/0078-repeated-boundary-work-detector.md) implements
repeated boundary work as `REV-008`, and decision
[0081](../design-decisions/0081-shared-boundary-ownership-detector.md) implements
shared boundary ownership as `REV-009`, and decision
[0083](../design-decisions/0083-boundary-violation-detectors.md) implements
policy-free mixed boundary responsibility (`REV-010`), single-owner boundary
bypasses (`REV-011`), and direct cross-component boundary leaks (`REV-012`),
and decision
[0084](../design-decisions/0084-inefficiency-indirection-detectors.md)
implements unnecessary indirection (`REV-013`), repeated conditions
(`REV-014`), and redundant branches (`REV-015`), and decision
[0085](../design-decisions/0085-consistency-drift-detectors.md) implements
consistency drift detectors for error handling (`REV-016`), shared state
mutation (`REV-017`), parameter type contracts (`REV-018`), configuration
fallback handling (`REV-019`), and data-access handling (`REV-020`), and
decision
[0086](../design-decisions/0086-ownership-detectors.md) implements unclear
behavior ownership (`REV-021`) and unclear implementation ownership
(`REV-022`). Remaining candidate families are target:

| Family                            | Detection                                                           |
| --------------------------------- | ------------------------------------------------------------------- |
| Unexpected lineage (unconfigured) | Source→processing→sink path contradicting intended ownership/design |
| Logic inefficiency (remaining)    | Cross-callable repeated work and complex control flow               |

These are evidence-bound candidates for review, not verdicts. AI-assisted
findings may prioritize or interpret them but remain separate from deterministic
findings.

### Runtime divergence (first slice implemented)

Decision
[0052](../design-decisions/0052-interactive-runtime-capture.md) adds observed
evidence from sandboxed runtime capture. Decision
[0068](../design-decisions/0068-runtime-reconciliation.md) implements `REV-004`
(`runtime_unexpected_path`) for observed HTTP, CLI, and queue inputs that match
no static entry point, scoped to scenario and session. Observed traces may
later confirm a static path, resolve a previously unresolved crossing, or
contradict the static model. Remaining deterministic divergence candidates are:

| Family           | Detection                                                                      |
| ---------------- | ------------------------------------------------------------------------------ |
| Dead behavior    | Target: statically reachable behavior never observed in the scenario           |
| Unexpected path  | Implemented at entry surface (`REV-004`); deeper call/branch/sink paths target |
| Resolved unknown | Target: static unresolved call or crossing confirmed by observation            |

Observed divergence is scenario-scoped evidence, never proof of complete
runtime behavior; unobserved behavior remains inferred or unknown.

## Finding model

Generated spec v8 uses the review finding contract from decision
[0056](../design-decisions/0056-review-finding-contract.md): enum confidence,
stable `FIND-` identities, separate `HYP-` AI hypotheses, structured scope and
evidence, and comparative snapshot fields.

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
  "affected_ids": ["CMP-orders", "CMP-inventory"],
  "evidence": [
    {
      "ref": "REL-...",
      "anchor": { "file": "src/orders/index.ts", "line": 12 },
      "note": "edge CMP-orders -> CMP-inventory"
    }
  ],
  "explanation": "The two modules depend on each other.",
  "recommendation": "Investigate whether a shared interface or domain abstraction would clarify ownership.",
  "confidence": "inferred",
  "unknowns": [],
  "comparative": null
}
```

Local human annotation statuses:

- `open`;
- `confirmed`;
- `rejected`;
- `needs_investigation`;
- `dismissed`.

Human decisions are persisted as annotations and never erased by re-analysis.

## Configuration

Rules are configured in `spec-framework.json`:

```json
{
  "version": 2,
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
  }
}
```

`REV-006.forbid` entries match a derived component ID or label, a boundary
channel, and a `source` or `sink` role. `REV-007.forbid` entries match lineage
paths by source and sink channel. Invalid entries are ignored.

Invalid configuration fails closed with a diagnostic. No shell, no environment
expansion, no remote rule execution.

## Evidence

Every finding must reference:

- affected nodes;
- edges or source spans;
- analyzer and rule version;
- snapshot identity.

AI-assisted findings additionally record:

- provider and model;
- prompt version;
- input hashes;
- validated references;
- confidence.

AI hypotheses are limited to `ARC-005`, `ARC-006`, `ARC-009`, and `ARC-010`.
They are stored with `family: "ai_hypothesis"` and `HYP-` identities, and never
change a deterministic finding. See [AI layer](ai-layer.md#architecture-diagnosis).

## Human feedback

- Confirm: the finding is real.
- Reject: the finding is not a problem.
- Needs investigation: insufficient information.
- Annotate: add rationale or context.

These decisions become part of the architecture knowledge model and appear in
snapshot comparisons.

## Invariants

- No rule approval authority.
- No AI finding presented as deterministic.
- No finding without evidence.
- No invisible threshold changes.
- Re-analysis never silently deletes human decisions.
