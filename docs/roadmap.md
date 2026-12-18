# Roadmap

## Direction — derive, design, compare, review

Status: derive, design, and compare are implemented; checklist verification of
the gap engine remains pending. Review and source-system-sink lineage are
partially implemented from decision
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md)
(directional boundaries, branch-aware lineage paths, review findings, and
deterministic detectors through `REV-022`); remaining review categories remain
target direction, the scoped deterministic seeded-fixture validation gate is
implemented (`tests/seeded-review-validation.test.ts`), and the decision
[0053](design-decisions/0053-output-quality-tests.md) output-quality harness
slices are implemented (checklist 7.2–7.4, 7.7, and 7.11); the
display/discoverability measurement method (7.5), refinement tracking ledger
(7.6), quality gates and metrics tracking, real-repository runs, and numeric
calibration thresholds (7.8) remain pending.
Interactive runtime capture from the workbench is partially implemented from
decisions
[0052](design-decisions/0052-interactive-runtime-capture.md),
[0057](design-decisions/0057-runtime-capture-contracts.md),
[0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
[0059](design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
[0064](design-decisions/0064-workbench-run-surface.md),
[0065](design-decisions/0065-queue-event-capture-adapter.md), and
[0067](design-decisions/0067-capture-static-linkage.md):
capture launch, CLI/HTTP/queue inputs, active-session artifacts, read routes,
the Run surface, and entry-surface observation static linkage exist;
broker-native queue transports, internal callable linkage, and deeper internal
static trace overlays remain target direction (the entry-surface overlay is
implemented). Output-quality
evaluation of what reviewers can understand and judge from output is
implemented for the harness, rubric, role, seeded-fixture, and legacy-retirement
slices from decision
[0053](design-decisions/0053-output-quality-tests.md) (checklist 7.2–7.4, 7.7,
and 7.11); its discoverability measurement, refinement tracking, quality
gates and metrics tracking, real-repository runs, and numeric calibration
remain pending.

Decision records
[0016](design-decisions/0016-generated-spec-product.md),
[0017](design-decisions/0017-behavior-derived-architecture.md),
[0020](design-decisions/0020-target-design-human-surface.md),
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md),
[0052](design-decisions/0052-interactive-runtime-capture.md), and
[0053](design-decisions/0053-output-quality-tests.md) define a
tool with three implemented capabilities, partially implemented runtime
capture, and one audience, the human engineer.

- **derive**: deterministic repository analysis into a generated,
  evidence-bound spec;
- **design**: an authored target model in `design/architecture.json`, drafted
  from LLM discussions through typed proposals, decided only by humans;
- **compare**: a deterministic gap engine reporting, in plain language, the
  distance between the derived architecture and the target design;
- **review**: judge an AI-generated codebase through source-free behavior, type,
  flow, and source-system-sink evidence for duplicated behavior, bad boundaries,
  inefficient or accidental logic, and inconsistencies;
- **capture (partial)**: launch a declared scenario from the workbench console,
  record entry-surface observations linked to uniquely matched static entry
  surfaces, and overlay them on the static model with explicit unknowns;
  internal callable/branch/state/sink observation and deeper overlays remain
  target direction.

Curated LikeC4, StrictDoc, Quint, contract sidecars, mapping curation, and
hash-locked approval stay retired.

The product consists of:

- deterministic repository analysis;
- generated architecture and observed behavior records;
- observed contracts and verification records;
- static flows and deterministic diagnostics;
- evidence-bound AI hypotheses;
- SQLite snapshots and `spec/generated/spec.gen.json`;
- runtime capture session/observation records, hash-bound artifacts, read-only
  replay under `.spec/runtime/` and `scenarios/`, fail-closed Linux launch,
  CLI/HTTP/queue live input capture, entry-surface static linkage,
  scenario-scoped unexpected-path findings in Run and Review, local finding
  annotations, read-only query/plugin finding access, an entry-surface capture
  overlay on Map and Pipeline, and the Run surface; target direction:
  broker-native queue transports, deeper internal trace overlays,
  dead-behavior/resolved-unknown reconciliation, and deeper divergence
  findings;
- the human workbench: Map, Pipeline, Review, Run, and Checklist;
- typed design records and the proposal flow in `design/`;
- a generated audit bundle.

Detailed phase gates live in
[Architecture intelligence roadmap](roadmap/architecture-intelligence.md).

## Review and lineage — implemented slices, remaining target direction

Status: directional boundaries, branch-aware lineage paths, review finding
records, comparative snapshot fields, and deterministic review signal detectors
`REV-001`–`REV-003` (decision
[0066](design-decisions/0066-review-signal-detectors.md)), `REV-005` (decision
[0071](design-decisions/0071-scattered-behavior-detector.md)), `REV-006`
(decision
[0072](design-decisions/0072-boundary-ownership-policy.md)), `REV-007`
(decision
[0073](design-decisions/0073-source-to-sink-policy-detector.md)), `REV-008`
(decision
[0078](design-decisions/0078-repeated-boundary-work-detector.md)), `REV-009`
(decision
[0081](design-decisions/0081-shared-boundary-ownership-detector.md)),
`REV-010`–`REV-012` (decision
[0083](design-decisions/0083-boundary-violation-detectors.md)),
`REV-013`–`REV-015` (decision
[0084](design-decisions/0084-inefficiency-indirection-detectors.md)),
`REV-016`–`REV-020` (decision
[0085](design-decisions/0085-consistency-drift-detectors.md)), and
`REV-021`–`REV-022` (decision
[0086](design-decisions/0086-ownership-detectors.md)), and the first runtime
divergence rule (`REV-004` from decision
[0068](design-decisions/0068-runtime-reconciliation.md)) and its Review,
local-annotation, query, and plugin exposure from decision
[0069](design-decisions/0069-runtime-findings-review-query.md) and the
entry-surface overlay on Map and Pipeline from decision
[0070](design-decisions/0070-capture-trace-overlay.md) are implemented;
remaining review signal categories and runtime divergence kinds remain target
direction from decision
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md); boundary,
lineage, and review finding contracts are defined by decisions
[0054](design-decisions/0054-directional-boundary-model.md),
[0055](design-decisions/0055-lineage-path-contract.md), and
[0056](design-decisions/0056-review-finding-contract.md).

