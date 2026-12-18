# 0092 — Pipeline bounded path alternatives and lineage step linking

Status: accepted and implemented. Amends the presentation contract in
[0030](0030-workbench-pipeline-surface.md) and
[0079](0079-pipeline-lineage-panel.md); lineage path records, branch and state
semantics, and scale limits remain defined by
[0055](0055-lineage-path-contract.md) as amended by
[0089](0089-lineage-scale-limits-and-process-guard.md). The Pipeline capture
overlay contract from [0070](0070-capture-trace-overlay.md) is unchanged.

## Context

Pipeline already showed the primary capability sequence, an aggregate bounded
path count, inputs and outputs, unknowns and limits, and a source-to-sink
lineage panel. The bounded `paths` alternatives resolved per entry point were
reduced to a count, so a reviewer could not see which deterministic
alternatives branching produced. Lineage step presentation kept only the first
present branch value, dropping case and edge context when a condition was also
present. Decision 0079 recorded that Pipeline step selection was not linked to
lineage steps.

## Decision

- The Pipeline model retains each bounded flow path alternative in order, with
  resolved step labels and node ids, alongside the unchanged primary chain,
  grouping, inputs, outputs, unknowns, limits, and path count. Flows with no
  paths or a single path keep their existing primary-chain presentation.
- The Pipeline surface renders the bounded path alternatives for the selected
  entry point with an explicit count. Reached `max_depth`, `max_steps`, and
  `max_paths` limits and unresolved calls stay visible as explicit limit and
  unknown labels; no flow metrics are fabricated.
- Lineage step branch presentation includes every present condition, case, and
  edge value, plus the state operation and target, for each step. Truncated
  and unresolved paths and cutoff-limit unknowns stay visible.
- Lineage steps are selectable. A lineage step whose node ref exactly matches
  a pipeline step node id or symbol id selects and highlights that pipeline
  step. Steps with no exact ref match are labelled unlinked from the pipeline;
  linkage is never guessed from labels or positions.
- Pipeline remains read-only and source-free: it uses generated flow, boundary,
  and lineage records only, and never mutates design, findings, or generated
  output. No schema change.
- The capture overlay is unchanged: only the entry step is capture-linked,
  with downstream steps explicitly unobserved. Deeper internal
  callable/branch/state/sink observed overlays remain target direction and
  are not claimed.

## Consequences

Positive:

- Reviewers can read the bounded alternatives a branch produced, follow full
  branch and state context on lineage steps, and move between a lineage step
  and its matching pipeline step without opening source.

Negative:

- Lineage nodes whose refs name behavior contracts or behavior-local nodes do
  not match pipeline steps by exact ref, so many lineage steps stay explicitly
  unlinked until a generated identity bridge exists. Resolving those through
  behavior contracts would be a separate decision.
