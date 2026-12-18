# Architecture intelligence roadmap

Status: generated spec v8 implemented with behavior-derived conceptual
architecture, relationship code evidence, complete behavior contracts,
type/value definitions, branch-aware flows, directional boundary endpoints and
crossings, branch-aware source-system-sink lineage paths, and review finding
records with comparative snapshot fields. First deterministic review signal
detectors and the first runtime reconciliation rule are implemented; remaining
review categories and runtime divergence kinds remain target direction from
decision
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md).

## Product question

> Given an unfamiliar or AI-generated software repository, can I understand and
> judge what the system does, how it works, how responsibilities are distributed,
> where information enters and leaves, and which logic is duplicated, badly
> bounded, inefficient, or inconsistent without reading the source?

The answer is generated. The workbench reads generated analysis only. Every
generated conceptual element links to files and symbols. Every flow links to
the behavior it produces. Source-system-sink lineage answers where
information comes from, how it is processed, and where it leaves.

## Source-system-sink lineage and review

Decision [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md)
adds:

- implemented directional source, system, and sink boundary roles;
- implemented branch-aware source → processing/state → sink lineage paths with
  explicit unresolved markers and configurable scale limits from decision 0089
  that emit truncated `cutoff-limit` paths;
- implemented review finding records with categories, stable `FIND-`/`HYP-`
  identities, enum confidence, evidence references, local human annotations,
  comparative snapshot fields, and a Review snapshot comparison view spanning
  findings, boundaries, and lineage;
- implemented deterministic review signal detectors for duplicated behavior,
  unresolved boundary access, unresolved lineage paths, and scattered behavior
  across derived components, configured boundary ownership violations,
  configured unexpected source-to-sink paths, repeated boundary work, shared
  boundary ownership, mixed boundary responsibility, single-owner boundary
  bypasses, and direct cross-component boundary leaks (`REV-001`–`REV-003`,
  `REV-005`–`REV-012`), plus unnecessary indirection, repeated conditions, and
  redundant branches (`REV-013`–`REV-015` from decision
  [0084](../design-decisions/0084-inefficiency-indirection-detectors.md)), and
  inconsistent error, state, type, configuration, and data handling
  (`REV-016`–`REV-020` from decision
  [0085](../design-decisions/0085-consistency-drift-detectors.md)), and unclear
  behavior and implementation ownership (`REV-021`–`REV-022` from decision
  [0086](../design-decisions/0086-ownership-detectors.md)); remaining review
  signal categories for unconfigured unexpected lineage, cross-callable
  repeated work, and complex control flow remain target direction;
- implemented first runtime reconciliation rule (`REV-004`
  `runtime_unexpected_path`) for captured inputs that match no static entry
  point, scoped to scenario/session;
- implemented scoped source-free review validation on AI-generated code
  fixtures (`tests/seeded-review-validation.test.ts`); live output-quality
  reviewer runs on real repositories remain pending (see Phase 12);
- implemented filtered query sections, boundary/lineage API endpoints,
  read-only `spec_boundaries`/`spec_lineage` plugin tools, and review packet
  boundary/lineage files and sections, a Pipeline source-to-sink lineage
  panel, and Map node boundary/lineage evidence; target direction: Map-wide
  boundary/lineage geometry and comparative runtime-capture views;
- implemented from decision
  [0052](../design-decisions/0052-interactive-runtime-capture.md): explicit
  human-launched sandboxed runtime capture from the workbench console, sessions
  and observations bound to snapshots, static/runtime reconciliation (first
  rule implemented), and replayable scenarios; broker-native queue transports,
  internal callable linkage, deeper internal trace overlays, and remaining
  reconciliation remain target direction, while the shared input-adapter
  seam from decision
  [0091](../design-decisions/0091-capture-input-adapter-seam.md) is
  implemented and the proxied-UI adapter itself remains deferred.

## Locked decisions

