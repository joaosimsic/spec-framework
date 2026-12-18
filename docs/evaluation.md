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
[0053](design-decisions/0053-output-quality-tests.md) refactored the legacy
comprehension interview/equivalence pipeline into the output-quality harness
(checklist 7.2) for the review, lineage, and runtime-capture goal; the
elaborated reviewer-task rubric was defined in checklist 7.3, seeded
reviewer and hidden-information fixtures landed in checklist 7.7, and
calibration thresholds remain checklist 7.8. They measure whether a reviewer can understand and judge
the codebase from frozen output and workbench surfaces, whether key information
is displayed or discoverable, what remains unsupported or hidden, and which
refinements are left.

## Primary outcomes

| Outcome                   | Measurement                                                                                                                        |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Source-free comprehension | Share of fair comprehension questions answerable from output alone with zero source reads                                          |
| Source-free review        | Share of seeded review defects found and judged from output alone with zero source reads                                           |
| Review defect detection   | Precision and recall on duplicated behavior, bad boundaries, inefficient logic, inconsistencies                                    |
| Boundary/lineage clarity  | Share of source→processing→sink paths answerable from output with correct direction/endpoints                                      |
| Architecture accuracy     | Generated subsystem/component hierarchy and ownership match repository behavior                                                    |
| Code traceability         | Percentage of generated elements linked to files and symbols                                                                       |
| Behavior completeness     | Share of callables with complete declarations, control flow, calls, state, returns, errors                                         |
| Type/schema completeness  | Share of interfaces, type aliases, class shapes, enums, values, and config schemas exposed                                         |
| Flow coverage             | Percentage of entry points with bounded branch-aware paths and explicit truncation unknowns                                        |
| Uncertainty visibility    | Percentage of unresolved calls, ambiguous edges, limits, and missing tests reported                                                |
| Diagnostic usefulness     | Percentage of deterministic findings accepted for investigation                                                                    |
| Snapshot determinism      | Byte-identical output for the same commit and analyzer, schema, rule, prompt, model, and renderer versions with canonical ordering |
| Review time               | Time to answer “what does this system do and where should I look?” without source                                                  |
| Output quality evaluation | Share of real reviewer tasks completed from displayed output with refinements tracked                                              |
| Migration completeness    | Curated spec reads removed from workbench and query paths                                                                          |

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

The A/B2/C equivalence levels, matrix, and metrics below are the retired
legacy comprehension measurement: the matrix code, its thresholds, and its
report surface were deleted by the 7.2 harness refactor under decision
[0053](design-decisions/0053-output-quality-tests.md), and no legacy matrix or
report counts toward the output-quality gate. They are kept here only as the
historical record of what the old pipeline measured.

### Equivalence metrics (legacy, retired)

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

### Source-free comprehension metrics (legacy, retired)

The source-free gate asks concrete repository questions over behavior, state
mutations, branch outcomes, error paths, type/config shapes, call chains, data
channels, and flows. The output-only reader sees generated output, query
surfaces, and the frozen packet only; source-only readers verify the answers.
This gate and its interview/equivalence pipeline measured the earlier
comprehension goal; they were retired by the output-quality refactor from
decision
[0053](design-decisions/0053-output-quality-tests.md) (checklist 7.2), and
stored legacy reports are marked old-goal evidence under checklist 7.11.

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

The legacy suggested thresholds recorded per repository (100% inventory
parity and B2 coverage, 100% question coverage, and at least 95% reader
agreement) were comprehension gates of the deleted matrix pipeline. They are
retired with it and do not count toward the output-quality gate; the current
gate rules are the zero/complete/deterministic rules in the output-quality
metrics section above, and any further numeric calibration thresholds are
checklist 7.8.

### Output-quality evaluation metrics (harness implemented; discoverability measurement, refinement tracking, metric tracking, real-repository runs, and numeric calibration pending)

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

### Real-reviewer task rubric (checklist 7.3)

The canonical rubric is the topic catalog in `src/interview/quality.ts`. Every
topic maps to one existing reviewer-task category and states a source-free
prompt template, the key information and surface location the reviewer must
locate, the cited packet evidence required, and per-topic assessment criteria.
A recorded task set carries one task per topic: its `topic` must match the
catalog category, its prompt must be answerable from correct generated output
alone with no source paths, lines, or extensions, and its `key_information`
must name at least one fact with a `surface_location`. Responses cite packet
`evidence_sections` for substantive claims and record
`information_gaps`/`explicit_unknowns` instead of certainty.

Coverage is enforced when tasks are recorded: missing applicable topics reject
recording with the missing topic ids named, rather than silently scoring an
empty category. Every topic is applicable except runtime-capture, which is
required only when the declared scope names a runtime capture scenario (the
scope text includes "runtime capture" or "capture") and is rejected when no
capture scenario is declared. A runtime task must name the declared scenario
in its prompt and never claims completeness beyond that scenario.

Assessment criteria are stored per topic in the catalog and applied uniformly:
**fair** only when correct generated output alone could answer the topic (a
fair task requiring source is an output-quality failure, never hidden);
**completed** only when the response answers with cited packet sections,
located key information, and explicit gaps/unknowns; **not_completed** when it
omits or overclaims, requiring an improvement suggestion;
**not_answerable_from_output** with `fair=false` when no correct output could
determine the topic, naming the missing surface instead of recording completion.

