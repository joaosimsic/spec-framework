# Evaluation

## Purpose

The framework is judged by whether generated output lets a human understand,
review, and judge an unfamiliar or AI-generated repository **without opening
source files** and without hand-maintained documentation: spotting duplicated or
scattered behavior, bad boundaries, inefficient or accidental logic, and
inconsistent handling of state, errors, types, data, and configuration. See
[0050](design-decisions/0050-source-free-comprehension.md) and
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md).

Output tests are product-quality evaluations of what the app communicates to a
real reviewer, not integration or end-to-end tests; decision
[0053](design-decisions/0053-output-quality-tests.md) refactors the existing
comprehension interview/equivalence pipeline for the review, lineage, and
runtime-capture goal. They measure whether a reviewer can understand and judge
the codebase from frozen output and workbench surfaces, whether key information
is displayed or discoverable, what remains unsupported or hidden, and which
refinements are left.

## Primary outcomes

| Outcome                   | Measurement                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| Source-free comprehension | Share of fair comprehension questions answerable from output alone with zero source reads       |
| Source-free review        | Share of seeded review defects found and judged from output alone with zero source reads        |
| Review defect detection   | Precision and recall on duplicated behavior, bad boundaries, inefficient logic, inconsistencies |
| Boundary/lineage clarity  | Share of source→processing→sink paths answerable from output with correct direction/endpoints   |
| Architecture accuracy     | Generated subsystem/component hierarchy and ownership match repository behavior                 |
| Code traceability         | Percentage of generated elements linked to files and symbols                                    |
| Behavior completeness     | Share of callables with complete declarations, control flow, calls, state, returns, errors      |
| Type/schema completeness  | Share of interfaces, type aliases, class shapes, enums, values, and config schemas exposed      |
| Flow coverage             | Percentage of entry points with bounded branch-aware paths and explicit truncation unknowns     |
| Uncertainty visibility    | Percentage of unresolved calls, ambiguous edges, limits, and missing tests reported             |
| Diagnostic usefulness     | Percentage of deterministic findings accepted for investigation                                 |
| Snapshot determinism      | Byte-identical output for the same commit and versions                                          |
| Review time               | Time to answer “what does this system do and where should I look?” without source               |
| Output quality evaluation | Share of real reviewer tasks completed from displayed output with refinements tracked           |
| Migration completeness    | Curated spec reads removed from workbench and query paths                                       |

## Equivalence levels

[0038](design-decisions/0038-behavioral-equivalence.md) defines two measurable
levels:

- **A — architecture and static-behavior equivalence.** Every element, relation,
  entry point, boundary, flow, finding, unknown, and coverage item is
  represented and traceable.
- **B2 — line-level behavior equivalence.** Every first-party callable,
  including private and internal callables, exposes parameters, returns,
  throws, side effects, ordering, control flow, normalized condition text, and
  source anchors.

Equivalence is measured by a source-derived matrix, not by an open-ended model
claim. An output-only reader and a source-only reader answer the same rows. An
equivalence judge compares both readers and the source. Secret-like literals
are redacted; rows that depend on them are marked `redacted_equivalent`. This
existing interview/equivalence pipeline measures the legacy comprehension goal
and is pending refactor into output-quality evaluation under decision
[0053](design-decisions/0053-output-quality-tests.md).

### Equivalence metrics

| Metric                 | Meaning                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------- |
| Inventory parity       | Share of deterministic elements and relations represented exactly                     |
| Matrix coverage        | Share of source-derived behavior rows asked and answered                              |
| Behavior recall        | Share of source behaviors represented or explicitly unknown                           |
| Claim precision        | Share of substantive output claims supported by source                                |
| Unsupported claims     | Number of substantive claims with no source or packet evidence                        |
| Unknown calibration    | Share of declared unknowns that source also cannot determine                          |
| Reader agreement       | Share of rows where output-only and source-only readers agree                         |
| Redaction equivalence  | Share of secret-dependent rows equivalent after redaction                             |
| Run stability          | Byte-identical deterministic rows across repeated analysis runs                       |
| Runtime classification | Share of production callables and behavior nodes classified as observed or unobserved |
| Runtime observation    | Share of production callables and behavior nodes observed in the declared scenario    |
| Runtime mismatch       | Runtime rows contradicted by evidence                                                 |