| Concern           | Decision                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product boundary  | Generated spec product; no curated spec inputs in the workbench                                                                                                                                                                                         |
| Stack             | Bun/TypeScript; React/Vite workbench; `bun:sqlite`                                                                                                                                                                                                      |
| Persistence       | Local SQLite plus generated JSON artifacts                                                                                                                                                                                                              |
| Inputs            | Source repository plus root `spec-framework.json`                                                                                                                                                                                                       |
| Outputs           | `spec/generated/spec.gen.json`, snapshots, audit bundle                                                                                                                                                                                                 |
| Approval          | Retired; generated output never claims approval                                                                                                                                                                                                         |
| AI                | Evidence-bound; hypotheses only; never a verdict                                                                                                                                                                                                        |
| Languages         | TypeScript/JavaScript first; adapter contract implemented and stub-proven (0090); later real languages target until an adapter is registered                                                                                                            |
| Graph UX          | Phased force-directed graph with labels                                                                                                                                                                                                                 |
| Workbench landing | Generated Map overview                                                                                                                                                                                                                                  |
| Drill-down        | System to subsystem or component to file to function or class                                                                                                                                                                                           |
| Mapping           | Generated from structure and ownership                                                                                                                                                                                                                  |
| Entry points      | Heuristics plus root configuration overrides                                                                                                                                                                                                            |
| Flow analysis     | Static call and IO paths; LCOV runtime evidence ingestion                                                                                                                                                                                               |
| Runtime capture   | Explicit human-launched sandbox, CLI/HTTP/queue-over-stdin capture, Run surface, entry-surface static linkage, Review findings, and Map/Pipeline overlay implemented (0052, 0057–0070); broker transports, internal linkage, and deeper overlays target |

## Phase 0 — Product contract

- [x] Write ADR 0012: architecture intelligence direction.
- [x] Write ADR 0013: analysis persistence.
- [x] Write ADR 0014: AI boundary.
- [x] Write ADR 0015: retire legacy Explorer roadmap.
- [x] Write ADR 0016: generated spec product.
- [x] Update vision, problem, and principles.
- [x] Update architecture and workflow documents.
- [x] Complete documentation consistency pass.

Exit criteria: all documents agree on generated-only spec output and no document
claims curated approval or a curated workbench model.

## Phase 1 — Local analysis platform

Status: implemented.

- [x] SQLite persistence and migrations.
- [x] Registered repository roots.
- [x] Bounded analysis jobs.
- [x] SSE progress and cancellation.
- [x] Deterministic snapshots and fingerprints.
- [x] Generated JSON export.

## Phase 2 — Code intelligence

Status: implemented.

- [x] Scanner with ignores, exclusions, symlink containment, and secret-file exclusion.
- [x] Common IR with files, symbols, imports, calls, inheritance, entry points, and data access.
- [x] TypeScript compiler adapter.
- [x] Language-adapter registry and contract: scanner and executor dispatch by
      registered adapter languages/extensions, deterministic merge, and a stub
      second adapter proving the downstream boundary/lineage consumers need no
      changes (decision 0090); later real languages remain target direction.
- [x] Unresolved calls as findings.
- [x] Deterministic IR validation.

## Phase 3 — Generated architecture and Map

Status: implemented.

- [x] Generated architecture reconstruction.
- [x] Generated System projection.
- [x] Generated graph APIs.
- [x] Map with drill-down.
- [x] Remove curated LikeC4 merge from the projection.
- [x] Generate system -> subsystem hierarchy without a curated model.
- [x] Add generated role evidence without normative responsibility claims.

## Phase 3b — Behavior-derived conceptual architecture

Status: implemented. Decision record [0017](../design-decisions/0017-behavior-derived-architecture.md).

- [x] Build behavior graph from entry points, public surfaces, calls, data access, and external boundaries.
- [x] Generate conceptual components from behavior anchors.
- [x] Cluster behavior-derived components into subsystems.
- [x] Keep files, symbols, and directories out of the conceptual graph.
- [x] Add deterministic role summaries with evidence.
- [x] Add implementation mappings with confidence.
- [x] Keep unassigned implementation explicit.
- [x] Make conceptual identity stable across directory renames.
- [x] Add optional AI responsibility hypotheses separately.
- [x] Update Map to conceptual-first graph with implementation overlay.
- [x] Add bad-directory-name and rename-stability fixtures.
- [x] Revalidate on three external repositories.

