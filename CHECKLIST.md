# spec-framework — repo-wide acquisition checklist

Single tracked backlog for acquiring the app described in `docs/`. Check a box
only when the item is defined in a decision record or implemented and validated
with tests and docs. Keep unimplemented work marked as target direction in docs.

## 0. Product contract and decisions still to define

- [ ] Record decision 0052 follow-ups: sandbox boundary, capture artifact
      storage and hash binding, observation schema, run configuration,
      authority, and input-adapter contract.
- [ ] Define the directional boundary model contract: source/system/sink roles,
      channels versus resolved targets, crossings, owners, unknown markers.
- [ ] Define the lineage path contract: nodes, branches and conditions, state
      steps, evidence, confidence, budgets, truncation unknowns.
- [ ] Define the review finding contract: categories, IDs, evidence references,
      confidence, deterministic versus AI hypothesis, comparative diff.
- [ ] Resolve open questions: sandbox implementation, replay determinism,
      session state reset, graph scale, provider calibration, capture base rates.
- [ ] Audit docs for stale claims and status as implementation starts.

## 1. Shared spec and evidence model

- [ ] Extend the spec schema and analysis IR with directional
      source/system/sink roles and evidence-bound boundary crossings.
- [ ] Add bounded branch-aware source → processing/state → sink lineage paths.
- [ ] Add review finding records and comparative snapshot fields.
- [ ] Add runtime capture session and observation records bound to commit,
      snapshot, analyzer version, scenario, and session hashes.
- [ ] Version bump, schema validation, migrations, and stale-output detection.
- [ ] Deterministic canonical writer and export for all new records.
- [ ] Evidence labels: observed, static-inferred, unknown, AI hypothesis; keep
      counts and normalization consistent across spec, query, packet, and
      workbench.

## 2. Derive — verify and close static comprehension gaps

- [ ] Audit behavior-derived conceptual architecture against decisions
      0017/0029/0049/0050 on fixtures.
- [ ] Confirm callable behavior contracts are complete: parameters, bindings,
      control flow, branches and loops, calls, data access, returns, throws,
      side effects, unknowns.
- [ ] Confirm readable type/value definitions for interfaces, aliases, enums,
      classes, exported values, and config/schema contracts.
- [ ] Confirm branch-aware flows, behavior outlines, component dossiers, and
      unknown inventory satisfy source-free comprehension.
- [ ] Add fixture-backed output-only comprehension tests for every changed
      behavior, type, flow, boundary, and lineage surface.
- [ ] Ensure non-web entry points are first-class: CLI, library API, queue,
      file, network, configuration.
- [ ] Verify the language-adapter contract for later languages; TypeScript and
      JavaScript remain first.

## 3. Review and lineage — target direction from decision 0051

- [ ] Generate directional source/system/sink boundaries and crossings from the
      static IR.
- [ ] Generate bounded branch-aware source → processing/state → sink lineage
      paths with explicit unresolved and truncated markers.
- [ ] Detect review defects with evidence and confidence: - [ ] duplicated or scattered behavior - [ ] wrong, mixed, bypassed, or leaked boundaries - [ ] boundary access from the wrong owner - [ ] unexpected source-to-sink paths - [ ] inefficient or accidental logic, unnecessary indirection, repeated work - [ ] inconsistent handling of errors, state, types, configuration, data - [ ] hidden dynamic behavior, unresolved access, truncation - [ ] poorly organized behavior or ownership
- [ ] Keep deterministic review findings separate from AI-assisted hypotheses;
      AI never decides a finding or verdict.
- [ ] Add comparative snapshot views for lineage and findings.
- [ ] Show lineage and review evidence in Map, Pipeline, and Review.
- [ ] Expose lineage and review through query, API, plugin tools, and packets
      without source reads.
- [ ] Validate with seeded AI-generated-code fixtures: defect detection,
      evidence quality, precision, and overclaim failures.

## 4. Interactive runtime capture and Run surface — target direction from 0052

- [ ] Implement the sandboxed runner for declared start or attach commands:
      readiness, filesystem, network, and environment policy, cleanup,
      per-session state reset, human launch authorization.
- [ ] Implement console input adapters on one session and observation contract: - [ ] HTTP request composer - [ ] CLI command runner - [ ] queue or event injector
- [ ] Capture observed calls, branches, state changes, data access, sink
      crossings, results and errors, timings, and unresolved steps; link them
      to static symbols, components, and flows.
- [ ] Redact at capture: headers, bodies, environment values, sink payloads; raw
      values stay only in the live app.
- [ ] Persist capture artifacts with commit, snapshot, analyzer, scenario, and
      session hash binding; detect stale and tampered artifacts; define
      retention.
- [ ] Promote a captured session to a named replayable scenario; verify
      deterministic replay without a live process.
- [ ] Reconcile static and runtime evidence: overlay observed paths and report
      divergence (dead behavior, unexpected runtime path, newly resolved or
      contradicted static edge).