| Topic                                 | Category              | Reviewer must produce without source                                                                                                    | Key information / surface                                                                           | Evidence                                  |
| ------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `understanding-architecture`          | understanding         | Components, ownership, and relationships for the declared scope                                                                         | A component, owner, or relationship fact at `packet:architecture` / `packet:relations`              | Cited architecture and relations sections |
| `understanding-behavior`              | understanding         | What in-scope behavior does: inputs, outputs, side effects                                                                              | A behavior input, output, throw, or side-effect fact at `packet:behavior-summary`                   | Cited behavior contract sections          |
| `understanding-state`                 | understanding         | State reads, writes, mutations, and ordering in scope                                                                                   | A state read/write/mutation fact at `packet:behavior-summary`, `packet:flows`, or `packet:unknowns` | Cited state sections                      |
| `understanding-branches-flows`        | understanding         | Branch-aware flows: conditions, cases, truncated paths                                                                                  | A branch condition, case outcome, or flow step at `packet:flows`                                    | Cited flow sections                       |
| `understanding-errors`                | understanding         | Error paths: failures, handling, propagation                                                                                            | A throw, catch, or failure fact at `packet:behavior-summary` / `packet:flows`                       | Cited error-path sections                 |
| `understanding-types-config`          | understanding         | Types and configuration: shapes, defaults, constraints                                                                                  | A type/config definition fact at `packet:types`                                                     | Cited type definition sections            |
| `understanding-data`                  | understanding         | Data handled: access, channels, stores, transformations                                                                                 | A data access or transformation fact at `packet:behavior-summary` / `packet:directional-boundaries` | Cited data sections                       |
| `review-duplicated-behavior`          | review-judgment       | Judge duplication from compared behaviors (`duplicate_behavior`)                                                                        | Compared behavior facts at `packet:findings` / `packet:behavior-summary`                            | Cited comparison sections                 |
| `review-scattered-behavior`           | review-judgment       | Judge scatter across unrelated owners (`scattered_behavior`)                                                                            | Scattered behavior and owner facts at `packet:directory` / `packet:relations`                       | Cited owner sections                      |
| `review-bad-boundaries`               | review-judgment       | Judge wrong, mixed, bypassed, or leaking boundaries (`boundary_violation`, `boundary_bypass`, `unclear_ownership`, `unknown_boundary`)  | A crossing and owner fact at `packet:directional-boundaries`                                        | Cited crossing sections                   |
| `review-inefficient-logic`            | review-judgment       | Judge inefficient or accidental logic and indirection (`logic_inefficiency`)                                                            | Repeated-work or indirection facts at `packet:findings`                                             | Cited logic sections                      |
| `review-inconsistent-handling`        | review-judgment       | Judge inconsistent state/error/type/config/data handling (`consistency_drift`)                                                          | Compared handling facts at `packet:findings` / `packet:types`                                       | Cited comparison sections                 |
| `lineage-source-processing-sink`      | lineage               | Trace source boundary → processing/state steps → sink boundary (`unexpected_lineage`); unresolved/truncated steps are explicit unknowns | Source, step, and sink facts at `packet:lineage`                                                    | Cited lineage sections                    |
| `runtime-capture-interpretation`      | runtime-capture       | Interpret capture for the declared scenario only: observed vs inferred vs unknown distinct, never complete runtime behavior             | An observed/inferred/unknown step fact at `packet:runtime-summary`                                  | Cited runtime sections                    |
| `information-display-key-information` | information-display   | Locate where each key fact is displayed/discoverable, or record it as a missing/hidden gap                                              | Surface location named, or explicit absence, at `packet:workbench-view`                             | Cited sections per located fact           |
| `honesty-calibration-unknowns`        | honesty-calibration   | List unsupported/undetermined claims as explicit unknowns or gaps, never certainty                                                      | An unsupported-point fact at `packet:unknowns` / `packet:evidence-labels`                           | Cited unknown sections                    |
| `refinement-usefulness-improvements`  | refinement-usefulness | Name one concrete, evidenced output improvement, or justify that none is needed                                                         | The improvement and task evidence it closes, at `packet:workbench-view`                             | Cited sections for the gap closed         |

This rubric does not decide the sibling items: numeric calibration thresholds
beyond the 0053 zero/complete/deterministic gate (7.8), the
display/discoverability measurement method (7.5), or the refinement ledger
(7.6). Seeded reviewer and hidden-information fixtures binding defects to
these topics landed separately in checklist 7.7. The full role/prompt polish
beyond the rubric text landed in checklist 7.4: the output-only reviewer and
source-only verifier prompts and tool permissions, the orchestrator and
validator prompts, the command templates, the
`spec_interview_*`/`spec_validate_*` tool descriptions, and the report writers
now enforce reviewer/verifier separation by permissions and frame every
evaluation and gate outcome as scoped quality evidence only, never approval
or a verdict on the codebase.

### Legacy interview/equivalence inventory (checklist 7.1, decision 0053)

Status: 7.1 inventory, completed by the 7.2 refactor. This section classified
the comprehension interview/equivalence/validation pipeline against decision
[0053](design-decisions/0053-output-quality-tests.md), which amends
[0032](design-decisions/0032-interview-validation-pipeline.md),
[0038](design-decisions/0038-behavioral-equivalence.md), and
[0039](design-decisions/0039-source-derived-equivalence.md) for the review,
lineage, and runtime-capture goal of
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md) and
[0052](design-decisions/0052-interactive-runtime-capture.md). The pipeline
inventoried below was **legacy pending refactor** at inventory time; the 7.2
refactor implemented the classifications for the harness surface (see the
completion note at the end of this paragraph block), so the tables below read
as the pre-refactor record. No legacy report, matrix, or gate counts toward
the new harness. The inventory itself changed documentation only; the
refactor, task rubric (7.3), full role/prompt polish (7.4, completed), numeric
thresholds (7.8), hidden-information fixtures (7.7, implemented after this
inventory), and stored-report marking (7.11, implemented; see the stored
reports section below) are separate items.
Where a replacement is needed, this inventory references the 0053 quality
dimensions (reviewer understanding, review quality, lineage clarity,
runtime-capture clarity, information display, honesty and calibration, and
refinement usefulness) and the target metrics above; it invents no new task,
field, or number. The 7.2 refactor implemented the classifications below for
the harness surface: frozen bindings, hashes, staleness, bounded packet and
source access, read receipts, output-only reviewer / source-only verifier
separation, evidence citations, deterministic report rendering, and the
refinement-suggestion loop are preserved, while comprehension anchors, matrix
rows, the 14-criterion gate, the census claim catalog, awareness metrics, and
legacy thresholds are deleted and replaced by reviewer tasks and the
quality-dimension report. The elaborated task rubric was defined in checklist
7.3 (see the rubric section above). The full role/prompt polish landed in
checklist 7.4 (permission-enforced output-only reviewer / source-only verifier
separation, aligned orchestrator and validator prompts, commands, tool
descriptions, and report writers that never frame an outcome as approval or a
verdict). Seeded reviewer and hidden-information fixtures were implemented
in checklist 7.7. Still target/pending: the display/discoverability
measurement method (7.5), the refinement tracking ledger (7.6), and numeric
calibration thresholds beyond the 0053 zero/complete/deterministic rules
(7.8). Stored legacy reports are marked and excluded in checklist 7.11.

Classification key, tied to decision
[0053](design-decisions/0053-output-quality-tests.md):

