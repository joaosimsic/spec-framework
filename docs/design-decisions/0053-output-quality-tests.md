# 0053 — Output quality tests

Status: accepted. The output-quality harness is implemented under checklist
items 7.2, 7.3, 7.4, 7.7, and 7.11, and the legacy comprehension pipeline is
retired. Quality metrics, discoverability, refinement tracking, calibration,
and real-repository evaluations are report-only under
[0094](0094-report-only-quality-metrics-and-corpus.md) until a later human
threshold decision. Amends
[0032](0032-interview-validation-pipeline.md),
[0037](0037-interview-pipeline-hardening.md),
[0038](0038-behavioral-equivalence.md),
[0039](0039-source-derived-equivalence.md),
[0050](0050-source-free-comprehension.md), and
[0051](0051-ai-generated-code-review-and-lineage.md).

## Context

Output tests are product-quality evaluations of what the app communicates to a
real reviewer. They are not integration tests or end-to-end tests. They answer:

- how much of the codebase can a reviewer understand from the output alone;
- whether the app displays or lets the reviewer discover key information;
- whether a reviewer can judge duplicated or scattered behavior, bad
  boundaries, inefficient logic, and inconsistent handling;
- whether a reviewer can trace source → processing/state → sink and interpret
  observed versus unobserved runtime behavior;
- which unsupported claims, hidden gaps, and refinements remain.

Decisions [0051](0051-ai-generated-code-review-and-lineage.md) and
[0052](0052-interactive-runtime-capture.md) changed the product goal from
source-free comprehension to codebase review with directional lineage and
interactive runtime capture. The existing interview, equivalence, and
validation pipeline still measures the old comprehension goal through an A/B2
matrix, fixed comprehension questions, and comprehension-report thresholds. It
does not measure whether a reviewer can perform review tasks, whether key
information is actually surfaced in the workbench or packet, or whether the
refinement loop closed the remaining output-quality gaps.

## Decision

### Quality evaluation, not integration or e2e testing

- Output tests evaluate the product from a reviewer's position using frozen
  generated output, query surfaces, packets, and rendered workbench surfaces.
- An output-only reviewer performs concrete understanding and review tasks
  without access to source. A separate source-only verifier checks correctness
  and cites evidence.
- Output tests evaluate review judgment, not only factual comprehension:
  duplicated or scattered behavior, boundary violations, inefficient or
  accidental logic, inconsistent handling of state/errors/types/config/data,
  source → processing/state → sink lineage, and captured runtime observations.
- Output tests report whether key information is displayed and discoverable,
  not merely present in JSON. Missing, hidden, unsupported, or contradictory
  information is an output-quality gap.
- Every report records remaining refinements and ties them to evidence so the
  refinement loop can act on them. Reports are quality evidence, never approval,
  proof, or a verdict.
- Frozen-output binding, hashes, staleness, bounded evidence access, source
  oracle separation, and deterministic reproduction remain required so the
  same output and versions produce the same quality evaluation.

### Refactor the existing pipeline

The interview, equivalence, validation, and report pipeline is refactored
rather than preserved alongside a second path:

- replace comprehension-only questions, matrix rows, thresholds, report
  fields, gates, prompts, and agent roles with reviewer tasks and
  quality-dimension reports for the review, lineage, and runtime-capture goal;
- keep the frozen packet/output, source-only oracle, evidence citations,
  staleness detection, and refinement-suggestion mechanism;
- remove superseded comprehension matrix and criteria code, prompts, tests,
  documentation, and stored-report assumptions in the same migration;
- mark existing interview and equivalence reports as legacy evidence from the
  old goal; they do not satisfy the new quality gate.

### Quality dimensions

- Reviewer understanding of architecture, behavior, state changes, branches,
  errors, types, configuration, data, and flows from output alone.
- Review quality: detection, evidence, precision, and actionability of
  duplicated/scattered behavior, bad boundaries, inefficient logic, and
  inconsistent handling.
- Lineage clarity: directional source and sink roles, resolved targets or
  explicit unknowns, processing/state steps, and bounded/truncated paths.
- Runtime-capture clarity: observed, inferred, and unknown steps kept distinct,
  scenario scope visible, and capture artifacts explained without a live
  process.
- Information display: key information is visible or discoverable in the
  workbench, query, packet, or bundle with enough context to use it; missing
  information and hidden technical detail are explicit gaps.
- Honesty and calibration: unsupported claims, unexplained certainty, and
  source-dependent fair answers are failures; unknowns are explicit.
- Refinement usefulness: suggestions identify concrete output improvements and
  state when a refinement resolves the quality gap.

### Fixtures and gates

- Fixtures include seeded AI-generated codebases with known review defects,
  dynamic or unresolved paths, directional source/sink crossings, and runnable
  runtime-capture scenarios where capture exists.
- Fixtures also include hidden-information failures where key information
  exists in structured output but is not surfaced to the reviewer.
- A passing evaluation requires zero source-dependent fair answers, no
  unsupported claims, explicit handling of missing information and unknowns,
  successful reviewer tasks for the declared scope, and deterministic report
  reproduction for the same frozen output and versions.
- Evaluation outcome is scoped to the fixture set and snapshot. It never claims
  complete codebase quality, runtime behavior, or approval.

## Consequences

Positive:

- Output tests measure whether the app actually helps a reviewer understand
  and judge AI-generated code, not only whether records exist.
- Display and discoverability failures become tracked quality gaps rather than
  invisible usability problems.
- Refinement suggestions come from real review tasks and can be verified after
  app changes.
- The evaluation harness remains frozen, source-verifiable, and deterministic.

Negative:

- The existing interview, equivalence, validation, and report tooling requires
  a broad refactor and replacement of old reports and tests.
- Quality evaluations use reviewer agents and must be calibrated to avoid
  noisy or arbitrary scores.
- Fixtures must cover both code quality defects and output presentation gaps.

## Rules

- Never treat output tests as integration or end-to-end tests.
- Never evaluate only record presence while ignoring whether key information is
  displayed or discoverable.
- Never let an output-only reviewer read source for a fair task.
- Never let AI approve, reject, or certify the codebase, a report, or a finding.
- Never hide missing information, unresolved paths, or unobserved behavior.
- Never count legacy comprehension reports or matrices toward the new output
  quality gate.
- Never keep the old comprehension pipeline and the refactored quality
  evaluation as permanent dual paths; replace the old path.