## Phase 4 — Functional flows

Status: implemented.

- [x] Entry-point selection.
- [x] Breadth-first traversal through resolved calls.
- [x] Sources, sinks, unknowns, and limits.
- [x] Flow persistence and APIs.
- [x] Flow view and graph highlighting.
- [x] CLI-to-check fixture.

## Phase 5 — Diagnostics

Status: implemented.

- [x] ARC-001 circular dependency.
- [x] ARC-002 high fan-in.
- [x] ARC-003 high fan-out.
- [x] ARC-004 large component.
- [x] ARC-007 unused code.
- [x] ARC-008 dependency direction.
- [x] ARC-011 missing tests.
- [x] ARC-012 unclear ownership.
- [x] Finding model and local annotations.
- [x] Findings workbench view.
- [x] Map ARC-005, ARC-006, ARC-009, ARC-010 to AI hypotheses only.

## Phase 6 — AI interpretation

Status: implemented with fake-provider validation.

- [x] Local and remote provider boundary.
- [x] Graph context and source excerpts.
- [x] Redaction and token budget.
- [x] Output schemas and reference validation.
- [x] AI run persistence.
- [x] Ask and responsibility endpoints.
- [x] Add generated-spec architecture hypotheses.
- [x] Add generated-spec contract and verification interpretation.

## Phase 7 — Generated spec product

Status: implemented.

- [x] Add `GeneratedSpec` contract and writer.
- [x] Generate observed behavior records.
- [x] Generate observed contract records.
- [x] Generate verification records.
- [x] Persist configured check results as derived verification runs.
- [x] Write `spec/generated/spec.gen.json`.
- [x] Move configuration to `spec-framework.json`.
- [x] Generate system/subsystem/component hierarchy.
- [x] Remove mapping and entry-point sidecars.

## Phase 8 — Generated-only workbench

Status: implemented.

- [x] System, Flows, Findings, and Evolution views.
- [x] Remove Architecture, Code Map, Overview, Map, Compose, Rework, and Review views.
- [x] Remove legacy `/api` proposal and curated routes.
- [x] Replace session with generated snapshot metadata.
- [x] Add generated document view.
- [x] Remove proposal terminal sessions.

## Phase 9 — Generated CLI, query, and bundle

Status: implemented.

- [x] Rewrite `spec check` around generated consistency.
- [x] Rewrite `spec query` over `spec.gen.json`.
- [x] Rewrite `spec bundle`.
- [x] Rewrite opencode plugin read-only tools.
- [x] Remove approval, proposal, mapping, and curation modules.
- [x] Remove curated `spec/` sources.
- [x] Replace obsolete tests.

## Phase 10 — Validation and release

Status: complete for validation and generated-product verification.

- [x] Validate generated output on three real repositories.
- [x] Measure analysis and graph load time.
- [x] Harden symlink, path traversal, redaction, and provider configuration.
- [x] Document generated-only operation.
- [x] Run full verification.

## Phase 11 — Runtime capture and Run surface (partial; broker transports, overlays, remaining reconciliation target)

Status: contracts from decisions
[0052](../design-decisions/0052-interactive-runtime-capture.md) and
[0057](../design-decisions/0057-runtime-capture-contracts.md), the capture
record/artifact layer, and the fail-closed Linux sandbox runner with local
human-only launch authority from decision
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md)
and the CLI live input adapter with active-session artifact persistence and
artifact-backed session routes from decision
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md)
the network allowlist broker with TCP/HTTP readiness from decision
[0060](../design-decisions/0060-network-allowlist-and-readiness.md), and the
HTTP request composer from decision
[0061](../design-decisions/0061-http-capture-adapter.md), and the Run surface
from decision
[0064](../design-decisions/0064-workbench-run-surface.md), and the queue/event
adapter over sandbox stdin from decision
[0065](../design-decisions/0065-queue-event-capture-adapter.md), and
entry-surface static linkage from decision
[0067](../design-decisions/0067-capture-static-linkage.md), and the first
runtime reconciliation rule from decision
[0068](../design-decisions/0068-runtime-reconciliation.md), with Review/query/
plugin exposure and local annotations from decision
[0069](../design-decisions/0069-runtime-findings-review-query.md), and an
entry-surface capture overlay on Map and Pipeline from decision
[0070](../design-decisions/0070-capture-trace-overlay.md)
are implemented; broker-native queue transports, internal callable-level
linkage, deeper internal trace overlays, and remaining reconciliation remain
target direction.