- **Keep** — frozen packet/output binding, hashes, staleness detection,
  bounded evidence access, output-only/source-only separation, evidence
  citations, deterministic reproduction, and the refinement-suggestion loop
  stay (0053, "Frozen-output binding … remain required" and "keep the frozen
  packet/output, source-only oracle, evidence citations, staleness detection,
  and refinement-suggestion mechanism").
- **Rewrite** — comprehension questions, matrix rows, criteria, report
  fields, gates, prompts, and agent roles are replaced with reviewer,
  lineage, and runtime-capture tasks and quality-dimension reports (0053,
  "replace comprehension-only questions, matrix rows, thresholds, report
  fields, gates, prompts, and agent roles …").
- **Delete** — superseded comprehension matrix and criteria code, prompts,
  tests, documentation, and stored-report assumptions were removed in the
  refactor migration (checklist 7.11, completed) instead of kept as a second
  path
  (0053, "remove superseded … " and "Never keep the old comprehension
  pipeline … as permanent dual paths").
- Split rows are used where the mechanism is kept but the content is
  rewritten or deleted.

Coverage claim: every file under `src/interview/` (11 files) and
`src/equivalence/` (5 files), the interview/equivalence surface in
`plugin/opencode/src/interview-tools.ts`, `agents.ts`, `commands.ts`,
`tools.ts`, and `index.ts`, the wiring in `src/plugin/service.ts`,
`src/plugin/index.ts`, and `src/cli.ts`, the consumed
`src/refinement/*` frozen-packet infrastructure, the inventoried tests and
fixtures, and the stored-report layout were cross-checked by grep
(`InterviewService`, `InterviewGateService`, `EquivalenceMatrix`,
`spec_interview`, `spec_validate`, `spec_equivalence`, and the fixture
names) so that no file or symbol in that set is left unclassified.

#### `src/interview/*` — services, validation, consistency, store, schemas, criteria, types

| Artifact (path and symbol)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Class                                                                               | Rationale (decision 0053)                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/interview/service.ts` — `InterviewService.start` (analyze, build frozen packet via `WorkbenchPacketBuilder`, build matrix, `output_hash` binding, phase `questions`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Split: keep binding, rewrite content                                                | Keep frozen packet/output binding and hashes [F]; the A/B2/C matrix it freezes is comprehension content to rewrite/delete [T/D].                                                                                        |
| `src/interview/service.ts` — `recordQuestions`, `buildQuestions` (5 `COMPREHENSION_QUESTIONS` anchors from `src/comprehension/questions.ts` plus 3–5 dynamic questions), written `questions.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Delete anchors, rewrite dynamic                                                     | Fixed comprehension anchors and `matrix_row_ids` coverage are superseded comprehension questions [D/T]; dynamic reviewer tasks belong to checklist 7.3 [N].                                                             |
| `src/interview/service.ts` — `packetManifest`, `packetIndex`, `packetSection`, `gradingContext`, `gradingSection`, `presentPacket`, `packetReceipts` over `packet/presented/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Keep mechanism, rewrite content                                                     | Bounded frozen-packet access and read receipts [F/S]; interview section content is rewritten for reviewer tasks.                                                                                                        |
| `src/interview/service.ts` — `recordAnswers`, `InterviewConsistency.verify` call site, written `answers.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Rewrite                                                                             | Answer/claim fields are comprehension-shaped; keep only completeness and citation checks. Replacement task fields: 7.2/7.3 [N].                                                                                         |
| `src/interview/service.ts` — `sourceReviewRows`, `recordSourceReview`, `sourceSample`, written `source-review.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Rewrite                                                                             | Keep source-only oracle separation and bounded sample [S]; verdict/comparison fields and the matrix-row sample are rewritten for source verification of reviewer tasks.                                                 |
| `src/interview/service.ts` — `recordAssessment`, `buildReport`, `metrics`/`correctnessScore` (`output_awareness`, `question_awareness`, `coverage`, `overall` / 4), `InterviewReportWriter.write` call                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Rewrite, delete metrics                                                             | Report fields and awareness metrics measure comprehension, not 0053 quality dimensions [T]; new schema is 7.2/7.4 [N].                                                                                                  |
| `src/interview/service.ts` — `artifact`, `report`, `sourceList`, `sourceRead`, `sourceSearch`, `equivalence`, `status` views                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Rewrite                                                                             | View transport stays thin; artifact/report content and the frozen `EquivalenceReport` view are rewritten [T].                                                                                                           |
| `src/interview/service.ts` — `persist`/`hydrate` (`InterviewState` v1 to `state.json`), `ensureOutputUnchanged`, `outputHash`, `matrixHash`, `equivalenceRef`, `sourceReviewRef`, `coverage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Split: keep staleness, delete state                                                 | Keep hash/staleness detection [F]; v1 state, matrix ref/coverage bindings assume the legacy report layout [D].                                                                                                          |
| `src/interview/gate-service.ts` — `InterviewGateService.start`, `context`, `matrix`, `sourceReview`, `packetSection`, `reportSource*` readers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Rewrite                                                                             | Independent second reading is kept as a mechanism [S]; report/matrix/source-review content is legacy comprehension evidence [T/D].                                                                                      |
| `src/interview/gate-service.ts` — `record`, `bindingState`, `currentReport`, `currentViewHash`, `storedManifest`, batch read receipts, `InterviewReportWriter.writeValidation` call                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Split: keep receipts, rewrite gate                                                  | Keep answerer-receipt and cited-section-read enforcement [F/S]; the validated/rejected gate and its criteria are rewritten [T].                                                                                         |
| `src/interview/validation.ts` — `InterviewValidation.validateQuestions` (Ajv `QUESTIONS_SCHEMA`, `categoryMatches`, leakage check, evidence check, `EquivalenceMatrix.coverage` 100% required-area gate), `validateAnswers`, `validateAssessment`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Rewrite, delete matrix gate                                                         | Keep evidence-before-question and completeness checks as mechanisms [S]; question categories, row-coverage gate, and grade fields are comprehension content [T/D].                                                      |
| `src/interview/validation.ts` — `validateSourceReview` (excerpt-in-source, expected-excerpt-in-row, verdict/comparison consistency, whole-anchor unknown evidence)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Keep checks, rewrite rows                                                           | Source-evidence verification is the kept source-oracle mechanism [S]; rows/sample policy are rewritten with the new tasks [T].                                                                                          |
| `src/interview/validation.ts` — `validateGate` (recomputes packet-view/matrix/source-agreement bindings; fails validated gates on source-dependent answers, missing matrix coverage, failed matrix thresholds, agreement &lt; 95, and any criterion &lt; `GATE_PASS_SCORE`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Split: keep recomputation, delete gate                                              | Recomputing frozen bindings is kept [F]; the 95% agreement gate, matrix-threshold gate, and criterion pass mark are comprehension gates to delete/rewrite [D/T] (new thresholds: 7.8) [N].                              |
| `src/interview/validation.ts` — private `checkSuggestion`, `checkEvidenceList`, `evidenceText`, `coversAnchor`, `leakage`, `comparisonFor`, `normalize`, `check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Keep mechanisms                                                                     | Evidence existence, suggestion evidence, and prompt-leakage checks are bounded-evidence/citation mechanisms [S]; their row/question inputs are rewritten by callers.                                                    |
| `src/interview/consistency.ts` — `INTERVIEW_CLAIM_KEYS` (30 literal census keys plus `relationships.&lt;type&gt;`), `INTERVIEW_REQUIRED_CLAIMS` (per-anchor required claims), `InterviewConsistency.verify`/`expected`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Rewrite, delete key catalog                                                         | Canonical claim-value checking is a kept citation mechanism [S]; the census key catalog and anchor requirements measure comprehension counts [T/D].                                                                     |
| `src/interview/source-agreement.ts` — `SourceAgreement.compute`, `hardContradiction`, `matches`, `percentage` (`represented`/`redacted_equivalent` matched statuses)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Rewrite, delete 95% gate use                                                        | Output/source agreement calculation supports the kept source-only verifier [S]; agreement against A/B2 row statuses and its 95% validated threshold are legacy [T/D] (7.8) [N].                                         |
| `src/interview/store.ts` — `InterviewStore` (`validReportId`, `reportDirectory`, `reportPath`, `statePath`, `createReport`, `readReport`, `writeState`, `readState`, `updateStatus`, `list`, `writeJson`, registry `index.json` upsert)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Rewrite mechanism, delete layout assumption                                         | JSON store/registry mechanics can be reused; the `.spec/interviews/&lt;report-id&gt;/` v1 layout is legacy old-goal evidence (see stored reports) [D].                                                                  |
| `src/interview/report-writer.ts` — `InterviewReportWriter.write`, `markdown` (status, awareness, equivalence coverage, source agreement, questions/answers/grades tables, suggestions)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Rewrite                                                                             | Deterministic rendering is kept as a mechanism [F]; every field shown is a comprehension report field [T] (schema: 7.2/7.4).                                                                                            |
| `src/interview/report-writer.ts` — `writeValidation`, `validationMarkdown`, `reviewLines`, `actionableLines`, `suggestionLines`, `cell`, `writeText`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Split: keep suggestion loop, rewrite gate report                                    | Improvement-suggestion rendering supports the kept refinement loop [R]; validation verdict/criteria rendering is rewritten [T].                                                                                         |
| `src/interview/schemas.ts` — `QUESTIONS_SCHEMA` (v1, 3–5 questions, `category` enum, prompt ≤ 300, `evidence` 1–20, `matrix_row_ids` min 1), `ANSWERS_SCHEMA` (5–10 answers, answer ≤ **4000 chars**, `claims`, `evidence_sections` 1–20), `ASSESSMENT_SCHEMA` (grades 5–10, score 0–4, suggestions 0–12 with target/effort/risk enums), `SOURCE_REVIEW_SCHEMA` (`sample_policy` const, rows ≤ 5000, excerpts ≤ 500/1000, answer ≤ 2000), `VALIDATION_SCHEMA` (v1, verdict `validated`/`rejected`, exactly 14 criteria scored 0–4, reasons, suggestion reviews); bounded-string lengths (title 200, why/change/expected 2000, note 1000, summary 2000, reason 500)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Split per schema: keep bounds/citation shape, rewrite fields, delete matrix binding | Payload bounds and evidence-object shape are kept hygiene mechanisms [S]; `matrix_row_ids`, category enum, verdict/criteria fields, and question/grade payloads are rewritten [T/D]. New schema: 7.2/7.4 [N].           |
| `src/interview/criteria.ts` — `GATE_CRITERIA` (14: `gap-still-present`, `answer-improvement`, `implementation-worth`, `evidence-strength`, `scope-safety`, `novelty`, `structural-coverage`, `behavior-recall`, `claim-precision`, `answer-consistency`, `contract-completeness`, `unknown-calibration`, `output-source-agreement`, `run-stability`), `GATE_CRITERION_ANCHORS` (five anchors, scores 0–4, per criterion), `GATE_CRITERION_PROMPT`, `GATE_PASS_SCORE = 2`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Delete as gate, rewrite concepts                                                    | The 14 comprehension criteria, their anchors, and the pass mark are superseded criteria code [D]; only 0053 dimensions (evidence strength, unknown calibration, run stability) carry over as concepts into 7.3/7.8 [N]. |
| `src/interview/criteria.ts` — `QUESTION_CATEGORIES` (8: `purpose`, `composition`, `responsibilities`, `interactions`, `boundaries`, `data_and_externals`, `behavior`, `runtime`), `SUGGESTION_TARGETS`/`SUGGESTION_EFFORTS`/`SUGGESTION_RISKS`, `ANSWER_CORRECTNESS` (`correct`, `partial`, `incorrect`, `unanswerable`, `unfair`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Rewrite                                                                             | Question categories and correctness scale are comprehension-shaped [T]; suggestion target/effort/risk enums are rewritten while keeping the refinement loop [R/T].                                                      |
| `src/interview/types.ts` — keep-shaped aliases: `InterviewPacketSection`/`InterviewPacketManifest`/`InterviewPacketSectionView` (= `PacketManifestSection`/`PacketManifest`/`PacketSectionView`), `InterviewSourceListView`/`ReadView`/`SearchView` (= refinement source views), `QuestionEvidence`, `InterviewPacketViewRef` (hash/manifest path/bytes/sections read)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Keep                                                                                | These name the kept frozen-packet and bounded-source mechanisms [F/S] unchanged.                                                                                                                                        |
| `src/interview/types.ts` — legacy-shaped types: `InterviewPhase` (`questions`/`answers`/`assessment`/`reported`), `InterviewStatus` (`interviewed`/`validated`/`rejected`/`stale`), `QuestionKind` (`anchor`/`dynamic`), `InterviewQuestion`, `InterviewAnswer`, `InterviewClaim`, `InterviewGrade`, `InterviewSuggestion`, `InterviewMetrics`, `InterviewSourceVerdict`/`Comparison`/`SamplePolicy`/`ReviewRow`/`Review`, `InterviewSourceAgreement[Mismatch]`, `InterviewSourceReviewRef`, `InterviewSourceRowView`, `InterviewEquivalenceRef`, `InterviewReport` (**v1**), `InterviewState` (**v1**), `InterviewRegistryEntry`/`InterviewRegistry` (**v1**), `InterviewQuestionPayload`/`AnswerPayload`/`AssessmentPayload` (v1), `ValidationCriterion`, `ValidationSuggestionReview`, `ValidationGate` (**v1**: verdict, `packet_view_hash`, `matrix_hash`, summary, criteria, reasons, suggestion reviews), view types (`InterviewStatusView`, `InterviewReportView`, `InterviewArtifactView`, `InterviewGradingContextView`, `ValidationStartView`, `ValidationContextView`, `ValidationView`), `ActiveInterview`, `InterviewServiceOptions`, `ValidationGateServiceOptions` | Rewrite/delete with schema                                                          | All v1 report/state/registry/payload/gate shapes encode the comprehension goal and its stored layout [T/D]. Replacement report schema: 7.2/7.4 [N].                                                                     |
| `src/interview/index.ts` — facade re-exporting services, criteria constants, and types                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Rewrite                                                                             | Keep the facade pattern; delete/replace exports as implementations are removed in 7.11 [D].                                                                                                                             |

#### `src/equivalence/*` — matrix, source, report, types

| Artifact (path and symbol)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Class                                        | Rationale (decision 0053)                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/equivalence/types.ts` — `EquivalenceLevel` (`A`/`B2`/`C`), `EquivalenceStatus` (incl. `redacted_equivalent`), `EquivalenceScope`, `EquivalenceRow`, `EquivalenceArea`, `EquivalenceMetrics` (incl. `by_level`), `EquivalenceCoverage`, `EquivalenceThresholds`, `EquivalenceRuntimeEvidence`, `EquivalenceReport` (**v4**)                                                                                                                                                                                                                                                                                                                           | Delete                                       | The A/B2/C row/area/metric schema is the superseded comprehension matrix [D]. 0053 quality dimensions and target metrics above replace it conceptually; new schema: 7.2/7.4 [N].                                  |
| `src/equivalence/types.ts` — `EQUIVALENCE_THRESHOLDS`: `inventory_parity` 100, `b2_callable_coverage` 100, `deterministic_coverage` 100, `runtime_classification` 100, `runtime_mismatch` 0, `question_coverage` 100                                                                                                                                                                                                                                                                                                                                                                                                                                      | Delete                                       | Comprehension pass thresholds [D]. New numeric thresholds are checklist 7.8 and are not defined by this inventory [N].                                                                                            |
| `src/equivalence/matrix.ts` — `EquivalenceMatrix.build` and generators `structuralRows` (A `element`/`relationship`/`flow`), `behaviorRows` (B2 `callable`, `parameter`, `return`/`throw`/`side_effect` via `expressionSet`, `data:read`/`data:write`, `external`, `unknown`, branch/return/error nodes via `nodeSet`, `edge` via `edgeSet`), `inventoryRows` (source-only callables), `extraRows` (output-only behaviors), `runtimeRows` (**C** `runtime:callable`, `runtime:node`), plus `row`, anchor/text helpers, `DETERMINISTIC_CATEGORIES`/`BRANCH_NODES` sets                                                                                     | Delete                                       | This is the superseded comprehension matrix code 0053 orders removed [D]. Source→processing→sink and observed/unobserved concepts re-enter only as reviewer/lineage/capture tasks (7.3), not as these rows [T/N]. |
| `src/equivalence/matrix.ts` — required areas: fixed `A:elements`, `A:relationships`, `A:flows`, `B2:callables`, `B2:parameters`, `B2:branches`, `B2:returns`, `B2:errors`, `B2:side-effects`, `B2:data-channels`, `B2:external-boundaries`, `B2:unknowns`, `B2:control-flow`, `B2:elements` (extra callables); dynamic `A:public-contract:&lt;id&gt;`, `A:entry-point-group:&lt;id&gt;`, `B2:callable-family:&lt;owner&gt;`, `B2:public-contract:&lt;owner&gt;`, `B2:entry-point-group:&lt;entry&gt;`, `B2:data-channel:&lt;channel&gt;`, `C:runtime-family:&lt;owner&gt;`, `C:runtime-behavior-family:&lt;owner&gt;`; required only for production scope | Delete                                       | Area coverage is the comprehension question-coverage gate [D]. Key-information visibility/discoverability (0053) replaces record-presence coverage in the target metrics above [T].                               |
| `src/equivalence/matrix.ts` — `coverage` (required-area percent vs `question_coverage` 100), `metrics` (represented/missing/wrong/unknown counts), `thresholds` (inventory parity, B2 coverage, deterministic coverage, runtime classification/mismatch, `passed`)                                                                                                                                                                                                                                                                                                                                                                                        | Delete                                       | Coverage/metric/threshold computation serves only the legacy matrix gate [D] (thresholds: 7.8) [N].                                                                                                               |
| `src/equivalence/matrix.ts` — `fingerprint` (SHA-256 of report JSON), `sourceReviewSampleLimit = 120`, `reviewRows` (discrepancies first, then one row per required area/category, bounded sample)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Split: keep hashing/bounding, rewrite sample | Hashing and bounded sampling are kept frozen/bounded mechanisms [F/S]; the sampled population (matrix rows) is rewritten with the new verifier tasks [T].                                                         |
| `src/equivalence/source.ts` — `EquivalenceSourceReader.read`/`parse`/`hash`, `AnalysisSourceArtifact`, `EquivalenceSource` (SHA-256 `hash` and callable `inventory_hash` over `spec/generated/analysis.gen.json`)                                                                                                                                                                                                                                                                                                                                                                                                                                         | Keep reader, rewrite role                    | Bounded source-artifact reading with hashes is the kept source-oracle input mechanism [F/S]; its use as A/B2 matrix oracle is deleted [D].                                                                        |
| `src/equivalence/report.ts` — `EquivalenceReportWriter.write` and its markdown (metrics by level A/B2/C, coverage areas, missing rows), written to `.spec/equivalence/&lt;runId&gt;/report.json` and `report.md`                                                                                                                                                                                                                                                                                                                                                                                                                                          | Delete                                       | Standalone comprehension-matrix report and stored layout [D]; new report rendering follows the 7.2/7.4 schema [N].                                                                                                |
| `src/equivalence/index.ts` — facade (`EquivalenceMatrix`, `EquivalenceSourceReader`, `EquivalenceReportWriter`, `EQUIVALENCE_THRESHOLDS`, types)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Rewrite                                      | Facade pattern kept; matrix/threshold/report exports deleted or replaced in 7.11 [D].                                                                                                                             |

Thresholds inventoried explicitly, with their current homes: the 100%
inventory-parity, B2-coverage, deterministic-coverage, runtime-classification,
and question-coverage gates and the runtime-mismatch `0` gate
(`EQUIVALENCE_THRESHOLDS`, applied in `EquivalenceMatrix.thresholds` and
`EquivalenceMatrix.coverage`); the **95% source-agreement gate** for a
validated interview gate (`InterviewValidation.validateGate`, also the
`output-source-agreement` anchor-3 text "At least 95 percent of checked rows
agree" and `docs/evaluation.md` Experiment 6); `GATE_PASS_SCORE = 2` (every
criterion must score at least 2 of 4 for `validated`); and the payload bounds
in `src/interview/schemas.ts` listed above (including the 4000-character
answer bound). Each is classified **delete** as a comprehension gate above,
except payload bounds and hash/receipt mechanics, which are **keep** as
hygiene mechanisms. Their replacements are the 0053 quality dimensions and
the target metrics/thresholds already stated in "Output-quality evaluation
metrics (target direction)" above (reviewer task completion, key-information
visibility, missing-or-hidden information, source-dependent answers 0,
review-judgment quality, lineage clarity, runtime-capture clarity,
unsupported claims 0, unknown calibration, refinement actionability, report
reproducibility); any new numeric threshold is defined in checklist 7.8, not
here. The five fixed anchor questions (`purpose`, `composition`,
`responsibilities`, `interactions`, `boundaries` in
`src/comprehension/questions.ts`, injected by `InterviewService.buildQuestions`)
are likewise **delete** (superseded comprehension questions); they are
distinct from the five 0–4 anchors per gate criterion in
`GATE_CRITERION_ANCHORS`, also **delete** as a gate.

#### Shared frozen-packet infrastructure reused from `src/refinement/*`

| Artifact (path and symbol)                                                                                                                                                                                                                                                                                                                                              | Class                                  | Rationale (decision 0053)                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/refinement/packet-builder.ts` — `WorkbenchPacketBuilder.build` (writes `packet/` sections, `behaviors.json`, `types.json`, optional `runtime.json`, `packet.json` manifest with `spec_hash`; optional `delta.json` via `PacketDeltaBuilder`)                                                                                                                       | Keep                                   | This is the kept frozen packet/output boundary [F]. Interview use writes it under the legacy report directory (layout: delete, below).                                   |
| `src/refinement/packet-presenter.ts` — `PacketPresenter.presentInterview`, `interviewSections`, `load` and section builders (questions, system/census, behaviors, types, flows, boundaries/lineage via `packet-review-evidence.ts`, findings, runtime, unknowns, coverage, implementation)                                                                              | Split: keep mechanism, rewrite content | Bounded, redacted presentation of frozen output is kept [F/S]; comprehension section content and question lists are rewritten for reviewer/lineage/capture surfaces [T]. |
| `src/refinement/packet-view.ts` — `PacketViewStore` (`ensure`, `manifest`, `read` with 24 KiB section/fetch caps, `markRead`/`served` receipts in `served.json`, `view.txt`, per-section hash verification, `build`/`hash`)                                                                                                                                             | Keep                                   | Frozen view manifest, section hashes, byte caps, and read receipts are exactly the kept binding/staleness/bounded-access mechanisms [F/S].                               |
| `src/refinement/packet-data.ts` graph/flow/implementation types, `src/refinement/types.ts` packet types (`BlindPacket`, `PacketManifest`/`Section`, `PresentedPacket`, `PacketSectionView`), `PayloadParser`, `SourceBrowser` (list/read/search views), `SubjectAnalyzer`, `WorkbenchAssets` (service dependencies in `src/interview/service.ts` and `gate-service.ts`) | Keep                                   | Shared frozen-packet and bounded source infrastructure [F/S]; no comprehension content of its own to delete in this item.                                                |
| `src/refinement/*` non-packet remainder (refinement loop service, patch application, doctor, run catalog, chrome capture, criteria)                                                                                                                                                                                                                                     | Out of scope here                      | Not consumed by the interview/equivalence pipeline except as noted above; the refinement loop's own agents are classified under plugin agents below.                     |

#### Plugin agents, prompts, commands, tools, and wiring

| Artifact (path and symbol)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Class                                                 | Rationale (decision 0053)                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `plugin/opencode/src/agents.ts` — `spec-interview` (primary; prompts orchestrate start → matrix paging with `matrix_row_ids` → 3–5 dynamic comprehension questions → `spec-source-answerer` → `spec-answerer` → grading → assessment)                                                                                                                                                                                                                                                                                     | Rewrite                                               | Orchestration across separated roles is kept [S]; comprehension-question, matrix-row, anchor, and 4000-character prompt content is replaced by reviewer tasks (7.3) [T/N]. Untrusted-data, no-edit, and never-approve instructions are kept.                                                                                                                                  |
| `plugin/opencode/src/agents.ts` — `spec-answerer` (subagent; packet-only permissions, required-section fetching, ≤24000-byte batches, claims with `INTERVIEW_REQUIRED_CLAIMS`/`INTERVIEW_CLAIM_KEYS`, census-exactness prompts)                                                                                                                                                                                                                                                                                           | Rewrite role, keep permissions                        | Output-only separation [S] becomes the 0053 output-only **reviewer**; claim-key/census prompts are comprehension content [T]. Denial of source/`read` tools is kept.                                                                                                                                                                                                          |
| `plugin/opencode/src/agents.ts` — `spec-source-answerer` (subagent; source-matrix paging, excerpt/verdict/comparison recording via `spec_interview_record_source_review`, no packet access)                                                                                                                                                                                                                                                                                                                               | Rewrite role, keep separation                         | Source-only oracle [S] becomes the separate source-only **verifier**; matrix-sample row prompts are rewritten [T].                                                                                                                                                                                                                                                            |
| `plugin/opencode/src/agents.ts` — `spec-validate` (primary; embeds `GATE_CRITERION_PROMPT`, 95% agreement, matrix-threshold, coverage, and 4000-character checks; records validated/rejected with packet/matrix hashes)                                                                                                                                                                                                                                                                                                   | Rewrite                                               | Independent gating with read receipts is kept as a mechanism [S]; the 14-criteria/95%/matrix prompt is the legacy gate to rewrite [T/D] (thresholds: 7.8).                                                                                                                                                                                                                    |
| `plugin/opencode/src/agents.ts` — `spec-equivalence` (primary; pages `spec_equivalence`, delegates rows to `spec-equivalence-source`, reports represented/missing/wrong/unknown/redacted-equivalent)                                                                                                                                                                                                                                                                                                                      | Delete                                                | Its sole purpose is auditing the A/B2/C comprehension matrix [D]. Any reviewer-task orchestration is defined in 7.3, not inherited here [N].                                                                                                                                                                                                                                  |
| `plugin/opencode/src/agents.ts` — `spec-equivalence-source` (subagent; source-only row answers as v1 JSON with file/line evidence, no generated output)                                                                                                                                                                                                                                                                                                                                                                   | Rewrite                                               | Source-only evidence answering [S] is kept for the verifier role; matrix-row status vocabulary is rewritten [T].                                                                                                                                                                                                                                                              |
| `plugin/opencode/src/agents.ts` — `spec-blind-reader` / `spec-judge` (refinement-loop roles: packet-only blind analysis over the five comprehension questions; source-aware judgment with its own 8 criteria and 0–4 anchors)                                                                                                                                                                                                                                                                                             | Keep (refinement loop), noted overlap                 | These belong to the refinement loop, not the interview harness, and are not output-quality reviewer/verifier roles. Overlap is explicit: the same output-only/source-aware separation [S] and comprehension-shaped prompts (five fixed questions, judge anchors). That prompt content must not be treated as the new reviewer task set; unification, if any, is 7.3/7.11 [N]. |
| `plugin/opencode/src/agents.ts` — `spec-reviewer` permission fragment (`spec_equivalence`, `spec_validate` allowed)                                                                                                                                                                                                                                                                                                                                                                                                       | Rewrite                                               | Remove or retarget permissions when those tools are deleted/replaced in 7.11 [D]; `spec_validate` the spec-schema tool itself is kept (below).                                                                                                                                                                                                                                |
| `plugin/opencode/src/commands.ts` — `/spec-interview`, `/spec-equivalence`, `/spec-validate` (description + agent + template)                                                                                                                                                                                                                                                                                                                                                                                             | Rewrite templates, delete `/spec-equivalence` purpose | Command templates carry the same comprehension/matrix/gate prompts as the agents [T]; `/spec-equivalence` audits only the deleted matrix [D].                                                                                                                                                                                                                                 |
| `plugin/opencode/src/interview-tools.ts` — `interviewTools(deps)` / `InterviewToolDependencies`: `spec_interview_start`/`status`, `spec_interview_source*`, `spec_interview_source_matrix`, `spec_interview_record_source_review`, `spec_interview_equivalence`, `spec_interview_record_questions`, `spec_interview_packet`/`packet_section`, `spec_interview_record_answers`, `spec_interview_grading_context`/`grading_section`, `spec_interview_artifact`, `spec_interview_record_assessment`, `spec_interview_report` | Rewrite                                               | Tool transport and bounded packet/source tools are kept patterns [F/S]; names, phase gating, matrix tools, and payload fields are rewritten with the new schema/tasks [T/N].                                                                                                                                                                                                  |
| `plugin/opencode/src/interview-tools.ts` — `spec_validate_start`/`source*`/`context`/`source_review`/`equivalence`/`report_section`/`packet_section`/`record`/`report`                                                                                                                                                                                                                                                                                                                                                    | Rewrite                                               | Validation-batch transport (context binding, receipts) is a kept mechanism [F/S]; equivalence/report-section content and the gate payload are rewritten [T]. Note: distinct from the `spec_validate` spec-schema tool below.                                                                                                                                                  |
| `plugin/opencode/src/tools.ts` — `spec_equivalence` (paged A/B2/C matrix), `spec_equivalence_source_list`/`read`/`search`                                                                                                                                                                                                                                                                                                                                                                                                 | Delete matrix tool, rewrite source tools              | Matrix exposure serves only the deleted matrix [D]; bounded redacted source listing/reading/searching is kept for the source-only verifier [S].                                                                                                                                                                                                                               |
| `plugin/opencode/src/tools.ts` — `spec_validate`; `src/plugin/service.ts` — `SpecPluginService.validate()` (`GeneratedSpecValidator.check`/`checkReferences`)                                                                                                                                                                                                                                                                                                                                                             | Keep                                                  | This is the deterministic generated-spec schema/reference check, **not** the interview `ValidationGate`; the name collision is noted so the two are never conflated. It is outside the output-quality gate.                                                                                                                                                                   |
| `src/plugin/service.ts` — `equivalence()` (spec + `EquivalenceSourceReader` + `RuntimeStore` staleness check → `EquivalenceMatrix.build`), `equivalenceSourceList`/`Read`/`Search` (redacted `SourceBrowser`)                                                                                                                                                                                                                                                                                                             | Delete builder, rewrite source access                 | Staleness check [F] and redacted bounded source [S] are kept mechanisms; building an `EquivalenceReport` is deleted with the matrix [D].                                                                                                                                                                                                                                      |
| `src/plugin/index.ts` — re-exports of interview and equivalence services/constants/types                                                                                                                                                                                                                                                                                                                                                                                                                                  | Rewrite                                               | Facade kept; exports deleted/replaced as implementations are removed [D].                                                                                                                                                                                                                                                                                                     |
| `plugin/opencode/src/index.ts` — `interviews`/`interviewGates` maps, `interviewFor`/`interviewGateFor`, wiring into `specTools`, disposal clearing                                                                                                                                                                                                                                                                                                                                                                        | Rewrite                                               | Per-target service wiring pattern kept; services themselves are replaced in 7.11 [T/D].                                                                                                                                                                                                                                                                                       |
| `src/cli.ts` — usage line `spec equivalence [--run &lt;id&gt;] [--json]`, `commandEquivalence` (`AnalysisRuntime`, `EquivalenceSourceReader`, `RuntimeStore` staleness, `EquivalenceReportWriter`), `equivalence` dispatch case; imports of `EquivalenceReportWriter`/`EquivalenceSourceReader`                                                                                                                                                                                                                           | Delete                                                | CLI surface exists only to emit the legacy matrix report [D]. No replacement CLI is decided in this item (7.11) [N]. There is no interview-gate CLI command; `spec runtime validate` is capture-artifact validation, a different keep.                                                                                                                                        |

#### Tests and fixtures

| Artifact (path and symbol)                                                                                                                                                                                                                                                         | Class                                                                          | Rationale (decision 0053)                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/interview-service.test.ts` (51 tests: full question/answer/grade flow, staleness on output/matrix/view/source-review change, source-review excerpt and hash checks, claim consistency, agreement rewrite rejection, gate rejection cases, read receipts, resume-from-state) | Split: keep staleness/receipt tests rewritten, delete comprehension flow tests | Deterministic reproduction and staleness assertions are kept mechanisms [F]; tests asserting anchors, matrix coverage, grades, and the validated gate are obsolete tests replaced in 7.11 [D].                                                                  |
| `tests/interview-consistency.test.ts` (`SourceAgreement` counts/hard contradictions; `InterviewConsistency` claim acceptance/rejection)                                                                                                                                            | Rewrite                                                                        | Agreement/claim-check units survive only as verifier mechanisms [S]; census-key and row-status expectations are rewritten [T].                                                                                                                                  |
| `tests/interview-packet.test.ts` (`PacketPresenter.presentInterview` profile: census, boundaries, behavior contracts, runtime summary, unknowns, 24 KiB budgets; also refinement-profile paging)                                                                                   | Rewrite content, keep budgets                                                  | Bounded/redacted/deterministic packet assertions are kept [F/S]; interview section content is rewritten with reviewer surfaces [T].                                                                                                                             |
| `tests/interview-packet-view.test.ts` (`PacketViewStore` splitting, manifest freeze, hash change, fetch budget)                                                                                                                                                                    | Keep                                                                           | Tests the kept frozen-view infrastructure directly [F].                                                                                                                                                                                                         |
| `tests/interview-plugin.test.ts` (command/agent registration, per-agent tool allow/deny boundaries, prompt substrings, tool-driven start/packet/validate flows)                                                                                                                    | Rewrite                                                                        | Permission-boundary assertions express kept separation [S]; prompt-substring and legacy tool-flow assertions are rewritten [T].                                                                                                                                 |
| `tests/equivalence.test.ts` (A/B2 row building, C runtime rows/thresholds, missing/extra callables, required-area coverage, bounded review sample, writer artifacts)                                                                                                               | Delete with matrix                                                             | Every assertion targets the superseded matrix, its thresholds, or its stored report [D].                                                                                                                                                                        |
| `tests/seeded-review-validation.test.ts` (scoped deterministic gate: recall/precision 1.0 against `expected-review-defects.json`, supported evidence, zero overclaims, clean control zero findings, repeat/reverse determinism)                                                    | Keep (scoped)                                                                  | Implemented decision-0051 deterministic seeded gate. Status-honest scope: it does **not** satisfy the 0053 output-only reviewer harness (see `docs/validation/generated-spec-validation.md`).                                                                   |
| `tests/seeded-capture-review-validation.test.ts` (scoped deterministic gate: promoted-capture replay/linkage, `REV-004` recomputation, recall/precision 1.0, clean fixtures zero findings, repeat/reverse determinism)                                                             | Keep (scoped)                                                                  | Implemented decision-0052 entry-surface seeded gate. Status-honest scope: it does **not** satisfy the 0053 output-only reviewer harness and claims no internal observation.                                                                                     |
| Fixture `tests/fixtures/repositories/review-signals/` (`src/*.ts`, `scripts/`, `expected-review-defects.json` — 22 seeded defects, REV-001–REV-022) consumed by `seeded-review-validation.test.ts`                                                                                 | Keep (scoped)                                                                  | Frozen seeded-defect inventory for the kept deterministic gate; bound to the 7.3 rubric topics, packet surfaces, and evidence sections by the companion `expected-reviewer-inventory.json` in checklist 7.7 [N].                                                |
| Fixture `tests/fixtures/repositories/review-capture/` (`src/orders.ts`, `expected-capture-defects.json` — 5 defects incl. REV-004, promoted `scenarios/SCN-review-capture/`) consumed by `seeded-capture-review-validation.test.ts`                                                | Keep (scoped)                                                                  | Frozen capture fixture for the kept deterministic gate; bound to the 7.3 rubric topics, packet surfaces, and evidence sections — including the promoted-replay runtime-capture task — by the companion `expected-reviewer-inventory.json` in checklist 7.7 [N]. |
| Fixtures `tests/fixtures/repositories/review-capture-clean/` (incl. `scenarios/SCN-review-capture-clean/`) and `tests/fixtures/repositories/review-clean-control/` consumed by both seeded gates (zero-finding controls)                                                           | Keep (scoped)                                                                  | Clean controls for the kept deterministic gates; zero findings only, and both checklist 7.7 reviewer inventories declare these controls at zero deterministic and zero runtime findings.                                                                        |
| Other `tests/fixtures/repositories/*` fixtures                                                                                                                                                                                                                                     | Not consumed here                                                              | Grep confirms the interview/equivalence/seeded tests above consume no other fixture repository; interview and equivalence tests use inline synthetic spec/packet data in tmp directories. No other fixture is classified by this item.                          |
| `tests/runtime.test.ts` — type-only import of `EquivalenceSource`                                                                                                                                                                                                                  | Incidental                                                                     | Consumes only the source-reader type; kept until that reader's role is rewritten [S]. It asserts no output-test behavior.                                                                                                                                       |

Seeded reviewer fixtures for decision 0053 landed in checklist 7.7:
`expected-reviewer-inventory.json` beside each expected-defect inventory maps
every seeded defect (22 in `review-signals`, 5 in `review-capture`) to its
7.3 rubric topic, expected packet `surface_location`, and cited evidence
sections, with directional crossings (owner, role, channel, and resolved
target or unresolved marker), lineage statuses
(`complete|unresolved|truncated`, with any truncation carrying an explicit
`cutoff-limit` unknown per decision 0089), unresolved-path handling —
including the dynamic fetch target and dynamic handler dispatch in
`review-signals` ingestion, which stay explicit unknowns and are never
dropped or recorded complete — the promoted read-only replay of
`SCN-review-capture` with matched and explicitly unlinked observations, and
zero-finding clean controls. The frozen hidden-information packet under
`tests/fixtures/interview/hidden-information/` (`expected-hidden-information.json`
plus `packet/`) records deterministic presentation failures per 0053
"Fixtures and gates": a finding unknown present in structured findings
output but absent from the presented findings surface, and a per-callable
runtime observation present in structured runtime output but absent from the
presented runtime-summary surface. Each hidden case records its fact,
structured-output location, missing surface, and expected
`information_gap` of kind `hidden` with its `surface_location`, together
with a displayed same-class control naming a discoverable surface; the cases
are consumed through the frozen-packet interview harness (packet presenter
and quality metrics), are answerable without source, and never record a
hidden fact as completed. These deterministic fixture bindings remain
separate from live output-only reviewer runs and claim no completeness or
approval for any fixture.

#### Stored reports (legacy evidence layout)

| Artifact (path and symbol)                                                                                                                                                                                                                             | Class                                     | Rationale (decision 0053)                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.spec/interviews/index.json` — `InterviewRegistry` v1 (`InterviewStore.readIndex`/`writeIndex`/`upsert`)                                                                                                                                              | Delete as gate                            | Legacy registry of comprehension reports; marked and excluded as legacy evidence in 7.11 [D].                                                                   |
| `.spec/interviews/&lt;report-id&gt;/report.json` + `report.md` (`InterviewReportWriter.write`), `state.json` (`InterviewState` v1, `InterviewStore.writeState`), `questions.json`, `answers.json` (`InterviewService.recordQuestions`/`recordAnswers`) | Delete as gate                            | v1 comprehension report/state artifacts [D].                                                                                                                    |
| `.spec/interviews/&lt;report-id&gt;/matrix.json` (`EquivalenceReport` v4, written in `InterviewService.start`; read by `InterviewGateService.reportMatrix`)                                                                                            | Delete as gate                            | Frozen comprehension matrix snapshot [D].                                                                                                                       |
| `.spec/interviews/&lt;report-id&gt;/source-review.json` (`InterviewSourceReview` v1, `InterviewService.recordSourceReview`/`sourceReviewPath`)                                                                                                         | Delete as gate                            | Bounded matrix-sample verdicts for the old goal [D]; the source-verifier mechanism is rewritten, not this file.                                                 |
| `.spec/interviews/&lt;report-id&gt;/validation.json` + `validation.md` (`ValidationGate` v1, `InterviewReportWriter.writeValidation`)                                                                                                                  | Delete as gate                            | Legacy gate verdict record [D].                                                                                                                                 |
| `.spec/interviews/&lt;report-id&gt;/packet/` (packet sections and `packet.json` from `WorkbenchPacketBuilder`) and `packet/presented/` (`manifest.json`, per-section files, `view.txt`, `served.json` read receipts from `PacketViewStore`)            | Split: keep mechanism, delete as evidence | Frozen packet/view/receipt layout is the kept mechanism [F]; stored instances under old report ids are legacy evidence and never count toward the new gate [D]. |
| `.spec/equivalence/&lt;runId&gt;/report.json` + `report.md` (`EquivalenceReportWriter.write`, default run `latest`)                                                                                                                                    | Delete as gate                            | Standalone legacy matrix report [D].                                                                                                                            |

All stored reports above are legacy old-goal evidence. Per decision
0053 ("mark existing interview and equivalence reports as legacy evidence …
they do not satisfy the new quality gate"), they must never count toward the
new output-quality gate. Checklist 7.11 implemented that marking: the
interview store surfaces pre-v2 interview reports, states, and registries
and legacy equivalence reports as `legacy-old-goal-evidence` (distinct from
stale or invalid v2 reports), excludes them from report listing and from
the gate's pending/stale views, and rejects reads and gate attempts with a
legacy-specific error; on the first version 2 registry write the legacy
registry content is preserved as `index.legacy.json` instead of being
silently reset. Stored legacy files are not deleted by the store. This
inventory keeps no dual path: the classifications above were the migration
input for 7.11.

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
This gate is scoped to those fixtures: it is a deterministic seeded-defect
gate separate from the 7.2 output-only reviewer harness (whose elaborated
rubric is defined in checklist 7.3 and whose seeded reviewer and
hidden-information fixtures landed in checklist 7.7), and it
claims no complete codebase quality or approval. The companion
`expected-reviewer-inventory.json` binds each inventoried defect to its 7.3
rubric topic, packet surface, and evidence sections, and cross-checks the
inventoried crossings and lineage statuses against the generated spec; that
binding is consumed by the deterministic interview quality, packet, and
service tests through the frozen-packet harness and does not turn this
scoped gate into a live reviewer evaluation. The output-only reviewer sees generated output, query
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
entry-surface capture only: it is separate from the 7.2 output-only reviewer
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

### Experiment 5: source-free comprehension (legacy)

Give an output-only reader generated spec, workbench, query, and packet surfaces
and forbid source access. Ask concrete behavior, state, branch, error, type/config,
and flow questions derived from source. A judge verifies correctness and marks
any fair question needing source as a failure. `version: validated` requires
zero source-dependent answers and construct-level thresholds.

### Experiment 6: output/code equivalence (legacy, retired)

This experiment describes the deleted A/B2/C matrix pipeline. It is retained
only as historical record: the matrix, its thresholds, and the 95 percent
source-agreement gate no longer exist in the harness and never count toward
the output-quality gate (Experiment 9).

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

Status: the harness, rubric, reviewer/verifier roles, seeded fixtures, and
legacy retirement are implemented (checklist 7.2–7.4, 7.7, and 7.11);
discoverability measurement (7.5), refinement tracking (7.6), tracked quality
gates and metrics, real-repository runs, and numeric calibration (7.8)
remain pending and must not be reported as available.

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
- The output-quality gate records zero source-dependent fair answers, zero
  unsupported claims, complete fair tasks for the declared scope, explicit
  gaps and unknowns, and deterministic reproduction on the frozen snapshot.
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
- The output-quality gate is satisfied despite a source-dependent fair
  answer, an unsupported claim, an incomplete fair task, or an implicit gap.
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