### Source-free comprehension metrics

The source-free gate asks concrete repository questions over behavior, state
mutations, branch outcomes, error paths, type/config shapes, call chains, data
channels, and flows. The output-only reader sees generated output, query
surfaces, and the frozen packet only; source-only readers verify the answers.
This gate and its interview/equivalence pipeline measure the earlier
comprehension goal and are legacy pending the output-quality refactor from
decision
[0053](design-decisions/0053-output-quality-tests.md).

| Metric                   | Meaning                                                                  |
| ------------------------ | ------------------------------------------------------------------------ |
| Source-dependent answers | Fair questions whose answer requires source (`0` required)               |
| Branch-path recall       | Share of sampled branches/cases/paths represented or explicitly unknown  |
| State-mutation recall    | Share of sampled declarations, assignments, and mutations represented    |
| Error-path recall        | Share of sampled throws/catches/finally paths represented                |
| Type/config completeness | Share of sampled interfaces/aliases/classes/enums/config schemas exposed |
| Call-chain recall        | Share of sampled call targets linked to behavior/type definitions        |
| Flow path completeness   | Share of entry points with all bounded paths or explicit cutoffs         |
| Claim precision          | Share of substantive claims supported by generated evidence              |
| Unsupported claims       | Number of substantive claims without packet/output evidence (must be 0)  |
| Unknown calibration      | Share of declared unknowns source also cannot determine                  |
| Output/source agreement  | Share of sampled rows where output-only and source-only readers agree    |
| Run stability            | Byte-identical output, matrix, and packet hashes across repeated builds  |

Suggested thresholds are recorded per repository:

- source-dependent answers: 0;
- inventory parity: 100%;
- B2 callable coverage: 100% represented or explicitly unknown;
- deterministic branch, return, and error coverage: 100%;
- state-mutation, type/config, and call-chain recall: 100% or explicitly unknown;
- flow paths: bounded paths or explicit cutoff unknown for every entry point;
- claim precision: 100%;
- unsupported claims: 0;
- reader agreement: at least 95%;
- stable deterministic extraction across repeated runs;
- held-out repositories pass the same thresholds.

### Output-quality evaluation metrics (target direction)

Decision [0053](design-decisions/0053-output-quality-tests.md) defines output
tests as product-quality evaluations, not integration or e2e tests. An
output-only reviewer works from frozen generated output, queries, packets, and
rendered workbench surfaces; a separate source-only verifier checks
correctness. The report records how much of the declared codebase the reviewer
understood and judged, where key information was displayed or discoverable,
what was missing or hidden, and which refinements remain.

| Metric                     | Meaning                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Reviewer task completion   | Share of fair understanding, review, lineage, and capture tasks completed from output alone                |
| Key-information visibility | Share of task-critical facts displayed or discoverable with context in workbench, query, packet, or bundle |
| Missing or hidden info     | Task-critical facts present only in raw JSON, buried, missing, or unqualified                              |
| Source-dependent answers   | Fair reviewer answers that require source (must be 0)                                                      |
| Review judgment quality    | Precision and recall on seeded defects and reasoned judgments with cited evidence                          |
| Lineage clarity            | Directional boundary, ownership, processing, and explicit unknown correctness from output                  |
| Runtime-capture clarity    | Observed, inferred, unknown, and scenario-scoped capture steps understood without a live process           |
| Unsupported claims         | Substantive claims without output evidence (must be 0)                                                     |
| Unknown calibration        | Share of declared unknowns source also cannot determine                                                    |
| Refinement actionability   | Share of remaining-refinement suggestions that are concrete, evidenced, and trackable                      |
| Report reproducibility     | Byte-identical frozen input, report, and refinement list for the same output and versions                  |

Suggested target thresholds:

- fair reviewer tasks for the declared scope complete from output alone;
- key information displayed or discoverable with context, or recorded as an
  explicit output gap;
- source-dependent answers and unsupported claims: 0;
- seeded defect judgments cite evidence and keep AI hypotheses separate;
- unknown and missing-information handling remains explicit and calibrated;
- refinement suggestions are actionable and tracked until resolved;
- repeated evaluations of the same frozen output produce identical reports.