- [x] Directional source, system, and sink boundary endpoints and crossings in
      analysis IR and generated spec v6.
- [x] Branch-aware source → processing/state → sink lineage paths with explicit
      unresolved markers in analysis IR and generated spec v7; configurable
      scale limits with explicit `cutoff-limit` truncated paths from decision 0089.
- [x] Review finding records with categories, stable identities, enum
      confidence, family separation, local annotations, and comparative
      snapshot fields.
- [x] First deterministic review detectors: duplicated behavior, unresolved
      boundary access, and unresolved lineage paths (`REV-001`–`REV-003`).
- [x] Scattered behavior across derived components (`REV-005`).
- [x] Configured boundary ownership violations (`REV-006`).
- [x] Configured unexpected source-to-sink paths (`REV-007`).
- [x] Repeated boundary work within one callable (`REV-008`).
- [x] Shared boundary ownership across derived components (`REV-009`).
- [x] Mixed, bypassed, and leaked boundaries beyond configured ownership rules
      (`REV-010`–`REV-012`).
- [x] Broader inefficient or accidental logic and unnecessary indirection
      (`REV-013`–`REV-015`).
- [x] Inconsistent handling of errors, state, types, configuration, and data
      (`REV-016`–`REV-020`).
- [x] Poorly organized behavior and ownership (`REV-021`–`REV-022`).
- [ ] Remaining review diagnostics for unconfigured unexpected lineage and
      remaining broader inefficiency (target direction).
- [x] Source/sink boundary and lineage presentation in Pipeline.
- [x] Directional boundary and lineage evidence in Map node dossiers.
- [ ] Map-wide directional boundary geometry and lineage path highlighting
      (target direction).
- [x] Deterministic seeded-fixture validation: defect detection,
      precision/recall against the committed expected-defect inventory
      (`review-signals/expected-review-defects.json`), evidence quality,
      overclaim failures, and determinism, plus a clean control fixture with
      zero deterministic review findings
      (`tests/seeded-review-validation.test.ts`). The output-only reviewer
      harness slices are implemented below; only its pending items remain
      target direction.
- [x] Query, packet, and API surfaces for boundaries, lineage, and review
      findings (decisions 0076 and 0077); dedicated `sources`/`sinks` query
      sections and per-item `/lineage/:id` and `/review-findings` endpoints
      remain target direction.

