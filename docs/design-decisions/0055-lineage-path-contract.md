# 0055 — Lineage path contract

Status: accepted contract, amended by decision
[0089](0089-lineage-scale-limits-and-process-guard.md) for explicit scale
limits. Lineage nodes and paths are implemented in generated spec v7+ and
analysis IR v7+; comparative lineage changes are implemented in snapshot
comparison. Review queries and workbench presentation are implemented from
decisions
[0076](0076-boundary-lineage-read-surfaces.md)–
[0080](0080-map-boundary-lineage-evidence.md), and the entry-surface runtime
overlay from decision
[0070](0070-capture-trace-overlay.md); Map-wide geometry and deeper internal
overlays remain target direction. Defines the
lineage model required by
[0051](0051-ai-generated-code-review-and-lineage.md) and builds on
[0054](0054-directional-boundary-model.md). Amends
[0051](0051-ai-generated-code-review-and-lineage.md) by removing configured
lineage budgets from the initial implementation.

## Context

Decision [0051](0051-ai-generated-code-review-and-lineage.md) requires
branch-aware paths from source boundary crossing through processing and state
to sink boundary crossing. The previous target wording required depth, step,
and path budgets as part of the contract, but no implementation exists and hard
limits can cut away useful evidence on large codebases. The model needs a
deterministic traversal contract that works without configured limits first;
limits may be added later only as explicit, configurable cutoffs.

## Decision

### One lineage graph, two trace directions

Lineage is one generated graph of nodes and paths per snapshot. Source-to-sink
and sink-to-source queries read the same records; reverse paths are not
duplicated.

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
            "branch": {
              "condition": "NODE_ENV === 'production'",
              "case": null,
              "edge": "true"
            },
            "state": {
              "operation": "read|write|declare|mutate",
              "target": "config.timeout",
              "ref": "SYM-..."
            }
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

### Nodes and steps

- Node kinds: boundary `endpoint`, boundary `crossing`, `callable`,
  `condition`, `loop`, `state`, and explicit `unknown`.
- Processing nodes reference generated behavior nodes, symbols, callables, or
  entry points. Boundary nodes reference `BND-` and `CROSS-` identities from
  decision [0054](0054-directional-boundary-model.md).
- Branch context records statically visible condition text, case value, and
  edge. Loop context records the loop identity and condition where visible.
- State steps record operation and identity of the variable or store key; they
  never record raw values or secrets.
- Every unresolved call, unresolved target, or unresolved branch is a node or
  unknown entry on the path. It is never dropped.

### Paths

- A path starts at a source crossing and ends at a sink crossing. If no sink is
  reached, `sink_crossing_id` is `null` and the path carries an explicit unknown.
- `status: complete` means a sink crossing was reached and every step is
  resolved. `status: unresolved` means an explicit unresolved node, crossing, or
  branch remains. `status: truncated` means a configured scale limit from
  decision 0089 was reached and the path carries an explicit `cutoff-limit`
  unknown.
- Path steps are ordered, deterministic, and identity-stable. `LIN-` identity
  hashes entry point, endpoint/crossing identities, and the normalized sequence
  of node references; it never hashes line numbers or timestamps.
- Branching creates additional paths; it is not tokenized as a traversal
  cutoff.

### Traversal limits

- Decision 0089 adds configurable expansion, step, per-entry path, and total
  path budgets under `analysis.lineage` after a real whole-repository scale
  failure. Defaults are 1000 expansions per entry, 64 steps per path, 50 paths
  per entry, and 5000 total paths.
- Traversal terminates deterministically through visited-edge cycle detection
  and repeated-state deduplication. Re-entering an already expanded state does
  not create a new infinite path; the cycle is represented explicitly rather
  than expanded forever.
- Every limit cutoff is marked with an explicit `cutoff-limit` unknown and a
  truncated path marker. A hidden or silent cap is never allowed.
- Query and workbench surfaces page or slice large lineage graphs for display;
  display pagination never removes records from the generated model.

### Evidence and runtime

- Static lineage crossings carry `basis: static-inferred`; runtime capture
  overlays scenario-scoped `basis: observed` evidence on the same graph.
- Confidence uses `observed | inferred | ambiguous | unknown`.
- Unobserved, unresolved, and unlinked runtime steps remain explicit unknowns.
  Runtime capture never replaces static paths or claims complete behavior.

## Consequences

Positive:

- Large codebases keep full lineage reachability instead of losing paths to
  arbitrary early cutoffs.
- One graph supports both trace directions and static/runtime overlays.
- Explicit unknowns and cycle representation keep traversal deterministic.

Negative:

- Path enumeration can grow large on highly branching repositories; display
  paging and query filtering are needed before limits exist.
- Without budgets, pathological fixtures could produce large generated records;
  performance must be measured before adding a limit decision.

## Rules

- Never hide an unresolved call, branch, target, or crossing.
- Never duplicate reverse paths; walk the same graph backward.
- Never introduce a silent traversal or path cap.
- Never record raw values or secrets in state steps.
- Never claim a path is complete when a step or crossing is unresolved.
- Never let runtime observation replace or erase the static model.
