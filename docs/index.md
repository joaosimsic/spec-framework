# Documentation index

`spec-framework` generates an evidence-bound spec from a repository so a human
can review and judge it without relying on unreadable source, especially for
AI-generated codebases. The workbench reads generated output only. Curated
architecture, requirements, proposals, and hash-locked approval are retired by
decision record [0016](design-decisions/0016-generated-spec-product.md).
Source-free comprehension is defined by decision record
[0050](design-decisions/0050-source-free-comprehension.md): generated behavior,
type, flow, and dossier output is sufficient to understand the codebase without
opening source files. Decision record
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md) defines
the review purpose and explicit source → system → sink data lineage. Decision
record
[0052](design-decisions/0052-interactive-runtime-capture.md) defines interactive
runtime capture from the workbench console; decisions
[0057](design-decisions/0057-runtime-capture-contracts.md),
[0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
[0059](design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
[0060](design-decisions/0060-network-allowlist-and-readiness.md),
[0061](design-decisions/0061-http-capture-adapter.md),
[0062](design-decisions/0062-workbench-promotion-action.md),
[0063](design-decisions/0063-read-only-plugin-capture-tools.md),
[0064](design-decisions/0064-workbench-run-surface.md), and
[0065](design-decisions/0065-queue-event-capture-adapter.md)
implement capture contracts, launch authority, CLI/HTTP/queue live input,
session artifacts, promotion, read-only plugin capture tools, network
allowlists, TCP/HTTP readiness, the Run surface, entry-surface static linkage,
the first scenario-scoped runtime divergence rule (0067 and 0068), and
Review/query/plugin access to recomputed runtime findings with local
annotations (0069), and a read-only capture trace overlay on Map and Pipeline
(0070), while broker-native queue transports, deeper capture overlays, and
remaining reconciliation remain target direction. Decision record
[0053](design-decisions/0053-output-quality-tests.md) defines output tests as
product-quality evaluations of what the app communicates to a real reviewer —
understanding, review judgment, visible or hidden key information, and
remaining refinements — not integration or end-to-end tests. Decision records
[0054](design-decisions/0054-directional-boundary-model.md),
[0055](design-decisions/0055-lineage-path-contract.md),
[0056](design-decisions/0056-review-finding-contract.md), and
[0057](design-decisions/0057-runtime-capture-contracts.md) define the boundary,
lineage, review finding, and runtime capture contracts.

## Orientation

| Document                                 | Question it answers                             |
| ---------------------------------------- | ----------------------------------------------- |
| [Vision](vision.md)                      | What does success look like?                    |
| [Problem](problem.md)                    | Why do AI-generated repositories resist review? |
| [Principles](principles.md)              | What rules constrain the design?                |
| [Adoption](adoption.md)                  | How do I generate a spec for a repository?      |
| [Landscape](landscape.md)                | What already exists, and why not use one tool?  |
| [Glossary](glossary.md)                  | What do the terms mean?                         |
| [Acquisition checklist](../CHECKLIST.md) | What remains to define or implement?            |

## Generated spec product

| Document                                                                  | Question it answers                                     |
| ------------------------------------------------------------------------- | ------------------------------------------------------- |
| [Architecture intelligence roadmap](roadmap/architecture-intelligence.md) | What is implemented, in what order, and what gates?     |
| [Architecture overview](architecture/overview.md)                         | How do the generated layers fit together?               |
| [Generated spec model](architecture/spec-model.md)                        | What is a generated spec element, ID, and relation?     |
| [Analysis engine](architecture/analysis-engine.md)                        | How does code become a language-neutral IR?             |
| [Architecture graph](architecture/architecture-graph.md)                  | How is generated architecture linked to code?           |
| [Architecture layer](architecture/architecture-layer.md)                  | How is conceptual architecture derived from behavior?   |
| [Boundary model](architecture/boundary.md)                                | What is internal machinery, interface, or external?     |
| [Source-system-sink lineage](architecture/data-lineage.md)                | Where does information enter, get processed, and leave? |
| [Requirements](architecture/requirements-layer.md)                        | How is observed behavior recorded?                      |
| [Contracts](architecture/contracts-layer.md)                              | How are observed interfaces recorded?                   |
| [Verification](architecture/verification-layer.md)                        | How are tests and checks turned into evidence?          |
| [Implementation layer](architecture/implementation-layer.md)              | How is compiler preflight recorded?                     |
| [Functional flows](architecture/functional-flows.md)                      | How are entry points traced to sources and sinks?       |
| [Architectural diagnostics](architecture/architectural-diagnostics.md)    | How are architectural problems detected?                |
| [AI layer](architecture/ai-layer.md)                                      | What may AI interpret, and what must it never decide?   |
| [Graph rendering](architecture/graph-rendering.md)                        | How does the System graph stay readable at scale?       |
| [Analysis schemas](architecture/analysis-schemas.md)                      | What are the versioned JSON contracts?                  |
| [Query and agent interface](architecture/query-and-agent-interface.md)    | How do tools query generated output?                    |
| [Audit bundle](architecture/audit-bundle.md)                              | What does the generated audit artifact contain?         |

## Workflow

| Document                                                               | Question it answers                          |
| ---------------------------------------------------------------------- | -------------------------------------------- |
| [System workspace](workflow/system-workspace.md)                       | What does the primary workbench view show?   |
| [Workbench](workflow/workbench.md)                                     | What surfaces remain, and what is read-only? |
| [Analysis jobs and snapshots](workflow/analysis-jobs-and-snapshots.md) | How do analysis runs and comparisons work?   |
| [Agent protocol](workflow/agent-protocol.md)                           | What may an agent do with generated output?  |
| [opencode plugin](workflow/opencode-plugin.md)                         | How does the generated-spec plugin work?     |
| [Architecture intelligence API](api/architecture-intelligence-api.md)  | What are the REST and SSE contracts?         |

## Depth

| Document                                                                                                          | Question it answers                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [Non-web projects](non-web.md)                                                                                    | How does this work without HTTP APIs?                                                               |
| [Tooling](tooling.md)                                                                                             | Which tools are required and optional?                                                              |
| [Security](security.md)                                                                                           | What are the trust boundaries and threats?                                                          |
| [Presentation and identity](ux/presentation.md)                                                                   | What do humans see, and what stays internal?                                                        |
| [Evaluation](evaluation.md)                                                                                       | How will the framework be judged?                                                                   |
| [Source-free comprehension](design-decisions/0050-source-free-comprehension.md)                                   | What must output make understandable without source?                                                |
| [AI-generated code review and lineage](design-decisions/0051-ai-generated-code-review-and-lineage.md)             | Why does the tool review code, and how is data lineage modeled?                                     |
| [Interactive runtime capture](design-decisions/0052-interactive-runtime-capture.md)                               | How does explicit sandboxed runtime capture work from the workbench?                                |
| [Output quality tests](design-decisions/0053-output-quality-tests.md)                                             | How does the app evaluate reviewer understanding, displayed information, and remaining refinements? |
| [Directional boundary model](design-decisions/0054-directional-boundary-model.md)                                 | What are source/sink endpoints and directed crossings?                                              |
| [Lineage path contract](design-decisions/0055-lineage-path-contract.md)                                           | How are source → processing/state → sink paths recorded?                                            |
| [Review finding contract](design-decisions/0056-review-finding-contract.md)                                       | How are review findings identified, calibrated, and compared?                                       |
| [Evidence labels and counts](design-decisions/0082-evidence-labels.md)                                            | How are observed, static-inferred, unknown, and AI hypothesis labels normalized and counted?        |
| [Mixed, bypassed, and leaked boundary detectors](design-decisions/0083-boundary-violation-detectors.md)           | How are policy-free mixed, bypassed, and leaked boundaries detected?                                |
| [Inefficiency and indirection detectors](design-decisions/0084-inefficiency-indirection-detectors.md)             | How are pass-through wrappers, repeated conditions, and redundant branches detected?                |
| [Consistency drift detectors](design-decisions/0085-consistency-drift-detectors.md)                               | How are inconsistent error, state, type, configuration, and data handling detected?                 |
| [Behavior and implementation ownership detectors](design-decisions/0086-ownership-detectors.md)                   | How are unclear behavior and implementation ownership detected?                                     |
| [Autonomous refinement driver](design-decisions/0087-autonomous-refinement-driver.md)                             | How does refinement continue across revisions without accumulating context?                         |
| [Autonomous checklist loop](design-decisions/0088-autonomous-checklist-loop.md)                                   | How are CHECKLIST.md items implemented and verified without accumulating context?                   |
| [Lineage scale limits and process guard](design-decisions/0089-lineage-scale-limits-and-process-guard.md)         | How is whole-repo lineage bounded and how are checklist processes memory-limited?                   |
| [Language-adapter contract](design-decisions/0090-language-adapter-contract.md)                                   | How does a later language adapter contribute the same IR without downstream changes?                |
| [Capture input-adapter seam](design-decisions/0091-capture-input-adapter-seam.md)                                 | How does a later capture input adapter join the session without downstream changes?                 |
| [Pipeline bounded paths and lineage linking](design-decisions/0092-pipeline-bounded-paths-and-lineage-linking.md) | How do bounded flow alternatives and exact-ref lineage step links present in Pipeline?              |
| [Runtime capture contracts](design-decisions/0057-runtime-capture-contracts.md)                                   | How are capture sandbox, artifacts, observations, and authority defined?                            |
| [Behavioral equivalence](design-decisions/0038-behavioral-equivalence.md)                                         | How can output and code be compared?                                                                |
| [Source-derived equivalence](design-decisions/0039-source-derived-equivalence.md)                                 | How is source truth bound to the matrix and review?                                                 |
| [Stale report recovery](design-decisions/0040-stale-report-recovery.md)                                           | When does a stale interview report become valid again?                                              |
| [Validator packet evidence](design-decisions/0041-validator-cited-packet-evidence.md)                             | Which packet sections must the validator read?                                                      |
| [Interview packet counts](design-decisions/0042-interview-packet-counts.md)                                       | Which packet totals and rankings answer the report?                                                 |
| [Global behavior totals](design-decisions/0046-behavior-summary-global-totals.md)                                 | Which behavior totals answer the summary?                                                           |
| [Bounded operational completeness](design-decisions/0047-bounded-operational-completeness.md)                     | When can output claim operational completeness?                                                     |
| [Runtime evidence ingestion](design-decisions/0048-runtime-evidence-ingestion.md)                                 | How does runtime evidence enter without executing code?                                             |
| [Generated spec validation](validation/generated-spec-validation.md)                                              | What happened on real repositories?                                                                 |
| [Interview pipeline](workflow/opencode-plugin.md)                                                                 | How are legacy comprehension reports excluded from gating?                                          |
| [Roadmap](roadmap.md)                                                                                             | What is built, in what order?                                                                       |
| [Open questions](open-questions.md)                                                                               | What is still undecided?                                                                            |
| [References](references.md)                                                                                       | Where do the underlying ideas come from?                                                            |

## Decision records

- [0001 Compose existing tools](design-decisions/0001-compose-existing-tools.md)
- [0002 LikeC4 architecture](design-decisions/0002-likec4-architecture.md) — superseded by 0016
- [0003 StrictDoc audit](design-decisions/0003-strictdoc-audit.md) — superseded by 0016
- [0004 Quint formal](design-decisions/0004-quint-formal.md) — superseded by 0016
- [0005 Pluggable contracts](design-decisions/0005-pluggable-contracts.md) — superseded by 0016
- [0006 Human approval with hash lock](design-decisions/0006-human-approval-hash-lock.md) — superseded by 0016
- [0007 No custom specification schema](design-decisions/0007-no-custom-schema.md)
- [0008 Compiler preflight adapter](design-decisions/0008-compiler-preflight.md)
- [0009 Reqvire feature adoption](design-decisions/0009-reqvire-feature-adoption.md)
- [0010 Optional semantic layer](design-decisions/0010-optional-semantic-layer.md) — retired
- [0011 Interactive use-case modes](design-decisions/0011-interactive-use-case-modes.md) — superseded by 0016
- [0012 Architecture intelligence direction](design-decisions/0012-architecture-intelligence.md)
- [0013 Analysis persistence and snapshots](design-decisions/0013-analysis-persistence.md)
- [0014 AI interpretation boundary](design-decisions/0014-ai-interpretation-boundary.md)
- [0015 Retire legacy roadmap and Explorer](design-decisions/0015-retire-legacy-roadmap-and-explorer.md)
- [0016 Generated spec product](design-decisions/0016-generated-spec-product.md)
- [0017 Behavior-derived conceptual architecture](design-decisions/0017-behavior-derived-architecture.md)
- [0018 Verification runs are derived evidence](design-decisions/0018-verification-runs.md)
- [0019 AI interpretations are derived evidence](design-decisions/0019-derived-ai-interpretations.md)
- [0020 Target design model and human surface](design-decisions/0020-target-design-human-surface.md)
- [0021 Architecture-level gaps](design-decisions/0021-architecture-level-gaps.md)
- [0022 Map and Review workbench surface](design-decisions/0022-map-review-workbench.md)
- [0023 Human-readable derived labels](design-decisions/0023-human-readable-derived-labels.md)
- [0024 Opencode-native refinement loop](design-decisions/0024-refinement-loop.md) — loop mechanics superseded by 0025
- [0025 Refinement candidate loop](design-decisions/0025-refinement-candidate-loop.md)
- [0026 Gate-only checks and retry budgets](design-decisions/0026-gate-only-check-and-retry-budget.md)
- [0027 Verification retries and candidate evidence](design-decisions/0027-refinement-verification-retries.md)
- [0028 Candidate delta guard and expected deltas](design-decisions/0028-candidate-delta-guard.md)
- [0029 Comprehensible capability graph](design-decisions/0029-comprehensible-capability-graph.md)
- [0030 Workbench pipeline surface](design-decisions/0030-workbench-pipeline-surface.md)
- [0031 Map zoom scales node marks](design-decisions/0031-map-zoom-mark-scale.md)
- [0032 Interview and validation pipeline](design-decisions/0032-interview-validation-pipeline.md)
- [0033 Paged, frozen interview evidence](design-decisions/0033-paged-frozen-interview-evidence.md)
- [0034 Concentric boundary Map](design-decisions/0034-concentric-boundary-map.md)
- [0035 Relationship code evidence](design-decisions/0035-relationship-code-evidence.md)
- [0036 Interview component dossiers](design-decisions/0036-interview-component-dossiers.md)
- [0037 Interview pipeline hardening](design-decisions/0037-interview-pipeline-hardening.md)
- [0038 Behavioral equivalence evidence](design-decisions/0038-behavioral-equivalence.md)
- [0039 Source-derived equivalence evidence](design-decisions/0039-source-derived-equivalence.md)
- [0040 Stale interview report recovery](design-decisions/0040-stale-report-recovery.md)
- [0041 Validator cites packet evidence](design-decisions/0041-validator-cited-packet-evidence.md)
- [0042 Interview packet completeness counts](design-decisions/0042-interview-packet-counts.md)
- [0043 Interview consistency evidence](design-decisions/0043-interview-consistency-evidence.md)
- [0044 Paged, complete packets](design-decisions/0044-paged-complete-packets.md)
- [0045 Verifiable source review and answer-budgeted questions](design-decisions/0045-verifiable-source-review-and-answer-budget.md)
- [0046 Global behavior totals in the interview summary](design-decisions/0046-behavior-summary-global-totals.md)
- [0047 Bounded operational completeness](design-decisions/0047-bounded-operational-completeness.md)
- [0048 Runtime evidence ingestion](design-decisions/0048-runtime-evidence-ingestion.md)
- [0049 Generated output fidelity](design-decisions/0049-generated-output-fidelity.md)
- [0050 Source-free comprehension](design-decisions/0050-source-free-comprehension.md)
- [0051 AI-generated code review and source-system-sink lineage](design-decisions/0051-ai-generated-code-review-and-lineage.md)
- [0052 Interactive runtime capture](design-decisions/0052-interactive-runtime-capture.md)
- [0053 Output quality tests](design-decisions/0053-output-quality-tests.md)
- [0054 Directional boundary model contract](design-decisions/0054-directional-boundary-model.md)
- [0055 Lineage path contract](design-decisions/0055-lineage-path-contract.md)
- [0056 Review finding contract](design-decisions/0056-review-finding-contract.md)
- [0057 Runtime capture contracts](design-decisions/0057-runtime-capture-contracts.md)
- [0058 Linux sandbox backend and launch authority](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
- [0059 CLI capture adapter and session persistence](design-decisions/0059-cli-capture-adapter-and-session-persistence.md)
- [0060 Network allowlist and readiness](design-decisions/0060-network-allowlist-and-readiness.md)
- [0061 HTTP capture adapter](design-decisions/0061-http-capture-adapter.md)
- [0062 Workbench promotion action](design-decisions/0062-workbench-promotion-action.md)
- [0063 Read-only plugin runtime capture tools](design-decisions/0063-read-only-plugin-capture-tools.md)
- [0064 Workbench Run surface and scenario listing](design-decisions/0064-workbench-run-surface.md)
- [0065 Queue/event capture adapter](design-decisions/0065-queue-event-capture-adapter.md)
- [0066 Deterministic review signal detectors](design-decisions/0066-review-signal-detectors.md)
- [0067 Capture observation static linkage](design-decisions/0067-capture-static-linkage.md)
- [0068 Runtime reconciliation first slice](design-decisions/0068-runtime-reconciliation.md)
- [0069 Runtime findings in Review, query, and plugin surfaces](design-decisions/0069-runtime-findings-review-query.md)
- [0070 Capture trace overlay on Map and Pipeline](design-decisions/0070-capture-trace-overlay.md)
- [0071 Scattered behavior detector](design-decisions/0071-scattered-behavior-detector.md)
- [0072 Boundary ownership policy detector](design-decisions/0072-boundary-ownership-policy.md)
- [0073 Source-to-sink policy detector](design-decisions/0073-source-to-sink-policy-detector.md)
- [0074 Workbench snapshot comparison API](design-decisions/0074-workbench-snapshot-comparison-api.md)
- [0075 Review snapshot comparison view](design-decisions/0075-review-snapshot-comparison-view.md)
- [0076 Boundary and lineage read surfaces](design-decisions/0076-boundary-lineage-read-surfaces.md)
- [0077 Boundary and lineage review packet sections](design-decisions/0077-review-packet-boundary-lineage.md)
- [0078 Repeated boundary work detector](design-decisions/0078-repeated-boundary-work-detector.md)
- [0079 Pipeline source-to-sink lineage panel](design-decisions/0079-pipeline-lineage-panel.md)
- [0080 Map node boundary and lineage evidence](design-decisions/0080-map-boundary-lineage-evidence.md)
- [0081 Shared boundary ownership detector](design-decisions/0081-shared-boundary-ownership-detector.md)
- [0082 Evidence labels and counts](design-decisions/0082-evidence-labels.md)
- [0083 Mixed, bypassed, and leaked boundary detectors](design-decisions/0083-boundary-violation-detectors.md)
- [0084 Inefficiency and indirection detectors](design-decisions/0084-inefficiency-indirection-detectors.md)
- [0085 Consistency drift detectors](design-decisions/0085-consistency-drift-detectors.md)
- [0086 Behavior and implementation ownership detectors](design-decisions/0086-ownership-detectors.md)
- [0087 Autonomous refinement driver](design-decisions/0087-autonomous-refinement-driver.md)
- [0088 Autonomous checklist loop](design-decisions/0088-autonomous-checklist-loop.md)
- [0089 Lineage scale limits and process guard](design-decisions/0089-lineage-scale-limits-and-process-guard.md)
- [0090 Language-adapter contract](design-decisions/0090-language-adapter-contract.md)
- [0091 Capture input-adapter seam](design-decisions/0091-capture-input-adapter-seam.md)
- [0092 Pipeline bounded paths and lineage linking](design-decisions/0092-pipeline-bounded-paths-and-lineage-linking.md)
- [0093 Cooperative trace and scenario reconciliation](design-decisions/0093-cooperative-trace-and-scenario-reconciliation.md)
- [0094 Report-only quality metrics and corpus](design-decisions/0094-report-only-quality-metrics-and-corpus.md)
- [0095 Map geometry and workbench scale](design-decisions/0095-map-geometry-and-workbench-scale.md)
- [0096 Runtime read, export, and bundle](design-decisions/0096-runtime-read-export-and-bundle.md)
- [0097 Generated output hash sidecar](design-decisions/0097-generated-output-hash-sidecar.md)
- [0098 Linux sandbox hardening bar](design-decisions/0098-linux-sandbox-hardening-bar.md)
- [0099 Backlog closure and decision headers](design-decisions/0099-backlog-closure-and-decision-headers.md)