## Interactive runtime capture — implemented slices, remaining target direction

Status: contracts from decisions
[0052](design-decisions/0052-interactive-runtime-capture.md) and
[0057](design-decisions/0057-runtime-capture-contracts.md), the capture
record/artifact layer, and the fail-closed Linux sandbox runner with local
human-only launch authority from decision
[0058](design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
and the CLI live input adapter with active-session artifact persistence and
read routes from decision
[0059](design-decisions/0059-cli-capture-adapter-and-session-persistence.md)
network allowlists with TCP/HTTP readiness from decision
[0060](design-decisions/0060-network-allowlist-and-readiness.md), and the HTTP
request composer from decision
[0061](design-decisions/0061-http-capture-adapter.md), the Run surface from
decision [0064](design-decisions/0064-workbench-run-surface.md), and the
queue/event adapter over sandbox stdin from decision
[0065](design-decisions/0065-queue-event-capture-adapter.md), and
entry-surface observation static linkage from decision
[0067](design-decisions/0067-capture-static-linkage.md), and the first runtime
reconciliation rule from decision
[0068](design-decisions/0068-runtime-reconciliation.md)
are implemented; broker-native queue transports, internal callable linkage,
deeper internal trace overlays, and remaining reconciliation remain target
direction.

- [x] Define sandbox, capture artifact, observation schema, run configuration,
      authority, and input-adapter contracts.
- [x] Implement fail-closed Linux sandbox launch, one-time scenario launch
      tokens, local-only workbench authority, limits, cleanup, and state reset.
- [x] Add the CLI input adapter, active-session artifact persistence, terminal
      status updates, and artifact-backed workbench read routes.
- [x] Add network allowlist enforcement and TCP/HTTP readiness through the
      fail-closed pasta/nftables network broker.
- [x] Add the HTTP request composer input adapter.
- [x] Add the queue/event injector input adapter over sandbox stdin envelopes.
- [x] Explicit human-driven capture inputs from the workbench Run surface.
- [x] HTTP request composer and CLI command runner on one session/observation
      contract.
- [x] Queue/event injector on the same session/observation contract.
- [x] Capture session/observation records, hash binding to commit/snapshot/
      scenario/session, artifact hash chains, redaction schema, and stale/tamper
      validation.
- [x] Capture-time redaction through the CLI and HTTP sandbox adapters.
- [x] Capture-time redaction for the CLI, HTTP, and queue/event adapters.
- [x] Link captured HTTP, CLI, and queue inputs to uniquely matched static
      entry surfaces, symbols, components, flows, lineage paths, and boundary
      crossings with explicit reasons when unlinked.
- [x] Environment and sink-payload redaction at capture before persistence.
      Broker-native queue transports remain target direction.
- [x] Report unmatched runtime inputs as scenario/session-scoped
      `runtime_unexpected_path` findings (`REV-004`) with explicit unknowns.
- [ ] Dead-behavior and resolved-unknown reconciliation and deeper divergence
      findings.
- [x] Entry-surface observation overlay on Map and Pipeline with observed,
      inferred, and unknown labels kept distinct (decision 0070).
- [ ] Deeper internal callable/branch/state/sink trace overlay.
- [x] Promoted scenario artifact validation, deterministic replay without a live
      process, and the local workbench promotion action.
- [x] Shared capture input-adapter contract and default registry for the CLI,
      HTTP, and queue adapters (decision 0091); session dispatch and
      static-link derivation go through the registry.
- [ ] Deferred proxied-UI input adapter on the same contract; the shared
      seam is ready, the proxied-UI transport itself remains target
      direction.
- [x] Security tests for capture (`tests/runtime-security.test.ts`): untrusted
      repository execution, sandbox escape, side effects, secret leakage, and
      artifact tampering for local and promoted captures.
- [x] Seeded review fixtures for capture: the `review-capture` fixture seeds
      duplicated behavior and boundary defects reachable through its
      `orders.shown` queue entry surface, with a committed redacted promoted
      capture (`scenarios/SCN-review-capture/`) whose matched observation links
      to the static entry point, symbol, component, flow, lineage paths, and
      boundary crossings and whose missing-match observation alone recomputes
      as `REV-004`; `tests/seeded-capture-review-validation.test.ts` requires
      scoped precision/recall 1.0, evidence and overclaim checks, replay
      without a live process, and determinism, with the
      `review-capture-clean` and `review-clean-control` fixtures at zero
      deterministic and runtime findings. This scoped gate does not satisfy
      the decision 0053 output-only reviewer harness.

## Output-quality test refactor — implemented slices, remaining target direction

Status: partially implemented from decision
[0053](design-decisions/0053-output-quality-tests.md). Implemented: the
harness refactor (7.2), the real-reviewer task rubric (7.3), the output-only
reviewer and source-only verifier roles, prompts, tools, commands, and report
writers (7.4), seeded reviewer and hidden-information fixtures (7.7), and
legacy report retirement and marking (7.11). Pending, target direction:
display/discoverability measurement (7.5), the refinement tracking ledger
(7.6), replacement quality gates and metric tracking, real-repository and
repeated-snapshot runs, and numeric calibration thresholds beyond the
zero/complete/deterministic rules (7.8). Output
tests are product-quality evaluations of what the app communicates to a real
reviewer, not integration or e2e tests.

- [x] Inventory and classify existing output tests, interview/equivalence
      pipeline, prompts, criteria, reports, and fixtures (7.1).
- [x] Replace comprehension questions, matrices, criteria, report fields, and
      agent roles with reviewer tasks for review, lineage, and runtime
      capture (7.2–7.4).
- [ ] Measure key information displayed or discoverable in workbench, query,
      packet, and bundle; record missing or hidden information as output gaps
      (7.5, pending).
- [ ] Report remaining refinements with evidence, track them in a ledger, and
      feed them to the refinement loop (7.6, pending).
- [ ] Replace old comprehension gates with tracked quality gates and metrics,
      run evaluations on real repositories and repeated snapshots, and set
      numeric calibration thresholds (pending).
- [x] Refactor seeded fixtures for defects, lineage, capture, and hidden
      information (7.7).
- [x] Retire legacy comprehension reports and gates (7.11): stored pre-v2
      interview reports/registries and legacy equivalence reports are marked
      as old-goal evidence and excluded from listing and gating.

## Implemented baseline

Status: implemented for analysis, design, compare, and the human workbench;
checklist verification of the gap engine (section 5) and the Map extension
(section 6) remains pending, as do large-graph performance validation and the
pending output-quality items above.

- TypeScript scanner, analysis IR, and compiler-based symbol/call extraction.
- Local SQLite persistence, migrations, projects, jobs, cancellation, and SSE.
- Generated architecture reconstruction and System projection.
- Static functional flows.
- Deterministic diagnostics and AI-assisted finding boundary.
- Evidence-bound AI validation.
- Target design model, schema validation, and the proposal flow.
- Gap engine with plain-language findings.
- Map, Pipeline, and Review workbench surfaces.

## Migration required

Status: complete.

- [x] Move inputs to `spec-framework.json`.
- [x] Generate observed behavior, contract, and verification records.
- [x] Write canonical `spec/generated/spec.gen.json`.
- [x] Remove curated model reads from analysis and workbench.
- [x] Retire legacy workbench views and APIs.
- [x] Rewrite `spec check`, `spec query`, and `spec bundle` to generated output.
- [x] Rewrite the opencode plugin to read-only generated tools.
- [x] Remove curated `spec/` sources and retired modules.
- [x] Replace obsolete tests and documentation.

## Acceptance

- A repository with no hand-authored spec produces complete generated output.
- The workbench starts on Map with no curated model present.
- No workbench route reads `spec/architecture`, `spec/requirements`,
  `spec/formal`, `spec/contracts`, or `spec/spec.lock`.
- Generated requirement records are labeled observed or inferred, never
  approved.
- Generated architecture hierarchy is system -> subsystem -> component -> file
  -> symbol.
- `spec check` validates generated consistency without an approval lock.
- `spec query` and `spec bundle` read `spec.gen.json`.
- Snapshot comparison is deterministic.
- Removing AI does not change deterministic output.
- A greenfield design with no repository produces valid
  `design/architecture.json`.
- LLM tools never write `design/architecture.json` directly and never
  accept/reject; the sole LLM write is appending a pending typed proposal to
  `design/proposals.json` via `spec_design_propose`; only human workbench
  decisions apply proposals.
- Gap findings are deterministic templates with no AI prose.