Legacy comprehension matrix thresholds and reports do not count toward the
output-quality gate.

### Review and lineage metrics

Decision [0051](design-decisions/0051-ai-generated-code-review-and-lineage.md)
adds a review gate over AI-generated fixtures with seeded defects and known
source-system-sink paths. Static lineage paths, boundary classification, and
deterministic review findings are implemented in generated output. The scoped
deterministic seeded-fixture gate is implemented:
`tests/seeded-review-validation.test.ts` runs the analyzer over the frozen
`review-signals` fixture and its committed expected-defect inventory
(`tests/fixtures/repositories/review-signals/expected-review-defects.json`) and
requires recall 1.0 and precision 1.0 against the inventory (every seeded
defect detected, zero unexpected deterministic review findings), supported
evidence with enum confidence and explicit unknowns, zero overclaim failures,
and identical findings across repeated and reversed-file analysis; the
`review-clean-control` fixture must produce zero deterministic review findings.
This gate is scoped to those fixtures: it does not satisfy the decision
[0053](design-decisions/0053-output-quality-tests.md) output-only reviewer
harness, which remains target direction, and it claims no complete codebase
quality or approval. The output-only reviewer sees generated output, query
surfaces, and frozen packets; source-only readers verify answers and findings.

| Metric                          | Meaning                                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| Source-dependent review answers | Fair review questions whose answer requires source (`0` required)                            |
| Source/sink classification      | Share of sampled boundaries classified with correct direction and target or explicit unknown |
| Lineage path completeness       | Share of entry points with source → processing → sink paths or explicit unresolved markers   |
| Boundary-crossing correctness   | Share of sampled crossings with correct source/sink role and owner                           |
| Duplicated-behavior detection   | Precision and recall on seeded duplicated or scattered behavior                              |
| Boundary-defect detection       | Precision and recall on seeded bad, bypassed, or leaking boundaries                          |
| Logic-quality detection         | Precision and recall on seeded inefficient, accidental, or inconsistent logic                |
| Finding actionability           | Share of review findings a reviewer judges worth investigating                               |
| Unsupported findings            | Review findings without generated evidence (must be 0)                                       |
| Unknown calibration             | Share of declared unresolved crossings source also cannot determine                          |

Suggested target thresholds:

- source-dependent review answers: 0;
- source/sink classification and boundary-crossing correctness: 100% or
  explicitly unknown;
- lineage path completeness: every entry point has paths with explicit
  unresolved markers, and any future limit cutoff is explicit;
- unsupported findings: 0;
- seeded-fixture gate: recall 1.0 and precision 1.0 against the committed
  expected-defect inventory, zero unexpected deterministic review findings on
  the seeded fixture, and zero deterministic review findings on the clean
  control (implemented for the scoped fixture gate above);
- repeated analysis produces identical lineage paths, findings, and packet
  hashes.

### Runtime capture metrics (scoped seeded-capture gate implemented; deeper internal metrics target direction)

Decision
[0052](design-decisions/0052-interactive-runtime-capture.md) adds scenario-scoped
runtime capture. Entry-surface capture, static linkage, the first `REV-004`
divergence rule, and read routes are implemented. The scoped deterministic
seeded-capture gate is implemented:
`tests/seeded-capture-review-validation.test.ts` runs the analyzer over the
frozen `review-capture` fixture, whose queue handler carries the duplicated
behavior and boundary defects in
`tests/fixtures/repositories/review-capture/expected-capture-defects.json`,
validates and replays the committed promoted capture under
`review-capture/scenarios/SCN-review-capture/` without a live process, links
its observations through `RuntimeCaptureStaticIndex`, recomputes `REV-004`
only for the concrete missing-match observation, and requires scoped recall
1.0 and precision 1.0 with zero unexpected deterministic or runtime findings,
supported evidence with explicit entry-surface unknowns, and identical static
findings, linkage, and runtime findings across repeated and reversed-file
analysis. The `review-capture-clean` fixture and the existing
`review-clean-control` fixture must produce zero deterministic review findings
and zero `REV-004` findings. This gate is scoped to those fixtures and to
entry-surface capture only: it does not satisfy the decision
[0053](design-decisions/0053-output-quality-tests.md) output-only reviewer
harness, claims no internal callable, branch, state, or sink observation, and
claims no codebase or runtime completeness. Deeper internal metrics below
remain target direction. Measure it separately from static comprehension:

