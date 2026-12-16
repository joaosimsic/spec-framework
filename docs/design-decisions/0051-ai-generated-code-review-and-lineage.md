# 0051 — AI-generated code review and source-system-sink lineage

Status: accepted. Amends
[0049](0049-generated-output-fidelity.md) and
[0050](0050-source-free-comprehension.md). Amended by
[0052](0052-interactive-runtime-capture.md): runtime capture supplies observed
evidence for lineage and review while static analysis remains execution-free.
Amended by [0053](0053-output-quality-tests.md): output-quality tests are
refactored from comprehension-only gates to product-quality evaluations of
review, lineage, and runtime-capture output. Contracts are defined by
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md), and
[0056](0056-review-finding-contract.md).

## Context

AI-generated repositories can be large, internally inconsistent, and difficult
to judge by reading their source. Code may work while duplicating the same
behavior in several places, inventing accidental boundaries, mixing
responsibilities, hiding work behind dynamic paths, or using inefficient and
fragile logic just to make a feature pass.

Generated specs that only point back to source do not solve this problem. A
reviewer still has to read the code to discover what it does, where
responsibilities live, and whether the logic is sound.

[0050](0050-source-free-comprehension.md) makes the generated output complete
enough to understand without source. That is necessary, but comprehension is
the substrate for the product goal: reviewing and judging the codebase from
generated evidence without relying on the generated source itself.

## Decision

The primary use case is reviewing an AI-generated codebase through a
deterministic, evidence-bound, source-free model. The human reviewer uses the
generated output to understand behavior, find inconsistencies, evaluate
boundaries, and judge logic quality without opening source unless they choose to
verify evidence.

The generated model must expose both behavior and the path information takes
through the system. Boundary roles are directional and explicit:

- **Source boundary** — an external input or data-origin crossing: environment
  and configuration, filesystem reads, network or API input, database reads,
  queue messages, standard input, CLI arguments, and comparable entry inputs.
- **System interior** — the owned internal components, interfaces, callables,
  state, and control flow that receive, validate, transform, combine, persist,
  branch on, and route information.
- **Sink boundary** — an external output or effect crossing: filesystem writes,
  network calls and responses, database writes, queue publishes, standard
  output, external processes, and comparable outputs or boundary-crossing
  results.

Source and sink are boundary roles, not internal components. A data store,
channel, or external endpoint may have both roles when the system reads from and
writes to it. Boundary crossings are directed and evidence-bound.

### Review targets

Generated output and diagnostics must make reviewable:

- behavior duplicated or scattered across callables, components, and paths;
- wrong, mixed, bypassed, or leaking boundaries;
- unexpected source-to-sink paths and direct boundary access from the wrong
  owner;
- inefficient or accidental logic, unnecessary indirection, repeated work, and
  unclear control flow;
- inconsistent handling of errors, state, types, configuration, and data;
- hidden dynamic behavior, unresolved access, and truncation;
- poorly organized behavior that works without a maintainable responsibility
  model.

Review findings remain deterministic or explicitly AI-assisted hypotheses.
They cite generated evidence and confidence. AI never decides whether a finding
or the codebase is correct, and generated output never grants approval.

### Data lineage

Entry-point flows expose deterministic, branch-aware data-lineage paths from
source boundary to processing to sink boundary. A lineage path records where
information enters, which behavior and state steps process it, which conditions
or case values affect the path, and where it leaves. Each endpoint and crossing
carries channel, resolved target or explicit unresolved marker, confidence,
evidence, and unknowns. Amended by
[0055](0055-lineage-path-contract.md): the initial implementation has no
configured depth, step, or path budgets and terminates through cycle detection
and repeated-state deduplication; if limits are added later, every cutoff must
be an explicit, configurable unknown. Sandboxed runtime capture defined by
[0052](0052-interactive-runtime-capture.md) may add observed evidence to these
paths without replacing the static model or claiming completeness.

### Relationship to source-free comprehension

[0050](0050-source-free-comprehension.md) remains required: behavior contracts,
behavior outlines, type/value definitions, branch-aware flows, dossiers, and
queries must answer comprehension questions without source access. Decision
0051 adds the purpose and the directional lineage contract:

- the output exists so a reviewer can judge an AI-generated codebase without
  reading its source;
- source is optional evidence verification, not the primary review path;
- review findings and comparative surfaces are first-class products over the
  generated model;
- source-to-system-to-sink clarity is part of the generated model, not an
  inferred diagram bolted on afterwards.

### Validation

Decision
[0053](0053-output-quality-tests.md) defines the output-quality evaluation for
this review goal: output-only reviewers perform review tasks from frozen
generated output and workbench surfaces, source-only verifiers check claims,
and reports record key-information display gaps and remaining refinements.
Validation measures both comprehension and review effectiveness:

- output-only reviewers answer concrete behavior, state, type, error, data,
  boundary, and flow questions with zero source-dependent fair answers;
- reviewers trace information from source to processing to sink from generated
  output alone, with explicit unknowns for unresolved or truncated paths;
- seeded review fixtures with duplicated behavior, bad boundaries, bypassed
  crossings, inefficient logic, and inconsistent handling are detected with
  evidence and usable precision;
- findings remain calibrated: unsupported claims and unexplained certainty are
  failures.

## Consequences

Positive:

- Reviewers can judge architecture, behavior, boundaries, and logic quality
  without depending on unreadable AI-generated source.
- Review findings focus on concrete code-quality risks rather than analyzer
  bookkeeping.
- Source-to-system-to-sink lineage makes data movement and boundary ownership
  reviewable and comparable across snapshots.

Negative:

- The generated model and spec schema grow to carry directional boundary roles
  and branch-aware lineage paths.
- Existing generated specs, packets, reports, and snapshots become stale after
  the model advances.
- Static analysis still cannot prove runtime behavior or detect every semantic
  defect; unknowns and confidence remain essential.

## Rules

- Never require source reading to answer a fair comprehension or review
  question.
- Never treat a source or sink boundary as an internal component.
- Never hide a boundary crossing, traversal cutoff, or unresolved endpoint.
- Never conflate a channel name with a resolved boundary target.
- Never present source-free comprehension as the final product goal without the
  review and judgment purpose it enables.
- Never emit raw source bodies or unredacted secrets.
- Never let AI approve, reject, or certify a finding or codebase.
- Never claim a review finding is proven beyond its generated evidence.
