# 0020 — Target design model and human surface

Status: accepted. Supersedes the intent-retirement portion of
[0016](0016-generated-spec-product.md) and adds a human-surface rule that
qualifies [0017](0017-behavior-derived-architecture.md). The workbench surface
portion is superseded by [0022](0022-map-review-workbench.md).

## Context

The generated-only product describes observed code. Users also need the
opposite direction: design an architecture from a discussion, then compare it
against what exists. Decision 0016 retired curated intent, proposals, and
refactor surfaces because they competed with generated analysis and drifted
from the repository.

The product is now three capabilities with one audience:

- **derive** — reconstruct the current architecture from repository behavior;
- **design** — capture an intended architecture as typed records, drafted
  during an LLM discussion but confirmed by a human;
- **compare** — deterministically diff the derived architecture against the
  designed target and report the gaps in plain language.

The user is a human engineer. The LLM is a capture mechanism, not an
audience. The workbench previously surfaced machine-facing concepts
(evidence classes, provenance strings, analyzer runs, generated documents),
which no human product should lead with.

## Decision

### Target design model

- The target architecture lives in `design/architecture.json` at the project
  root and contains only human-design records: systems, components,
  interfaces, data stores, external systems, and relations between them.
- Each record carries a name, a responsibility statement, and optional notes.
  It never requires repository evidence, so greenfield design is supported.
- The model is schema-validated with the same strictness as generated output
  (Ajv, closed objects, reference checks).
- `design/` is authored state, not generated output. Humans own its contents.
  LLMs may draft it, never finalize it.

### Proposal flow

- LLM plugins draft changes as proposals, stored in `design/proposals.json`.
- A proposal records an operation (add, update, remove element or relation),
  the record payload, and the rationale from the discussion.
- Proposals are pending until a human accepts or rejects them in the
  workbench. Accepted proposals are applied to `design/architecture.json` and
  validated as part of acceptance. Rejected proposals are recorded and
  closed.
- AI never writes the target model directly and never evaluates a proposal.

### Gap analysis

- A deterministic engine compares the derived conceptual architecture with the
  target design and reports, in plain language: target elements with no
  implementation, derived behavior with no place in the target, and
  dependencies that exist in code but not in the design.
- Gap findings are deterministic text templates. No AI prose appears on the
  human surface.
- The derived model and the target model stay separate vocabularies joined
  only by this comparison. Derived identity remains behavior-derived per
  0017; target identity is human-assigned.

### Human surface

- The workbench presents architecture in human terms. Evidence classes,
  provenance strings, analyzer versions, generated-document listings, and
  internal ids are not part of the primary surface. They remain in the
  records and are reachable only through explicit drill-down.
- Machine-facing views (verification runs, interpretation runs, evolution
  comparisons, generated-document listings) are removed from the workbench
  surface. Their data stays queryable through the plugin and CLI where the
  audience is an agent or a script.
- Component and finding wording uses deterministic plain-language templates
  with human grammar. Derived anchor labels stay verbatim per 0017, but the
  surface presents them with a readable sentence, not a bare tag.

## Consequences

Positive:

- One tool covers greenfield design, existing-system comprehension, and the
  distance between them.
- LLM discussions land in versioned, schema-validated records instead of
  chat prose.
- Humans stay the sole authors of intent; the tool keeps the probabilistic
  part (the LLM) out of the deterministic part (the model).
- The workbench reads as a product for engineers, not an inspector for
  analyzer internals.

Negative:

- `design/` reintroduces authored state that can drift from the repository;
  the gap engine makes that drift visible instead of preventing it.
- Two vocabularies must stay aligned when either model changes.
- Proposal review is a new interactive surface with its own API and tests.

## Supersedes

- The "curated intent, proposals, and mapping curation are retired" portion
  of [0016](0016-generated-spec-product.md): a bounded, human-confirmed target
  model is reintroduced. The rest of 0016 stands: `spec/` remains generated
  only, the workbench never claims human-approved _generated_ records, and AI
  never issues verdicts.
- [0011](0011-interactive-use-case-modes.md) stays retired; proposal review
  here is about the target model, not generated artifacts.

## Rules

- Never write `design/architecture.json` from an LLM without human
  confirmation.
- Never present generated output as designed intent, or designed records as
  observed behavior.
- Never require repository evidence for a target record.
- Never put AI-written prose on the human surface without a deterministic
  template or explicit drill-down labeling.
- Never remove the separation between derived and target vocabularies.
- Keep the workbench surface free of evidence classes, provenance strings,
  and analyzer bookkeeping.