| Metric                   | Meaning                                                                                        |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Static/runtime agreement | Share of observed calls, branches, and crossings confirmed or contradicted by the static model |
| Divergence quality       | Precision and recall on seeded dead behavior, unexpected paths, and resolved unknowns          |
| Capture reproducibility  | Identical overlay, findings, and replay output for the same captured session set               |
| Unobserved honesty       | Share of unobserved behavior labeled inferred or unknown rather than observed                  |
| Redaction safety         | Secrets, raw bodies, or payload values persisted in capture artifacts (must be 0)              |
| Sandbox cleanup          | Captured sessions that stop, clean up, and reset state without leaked process or side effect   |
| Console usability        | Fair review tasks completed from the workbench without source or CLI use                       |

These metrics are measured only for the declared scenario and must never be
reported as complete runtime behavior.

## Leading indicators

- The workbench opens on Map with no curated model present.
- Every generated node cites provenance.
- Unknowns are visible rather than hidden.
- Source → processing → sink questions are answerable from generated output
  with directional boundary labels.
- Review findings expose concrete quality risks with evidence rather than
  analyzer noise.
- Snapshot comparison shows meaningful architecture, boundary, lineage, and
  finding change across LLM code iterations.
- AI can be removed without changing deterministic output.
- No generated record claims approval.

## Anti-metrics

Avoid:

- number of generated pages;
- number of generated findings without triage;
- LLM token usage;
- percentage of text generated by AI;
- “spec completeness” without defined evidence;
- lines of formal code without a property list.

## Experiments

### Experiment 1: unfamiliar repository

Give an engineer an unfamiliar TypeScript repository. Compare time to explain
its architecture with and without the workbench Map.

### Experiment 2: curated versus generated

Compare maintenance effort and drift between a hand-authored architecture model
and the generated architecture for the same repository over several commits.

### Experiment 3: finding quality

Have maintainers triage deterministic findings. Measure accepted, rejected, and
needs-investigation rates.

### Experiment 4: AI without authority

Test whether AI explanations cite valid evidence and whether invalid references
are rejected. Compare review confidence with and without AI.

### Experiment 5: source-free comprehension

Give an output-only reader generated spec, workbench, query, and packet surfaces
and forbid source access. Ask concrete behavior, state, branch, error, type/config,
and flow questions derived from source. A judge verifies correctness and marks
any fair question needing source as a failure. `version: validated` requires
zero source-dependent answers and construct-level thresholds.

### Experiment 6: output/code equivalence

Use the source-derived matrix and answer it with an output-only reader and a
source-only reader. Score agreement, recall, precision, unsupported claims,
question-area coverage, and unknown calibration. The matrix compares raw
analysis IR and an independent callable census against generated output.
Validated interview reports must pass every matrix threshold, cover every
required area, and reach at least 95 percent source agreement.

Run the experiment on:

- this repository;
- held-out repositories;
- repeated runs of the same snapshot;
- B2 callables with branches, returns, throws, async boundaries, and secret-like
  literals.

The experiment fails when large behavior areas are absent, when claims are
unsupported, or when redacted literals leak into output.

### Experiment 7: AI-generated code review and source-system-sink lineage

Generate or select fixture repositories with known review defects: duplicated
or scattered behavior, wrong or bypassed boundaries, direct I/O from the wrong
owner, inefficient or accidental logic, and inconsistent error/state/type/config
handling. Add entry points with known source → processing → sink paths,
including at least one unresolved or truncated path.

Give an output-only reviewer generated spec, workbench, query, and packet
surfaces and forbid source access. Ask both concrete comprehension questions
and review questions:

- what does this behavior do, and is the same behavior implemented elsewhere?
- where does this input enter, how is it processed or mutated, and where does it
  leave?
- which components cross which boundaries, and does any path bypass an expected
  boundary?
- which findings are actionable, which are noise, and which paths are unknown?

