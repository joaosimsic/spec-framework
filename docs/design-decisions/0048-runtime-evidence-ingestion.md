# 0048 — Runtime evidence ingestion

Status: accepted. LCOV ingestion is implemented; sandboxed runtime capture is
partially implemented. Amended by
[0052](0052-interactive-runtime-capture.md): sandboxed execution is governed by
that record; LCOV ingestion remains the first runtime evidence path.

## Context

Bounded operational completeness needs runtime evidence without weakening the
static analysis boundary. Static analysis must remain read-only and must never
execute repository code.

## Decision

### Ingestion, not execution

- The first runtime evidence path ingests an existing LCOV file.
- The runtime collector never executes repository code.
- The user or configured check produces coverage separately.
- Sandboxed scenario execution is governed by
  [0052](0052-interactive-runtime-capture.md); it is a separate explicit step
  and does not change the static analysis boundary.

### Artifact

- Runtime evidence lives under `.spec/runtime/`.
- The artifact records the scenario id, coverage hash, source hash, callable
  inventory hash, executed line sets, and per-callable and per-node
  observations.
- The artifact stores normalized hit lines, not raw coverage files or source
  excerpts.
- Evidence with a different source or inventory hash is stale and cannot be
  used for an operational claim.

### Security

- LCOV paths are normalized and resolved against the repository root.
- Files outside the repository are ignored.
- Coverage data is treated as untrusted input and validated.
- No network, environment values, or secrets are captured or persisted.
- Static analysis never executes repository code.

## Consequences

- Operational evidence can be added without changing the analysis boundary.
- A coverage-producing command is an explicit user action.
- Sandboxed runtime capture is defined by
  [0052](0052-interactive-runtime-capture.md); implementation is pending.
