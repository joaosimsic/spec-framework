# 0035 — Relationship code evidence

Status: accepted. Extends the generated architecture contract for human code
understanding.

## Context

The Map and its boundary inspectors must explain which code caused a
conceptual relation. Element-level evidence identified files and symbols, but
generated relationships carried only a provenance string. That was not enough
to show the exact source line or a source snippet for a boundary crossing.

## Decision

- `GeneratedRelationship` carries inline evidence rows:
  `{ kind, reference, file, line }`.
- Evidence is source evidence. It is not a target design decision and grants no
  approval.
- Data access evidence uses the analyzer’s exact access line.
- External import, network, and process evidence uses the exact source line.
- Internal relationship evidence uses the original relationship provenance or
  the source element when provenance has no line.
- Data and external observations retain per-component evidence so a conceptual
  edge can resolve its own rows.
- `GENERATED_SPEC_VERSION` advances with the contract.
- The workbench projects edge evidence and fetches source context from the
  latest snapshot. Generated JSON stores references, not source text.
- Boundary crossings must resolve at least one evidence row. Missing evidence
  is an analyzer gap, not a UI fallback.

## Consequences

Positive:

- Every boundary crossing can open the exact source line.
- The inspector can show inline context and the full source reader.
- Evidence remains portable at the generated-spec boundary.
- The same edge evidence can serve future workbench surfaces.

Negative:

- The analysis contract and generated output change.
- Repositories must be re-analyzed before the workbench shows the new evidence.
- Generated output grows with relation evidence.

## Rules

- Never infer source lines in the UI.
- Never show code text as generated JSON.
- Never treat evidence as intent or approval.
- Fail closed on a missing evidence reference for a boundary crossing.