- [x] Define sandbox boundary, capture artifacts, observation schema, run
      configuration, authority, and input-adapter contracts.
- [x] Implement the fail-closed Linux bubblewrap sandbox runner, resource
      limits, cleanup, ephemeral state reset, human-only launch tokens, and
      concurrency limits; unsupported policy fields fail closed.
- [x] Add network allowlist enforcement and TCP/HTTP readiness for isolated
      sandboxes through the fail-closed pasta/nftables network broker.
- [x] Implement the CLI command runner adapter with bounded stdin/stdout
      observation, explicit unlinked/unknown steps, and capture-time redaction.
- [x] Implement the HTTP request composer on the same session/observation
      contract with target validation, bounded transport, and redaction.
- [x] Implement the queue/event injector adapter on the same session/observation
      contract over canonical JSON envelopes on sandbox stdin.
- [x] Capture sessions and observations bound to commit, snapshot, and hashes.
- [x] Capture artifact storage under `.spec/runtime/` and `scenarios/`, exact
      artifact hashes, observation hash chain, redaction schema, and
      stale/tamper validation.
- [x] Capture-time redaction for CLI inputs and observed output summaries.
- [x] Capture-time redaction for CLI and HTTP adapters.
- [x] Capture-time redaction for the CLI, HTTP, and queue/event adapters.
- [x] Environment and sink-payload redaction at capture before persistence.
- [ ] Broker-native queue transports (target direction).
- [x] Link captured HTTP, CLI, and queue inputs to uniquely matched static
      entry surfaces, symbols, components, flows, lineage paths, and boundary
      crossings with explicit unlinked reasons.
- [x] Scenario-scoped `REV-004` unexpected-entry-surface reconciliation
      findings from linked capture observations.
- [x] Recomputed runtime findings in Review with local annotations and
      read-only query/plugin exposure.
- [ ] Dead-behavior and resolved-unknown reconciliation and deeper divergence
      diagnostics (target direction).
- [x] Workbench Run surface with scenario launch, CLI/HTTP console, session
      inspection, stop, and promotion.
- [x] Observation evidence and recomputed runtime findings in Review with local
      annotations.
- [x] Capture entry-surface overlay on Map and Pipeline with explicit
      unobserved-internal bounds.
- [ ] Deeper internal callable/branch/state/sink trace overlay (target
      direction).
- [x] Promoted scenario validation and deterministic replay without a live
      process (read-only CLI/store path).
- [x] Workbench promotion action for stopped validated sessions.
- [x] Seeded validation/security fixtures for capture
      (`tests/seeded-capture-review-validation.test.ts`,
      `tests/runtime-security.test.ts`).
- [x] Shared capture input-adapter contract and default registry for the CLI,
      HTTP, and queue adapters (decision 0091); session dispatch and
      static-link derivation go through the registry.
- [ ] Deferred proxied-UI adapter on the same contract; the shared seam is
      ready, the proxied-UI transport itself remains target direction.

Exit criteria: the reviewer launches a declared scenario in the workbench,
captures observations with explicit unknowns and redaction, overlays them on the
static model, and repeats the same rendering from the captured session set.

## Phase 12 — Output quality test refactor (implemented slices; remaining items pending)

