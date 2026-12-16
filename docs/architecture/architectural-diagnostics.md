# Architectural diagnostics

Status: implemented for the current rule catalog. Review-oriented quality
diagnostics and source-system-sink findings are target direction from decision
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

| ID      | Rule                            | Detection                                  | Family        |
| ------- | ------------------------------- | ------------------------------------------ | ------------- |
| ARC-001 | Circular component dependency   | Conceptual component call-cycle detection  | Deterministic |
| ARC-002 | High fan-in                     | Incoming capability relationship threshold | Deterministic |
| ARC-003 | High fan-out                    | Outgoing capability relationship threshold | Deterministic |
| ARC-004 | Large component                 | Runtime symbol/type declaration budget     | Deterministic |
| ARC-005 | Multiple responsibilities       | Responsibility classification              | AI-assisted   |
| ARC-006 | Duplicate functionality         | Similarity and semantic comparison         | AI-assisted   |
| ARC-007 | Unused code                     | Reference and reachability analysis        | Deterministic |
| ARC-008 | Dependency direction violation  | Configured boundary rules                  | Deterministic |
| ARC-009 | Excessive abstraction           | Indirection versus variation               | AI-assisted   |
| ARC-010 | Leaky abstraction               | Implementation details crossing boundaries | AI-assisted   |
| ARC-011 | Missing test coverage           | Test-to-code mapping                       | Deterministic |
| ARC-012 | Unclear architectural ownership | Unmapped or ambiguous mapping              | Deterministic |

The threshold rules are context-sensitive. Twenty dependencies are not
automatically a problem; role, size, complexity, and architecture matter.
Architecture rules operate on conceptual components and emit one scoped finding
per component/cycle/symbol instead of merging unrelated matches into a single
file list. Implementation boundary rules remain file-scoped.

### Review-oriented diagnostics (target)

Decision [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md)
adds review signals over behavior contracts and source-system-sink lineage.
Candidate deterministic families:

| Family               | Detection                                                                   |
| -------------------- | --------------------------------------------------------------------------- |
| Duplicated behavior  | Normalized contract/outline similarity across callables and components      |
| Scattered processing | One responsibility or transformation repeated across unrelated owners       |
| Boundary violation   | Source/sink crossing from an owner that should not access that boundary     |
| Boundary bypass      | Source-to-sink path skipping an expected interface or capability            |
| Unexpected lineage   | Source→processing→sink path contradicting intended ownership or design      |
| Logic inefficiency   | Repeated work, unnecessary indirection, complex control flow, bounded loops |
| Consistency drift    | Divergent error, state, type, configuration, or data handling for peers     |
| Unknown boundary     | Unresolved crossing, hidden dynamic access, or truncated lineage path       |

These are evidence-bound candidates for review, not verdicts. AI-assisted
findings may prioritize or interpret them but remain separate from deterministic
findings.

### Runtime divergence (target)

Decision
[0052](../design-decisions/0052-interactive-runtime-capture.md) adds observed
evidence from sandboxed runtime capture. Observed traces may confirm a static
path, resolve a previously unresolved crossing, or contradict the static model.
Deterministic divergence candidates are:

| Family           | Detection                                                       |
| ---------------- | --------------------------------------------------------------- |
| Dead behavior    | Statically reachable behavior never observed in the scenario    |
| Unexpected path  | Observed call, branch, or sink crossing absent from static path |
| Resolved unknown | Static unresolved call or crossing confirmed by observation     |

Observed divergence is scenario-scoped evidence, never proof of complete
runtime behavior; unobserved behavior remains inferred or unknown.

## Finding model

Current v5 shape; the target review finding contract is defined by decision
[0056](../design-decisions/0056-review-finding-contract.md) and uses enum
confidence, stable `FIND-` identities, separate AI hypotheses, and comparative
snapshot fields.

```json
{
  "rule_id": "ARC-001",
  "title": "Circular dependency detected",
  "family": "deterministic",
  "severity": "warning",
  "affected_elements": ["module.orders", "module.inventory"],
  "evidence": [
    {
      "kind": "edge",
      "reference": "orders -> inventory",
      "file": "src/orders/index.ts",
      "line": 12
    }
  ],
  "explanation": "The two modules depend on each other.",
  "recommendation": "Investigate whether a shared interface or domain abstraction would clarify ownership.",
  "confidence": 1.0,
  "status": "open"
}
```

Statuses:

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
  "version": 1,
  "diagnostics": {
    "ARC-002": { "threshold": 12 },
    "ARC-003": { "threshold": 12 },
    "ARC-004": { "max_symbols": 40, "max_lines": 800 },
    "ARC-008": {
      "boundaries": [{ "from": "src/adapters/**", "forbid": ["src/workbench/**"] }]
    }
  }
}
```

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

AI-assisted findings are limited to `ARC-005`, `ARC-006`, `ARC-009`, and
`ARC-010`. They are stored with `family: "ai_assisted"` and never change a
deterministic finding. See [AI layer](ai-layer.md#architecture-diagnosis).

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
