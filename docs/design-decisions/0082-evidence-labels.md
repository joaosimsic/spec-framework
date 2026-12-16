# 0082 — Evidence labels and counts

Status: accepted. Implements the evidence-label requirement in checklist section
1 over the existing generated spec enum fields, boundary basis, finding family,
AI hypotheses, and unknown inventory from decisions
[0050](0050-source-free-comprehension.md),
[0052](0052-interactive-runtime-capture.md),
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md),
[0056](0056-review-finding-contract.md), and
[0057](0057-runtime-capture-contracts.md). It does not change generated spec
version 8 record shapes.

## Context

Generated records carried evidence signals in separate vocabularies: confidence
(`observed | inferred | ambiguous | unknown`), boundary basis
(`static-inferred | observed`), finding family
(`deterministic | ai_hypothesis`), flow evidence (`static | runtime | test |
ai_inferred | human_verified`), runtime observation basis and AI hypothesis
records. Query output, packets, and workbench surfaces rendered those raw tokens
differently, and unknown records were only partially collected.

## Decision

### Canonical labels

Evidence normalization uses four canonical labels:

- `observed` — confidence `observed`, boundary crossings with `basis: observed`,
  runtime flow/observation evidence, and observed testing/verification evidence;
- `static-inferred` — confidence `inferred` or `ambiguous`, static boundary
  crossings, and static flow evidence unless its confidence is unknown;
- `unknown` — confidence `unknown`, unresolved flow evidence, unknown records,
  and records with invalid or missing evidence labels (fail closed);
- `ai-hypothesis` — finding family `ai_hypothesis`, AI hypotheses, and AI-inferred
  flow evidence. AI family always wins over confidence so AI hypotheses never
  collapse into deterministic labels.

Display labels are `Observed`, `Static-inferred`, `Unknown`, and `AI hypothesis`.
Normalization accepts the raw vocabulary aliases and rejects unknown label input
through the `Result` pattern.

### Counts and spec records

- Generated spec v8 keeps its existing fields; evidence labels are derived from
  them by one pure `src/evidence` module.
- Evidence summaries count every evidence-bearing record in the generated spec:
  conceptual elements, relationships, mappings, behavior records, behavior
  contracts, contract records, verification records, flows, boundary endpoints,
  boundary crossings, lineage nodes, lineage paths, findings, AI hypotheses, and
  unknown records. The four counts always sum to the total.
- The generated spec unknown inventory includes explicit unknown markers from
  findings, flows, elements, requirements, behaviors, boundary endpoints and
  crossings, lineage nodes, and lineage paths. Every unknown record carries
  confidence `unknown`.
- Spec validation checks canonical confidence, basis, family, and flow evidence
  values. The generated audit bundle writes `evidence-labels.json`.
- Query exposes `spec query --section evidence-labels` with the same summary and
  uses display labels for default human-readable output; `--json` records stay
  canonical generated identity.
- Packets include `evidence-labels.json` from the workbench API, present the
  `Evidence Labels` section with the same counts, and annotate findings,
  boundary records, and lineage records with `evidence-label=` values.
- The workbench API exposes `GET /api/v1/projects/:id/evidence-labels`; Map,
  Pipeline, Review, and Run models normalize displayed labels through the same
  module, and Review shows the summary behind its technical details.

## Consequences

Positive:

- Reviewers see one four-label vocabulary across spec, query, packets, and
  workbench instead of raw confidence/basis/family mixtures.
- Counts are computed once from the generated spec and cannot drift between
  surfaces.
- Unknown markers from newer boundary, lineage, and behavior records appear in
  the canonical inventory.

Negative:

- Derived counts add a small projection step to query, packet, and workbench
  reads.
- Invalid legacy label values fail closed as validation errors instead of being
  silently displayed.