Status: partially implemented from decision
[0053](../design-decisions/0053-output-quality-tests.md). Implemented: the
inventory (7.1), the harness refactor into product-quality evaluations (7.2),
the real-reviewer task rubric (7.3), the output-only reviewer and
source-only verifier roles, prompts, tools, commands, and report writers
(7.4), seeded reviewer and hidden-information fixtures (7.7), and legacy
report retirement and marking (7.11). Pending, target direction:
display/discoverability measurement (7.5), the refinement tracking ledger
(7.6), replacement quality gates and metric tracking, real-repository and
repeated-snapshot runs, and numeric calibration thresholds beyond the
zero/complete/deterministic rules (7.8).

- [x] Inventory and classify existing output tests, interview/equivalence
      pipeline, prompts, criteria, reports, and fixtures (7.1).
- [x] Refactor into product-quality evaluations of what the app communicates,
      not integration or e2e tests (7.2).
- [x] Replace comprehension questions, matrices, criteria, report fields, and
      agent roles with reviewer tasks for review, lineage, and runtime
      capture (7.2–7.4).
- [ ] Add key-information display and discoverability measurement, explicit
      missing/hidden-information gaps, and remaining-refinement tracking
      (7.5–7.6, pending).
- [ ] Add tracked quality gates and metrics, real-repository runs, and
      numeric calibration thresholds (pending).
- [x] Refactor seeded fixtures for defects, lineage, capture, and hidden
      information (7.7); retire legacy reports and gates (7.11).

Exit criteria: output-quality evaluations show a real reviewer understands and
judges the declared codebase scope from frozen output and workbench surfaces,
key information is displayed or discoverable, unsupported claims are zero, and
remaining refinements are actionable and tracked.

## Acceptance criteria

- [x] Register a local Git repository.
- [x] Detect TypeScript files and entry points.
- [x] Generate architecture without a curated model.
- [x] Generate observed behavior and contract records with evidence.
- [x] Generate verification records from tests and checks.
- [x] Build flows with sources, sinks, and unknowns.
- [x] Generate an expandable System graph.
- [x] Navigate from generated architecture to source code.
- [x] Show incoming and outgoing dependencies.
- [x] Detect architectural problems with evidence.
- [x] Annotate deterministic and AI-assisted findings separately.
- [x] Store snapshots per commit.
- [x] Compare snapshots.
- [x] Make uncertainty visible.
- [x] Keep AI findings separate from deterministic findings.
- [x] Ensure no generated record claims approval.

## Verification

```sh
bun run format:check
bun run lint
bun run typecheck
bun test
bun run build:workbench
```

## Risks

| Risk                                         | Mitigation                                                 |
| -------------------------------------------- | ---------------------------------------------------------- |
| Whole-repo analysis is slow                  | compiler program, file hashes, exclusions, background jobs |
| Static call graph overstates behavior        | evidence classes, unknowns, bounded paths                  |
| AI invents references                        | schema validation and existence checks                     |
| Graph becomes unreadable                     | labels, radial expansion, zoom levels, camera fit          |
| Generated requirements imply normative truth | observed/inferred labels, no approval status               |
| Workbench drifts into a second model         | generated-only projection, no curated readers              |

## Related documents

- [Architecture intelligence direction](../design-decisions/0012-architecture-intelligence.md)
- [Generated spec product](../design-decisions/0016-generated-spec-product.md)
- [Analysis persistence](../design-decisions/0013-analysis-persistence.md)
- [AI interpretation boundary](../design-decisions/0014-ai-interpretation-boundary.md)
- [Analysis engine](../architecture/analysis-engine.md)
- [Generated spec model](../architecture/spec-model.md)
- [Architecture graph](../architecture/architecture-graph.md)
- [Functional flows](../architecture/functional-flows.md)
- [Architectural diagnostics](../architecture/architectural-diagnostics.md)
- [AI layer](../architecture/ai-layer.md)
- [Graph rendering](../architecture/graph-rendering.md)
- [System workspace](../workflow/system-workspace.md)
- [Analysis jobs and snapshots](../workflow/analysis-jobs-and-snapshots.md)
- [API contract](../api/architecture-intelligence-api.md)
- [Analysis schemas](../architecture/analysis-schemas.md)
