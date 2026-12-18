# 0050 — Source-free comprehension

Status: accepted. Supersedes the rule in
[0038](0038-behavioral-equivalence.md) that behavior output is never a
replacement for source. Amends
[0036](0036-interview-component-dossiers.md),
[0037](0037-interview-pipeline-hardening.md),
[0043](0043-interview-consistency-evidence.md),
[0044](0044-paged-complete-packets.md),
[0045](0045-verifiable-source-review-and-answer-budget.md), and
[0049](0049-generated-output-fidelity.md). Amended by
[0051](0051-ai-generated-code-review-and-lineage.md), which makes source-free
comprehension the enabling substrate for reviewing and judging AI-generated
codebases. Output-quality tests are defined by
[0053](0053-output-quality-tests.md) and the legacy comprehension gate was
retired in favor of the output-quality harness; quality metrics and calibration
remain report-only under
[0094](0094-report-only-quality-metrics-and-corpus.md).

## Context

The generated output was treated as an index back to source. Validation could
pass aggregate questions while concrete control-flow, state-change, type,
configuration, error, and flow questions still required opening source files.

A reader who must inspect source to understand behavior does not have a
self-contained architecture model. The enabling product goal is source-free
comprehension: understand the codebase from generated output alone. Decision
[0051](0051-ai-generated-code-review-and-lineage.md) makes this the substrate
for reviewing and judging AI-generated codebases.

## Decision

Generated output is the primary comprehension surface. Reading source files is
never required to answer architecture, behavior, state, type, data, flow,
error, configuration, or impact questions. The generated spec version advances
to 5 (analysis IR version 5) to carry these records.

### Source-free contract

- Every in-scope callable has a complete readable behavior contract with
  parameters, declarations/bindings, assignments and mutations, control flow,
  branch conditions and case values, loops, calls with callee links, data
  access, returns, throws, side effects, and explicit unknowns.
- Every public type, interface, class shape, enum, constant, config schema, and
  exported surface has a readable generated definition.
- Entry-point flows expose bounded branch paths or a branch-aware flow graph,
  not one arbitrary chain.
- Behavior nodes link to callee contracts and owned components.
- Component dossiers describe owned behavior and owned surfaces; reaching entry
  surfaces remain relations/context.
- Unknowns are normalized and counted consistently across generated spec,
  query, packet, and workbench surfaces.
- Secrets remain redacted. Static/runtime uncertainty remains explicit. The
  contract claims comprehension, not byte-for-byte source reconstruction.

### Behavior and type records

The analysis IR and generated spec expose:

- declarations with binding names, types, and initializers;
- switch case labels and fallthrough, break/continue, loop headers;
- catch bindings and try/catch/finally edges;
- normalized statement and expression text with redaction and anchors;
- resolved/ambiguous callee links on behavior nodes;
- generated type/value definitions for interfaces, type aliases, enums,
  classes, and exported values;
- behavior outlines rendered deterministically from normalized contracts, never
  raw source bodies.

### Flows

Flows keep a stable primary chain plus bounded deterministic paths per entry
point. Branching produces paths; only actual path/step/depth budgets are
limits, and every cutoff is an explicit unknown.

### Surfaces

- Workbench dossiers show behavior outlines, type definitions, and branch-aware
  flows; source is optional evidence drill-down.
- Query and agent tools expose behavior contracts, behavior outlines, type/value
  definitions, and flows without source access.
- Interview packets include type definitions, behavior outlines, and complete
  frozen sections.

### Validation

The source-free comprehension gate was the first output-quality evaluation. It
adds:

- concrete questions over branches, state changes, error paths, types/config,
  call chains, data channels, and flows;
- output-only answering from generated output, query, and packet only;
- failure when a fair question is marked not answerable from output;
- a validated gate rejection when any stored answer is source-dependent;
- construct-level recall and unknown calibration alongside matrix coverage.

Decision [0053](0053-output-quality-tests.md) refactors output-quality tests
for the review, lineage, and runtime-capture goal. This comprehension gate
remains legacy evidence until that refactor replaces it.

## Consequences

Positive:

- Humans and agents can understand behavior without opening source files.
- Type shapes, state changes, and error paths are visible in generated output.
- Validation measures comprehension, not only representation inventory.

Negative:

- Behavior/type extraction and output grow substantially.
- Existing generated specs, packets, and interview reports become stale.
- Redacted secrets and unresolved semantics remain explicitly incomplete.

## Rules

- Never require source to answer a fair comprehension question.
- Never validate a report with source-dependent answers.
- Never emit raw source bodies or unredacted secrets.
- Never hide a traversal cutoff or unresolved behavior.
- Never treat component-reachability entry surfaces as owned component surface.
- Never expose duplicated channel labels or raw multiline expressions as
  boundaries or unknowns.