The experiment fails when a fair review question needs source, when a seeded
defect is invisible or an unresolved path is hidden, when findings are
unsupported, or when source/sink direction is ambiguous.

### Experiment 8: interactive runtime capture

Run a seeded repository with duplicate behavior, a hidden dynamic path, and a
wrong boundary in a declared scenario. Have a reviewer launch capture from the
workbench, drive the console through a short stateful session, and judge the
overlay without reading source.

Measure whether the reviewer finds observed versus unobserved behavior,
static/runtime divergence, and unresolved capture steps. The experiment fails
when capture cannot run only in the sandbox, when the scenario leaks secrets or
side effects, when unobserved behavior is shown as observed, when replay differs
from the captured session, or when the reviewer needs the source to explain a
fair trace question.

### Experiment 9: output-quality evaluation refactor

Run frozen output from seeded AI-generated repositories with review defects,
directional lineage paths, hidden-information cases, and runtime-capture
scenarios where capture exists. Have output-only reviewers complete
understanding, defect-judgment, lineage, and capture tasks from the generated
spec, queries, packets, and rendered workbench surfaces. They record where each
task-critical fact appeared, what was missing or hidden, any unsupported claim,
and what refinements remain. A separate source-only verifier checks
correctness.

Measure task completion, key-information visibility and discoverability,
source agreement, unsupported claims, unknown calibration, refinement
actionability, and report reproducibility. The experiment fails when output
tests only measure comprehension or record presence, when key information
exists in JSON but is not surfaced for the reviewer, when a fair task requires
source, when legacy comprehension gates are reported as new-goal success, or
when remaining refinements are not actionable or tracked.

## External validation

Results for `boring`, `llm-ruler`, and `TiCrafter` are recorded in
[Generated spec validation](validation/generated-spec-validation.md).

Measured outcomes:

- analysis: 2.20s to 54.58s;
- graph depth 2 median: 1ms to 4ms;
- graph depth 4 median: 1ms to 8ms;
- deterministic output: yes;
- original repositories modified: no.

## Success criteria

- Behavior-derived conceptual architecture is coherent for a real repository.
- Concrete behavior, state, branch, error, type/config, and flow questions are
  answerable from output alone with zero source reads.
- A reviewer can answer where information enters, how the system processes it,
  and where it leaves, with clear directional source and sink boundaries.
- Review output surfaces duplicated behavior, bad boundaries, inefficient
  logic, and inconsistencies from generated evidence.
- Entry points and branch-aware flows are useful without manual modeling.
- Findings have actionable evidence.
- Snapshots reproduce deterministically.
- Workbench and query consume conceptual architecture plus explicit implementation mappings.
- Removing AI does not break analysis or review.
- A source-derived equivalence matrix passes A and B2 thresholds.
- An ingested runtime artifact adds level C rows with explicit observed and
  unobserved behavior for a declared scenario.
- Anonymous and test/fixture callables are classified rather than silently missing.
- Output-only and source-only readers agree on in-scope behavior.
- Secret-like literals are redacted before persistence and delivery.
- Output-quality evaluation tasks for the declared scope are completable from
  displayed output, key information is discoverable, and remaining refinements
  are reported and tracked.

## Failure criteria

- Generated output requires hand correction to be useful.
- Conceptual hierarchy is directory-derived, arbitrary, or unstable across renames.
- Findings are mostly noise.
- Review findings are unsupported, hide unresolved paths, or confuse source and
  sink boundaries with internal components.
- Workbench depends on curated spec sources.
- Generated records imply approval or completeness.
- The product only works for HTTP services.
- The interview validates without matrix coverage.
- Output tests are treated as integration or e2e tests, measure only
  comprehension or record presence, ignore whether key information is
  displayed, or leave refinements untracked.
- Legacy comprehension reports are treated as output-quality validation for the
  review, lineage, and runtime-capture goal.
- A report claims operational completeness outside its declared scenario.
- Output-only and source-only readers disagree on in-scope behavior.
- Normalized behavior expressions leak secret-like literals.
- Output tests measure only comprehension or data presence while ignoring
  displayed information, review judgment, or remaining refinements.
- Legacy comprehension reports or matrices are presented as output-quality
  validation for the new goal.