- [ ] Add the workbench Run surface: launch or attach, console actions, captured
      trace overlay in Map and Pipeline, observation evidence in Review.
- [ ] Provide CLI, API, and plugin access to captured observations; keep agents
      read-only unless a later decision authorizes launch.
- [ ] Keep the input-adapter seam ready for the deferred proxied-UI adapter
      without schema, graph, lineage, or review changes.
- [ ] Add security tests: untrusted repository execution, sandbox escape, side
      effects, secret leakage, artifact tampering.
- [ ] Add validation fixtures for judging duplicated behavior and boundary
      defects from captured evidence.

## 5. Design and compare — verify existing baseline

- [ ] Audit the target design schema, typed proposals, human accept/reject flow,
      and the LLM-never-writes-`design/` boundary.
- [ ] Verify greenfield design works without repository evidence.
- [ ] Verify the gap engine reports target-only, derived-only, and missing
      connection gaps in plain language.
- [ ] Extend the design and gap model if boundary roles or review concepts
      enter the authored target architecture.

## 6. Workbench and human surfaces

- [ ] Map: verify and extend architecture, behavior and type dossiers, optional
      source evidence, and target directional boundary and lineage context.
- [ ] Pipeline: verify and extend branch-aware flows and target
      source-system-sink lineage presentation.
- [ ] Review: verify and extend proposals, gaps, actionable findings with
      evidence and confidence, and local annotations.
- [ ] Add the Run surface from section 4.
- [ ] Keep evidence classes, provenance, internal IDs, and analyzer bookkeeping
      out of the primary surface; keep them behind drill-down.
- [ ] Cover empty, loading, error, stale, and partial states; validate
      large-graph performance and interaction.
- [ ] Run `bun run build:workbench` after UI changes.

## 7. Validation and evaluation

- [ ] Add fixture-backed comprehension tests for all changed behavior, state,
      type, flow, lineage, and review outputs.
- [ ] Add seeded AI-generated repositories with expected review defects.
- [ ] Output-only reviewers answer behavior, state, type, error, data, boundary,
      and flow questions with zero source-dependent answers.
- [ ] Reviewers trace source → system → sink from output alone with explicit
      unknowns for unresolved or truncated paths.
- [ ] Calibrate findings: unsupported claims and unexplained certainty fail.
- [ ] Determinism: same commit, analyzer, rules, prompt, model, and captured
      session set produce identical output.
- [ ] Run real-repository validation and performance checks.
- [ ] Update interview, equivalence, and validation gates for lineage, review,
      and runtime observation records, including stale recovery.

## 8. CLI, API, plugin, query, and bundle

- [ ] Extend `spec query` for lineage, review, runtime observation, and
      divergence questions.
- [ ] Extend `spec check` for new generated records and runtime bindings.
- [ ] Align `spec runtime ...` capture and collect commands and scenarios.
- [ ] Include new artifacts with hashes and manifest entries in `spec export`,
      `spec bundle`, and the audit bundle.
- [ ] Add API and SSE endpoints for capture sessions, observations, replay,
      lineage, and review findings.
- [ ] Extend opencode plugin tools to expose lineage, review, and runtime evidence
      read-only; enforce the agent authority boundary.

## 9. Security, privacy, and reproducibility

- [ ] Harden and document the sandbox execution boundary.
- [ ] Redact secrets in lineage, review evidence, and capture artifacts.
- [ ] Enforce path containment, localhost binding, CSRF and origin checks, and
      allowed origins.
- [ ] Enforce artifact hashing, stale and tamper detection, and read-only
      generated output.
- [ ] Bind captured session sets to reproducible snapshots and verify bundle
      hashes.
- [ ] Keep the security, privacy, and reproducibility docs aligned with the
      implemented boundary.

## 10. Documentation and status

- [x] Record decision 0052 and amend decisions 0016, 0048, and 0051.
- [x] Update principles, security, vision, problem, and glossary for explicit
      runtime capture.
- [x] Update architecture, workflow, API, UX, non-web, and adoption docs.
- [x] Update roadmap, open questions, evaluation, validation, README, and docs
      index.
- [ ] Keep all unimplemented work marked target direction in docs.
- [ ] Link new decision records and docs from `docs/index.md` as work lands.
- [ ] Run formatting, lint, typecheck, tests, and workbench build for future
      changes.

## 11. Definition of done — app described in the docs

- [ ] A reviewer can explore architecture, behavior, types, flows, dossiers,
      lineage, and findings in the workbench without reading source.
- [ ] A reviewer can run declared scenarios from the workbench and see observed
      source → processing → sink paths overlaid with explicit unknowns.
- [ ] Seeded AI-generated codebases are reviewable: duplicated or scattered
      behavior, boundary violations, inefficient logic, and inconsistent
      handling are detected with evidence and calibrated confidence.
- [ ] Design and compare flows work; humans own `design/`; LLM never decides.
- [ ] Snapshots are reproducible, stale artifacts rejected, authority and
      security invariants hold, and docs match implementation.
