# spec-framework — repo-wide acquisition checklist

Single tracked backlog for acquiring the app described in `docs/`. Check a box
only when the item is defined in a decision record or implemented and validated
with tests and docs. Keep unimplemented work marked as target direction in docs.

Output tests are product-quality evaluations of what the app communicates to a
real reviewer, not integration or end-to-end tests; see section 7 and decision
[0053](docs/design-decisions/0053-output-quality-tests.md).

## 0. Product contract and decisions still to define

- [x] Record decision 0053: output tests are product-quality evaluations for
      the review, lineage, and runtime-capture goal; the legacy comprehension
      pipeline requires refactor.
- [x] Record decision 0057: sandbox boundary with no container requirement,
      capture artifact storage and hash binding, observation schema, run
      configuration, authority, and input-adapter contract.
- [x] Define the directional boundary model contract in decision 0054:
      source/system/sink roles, channels versus resolved targets, crossings,
      owners, unknown markers.
- [x] Define the lineage path contract in decision 0055: nodes, branches and
      conditions, state steps, evidence, confidence, unresolved markers, and no
      initial budgets; any future limit cutoff must be explicit.
- [x] Define the review finding contract in decision 0056: categories, IDs,
      evidence references, enum confidence, deterministic versus AI hypothesis,
      comparative diff.
- [x] Resolve open questions for sandbox implementation, replay determinism,
      session state reset, and graph scale in decisions 0054–0057.
- [ ] Resolve open questions: provider calibration and capture base rates.
- [x] Audit docs for stale claims and status as implementation starts.

## 1. Shared spec and evidence model

- [x] Extend the spec schema and analysis IR with directional
      source/system/sink roles and evidence-bound boundary crossings.
- [x] Add branch-aware source → processing/state → sink lineage paths with
      explicit unresolved markers and no initial configured budgets.
- [x] Add review finding records and comparative snapshot fields.
- [x] Add runtime capture session and observation records bound to commit,
      snapshot, analyzer version, scenario, and session hashes.
- [x] Version bump, schema validation, migrations, and stale-output detection.
- [x] Deterministic canonical writer and export for all new records.
- [x] Evidence labels: observed, static-inferred, unknown, AI hypothesis; keep
      counts and normalization consistent across spec, query, packet, and
      workbench.

## 2. Derive — verify and close static comprehension gaps

- [x] Audit behavior-derived conceptual architecture against decisions
      0017/0029/0049/0050 on fixtures.
- [x] Confirm callable behavior contracts are complete: parameters, bindings,
      control flow, branches and loops, calls, data access, returns, throws,
      side effects, unknowns.
- [x] Confirm readable type/value definitions for interfaces, aliases, enums,
      classes, exported values, and config/schema contracts.
- [x] Confirm branch-aware flows, behavior outlines, component dossiers, and
      unknown inventory satisfy source-free comprehension.
- [x] Keep fixture-backed deterministic analysis tests for every changed
      behavior, type, flow, boundary, and lineage surface; product
      output-quality evaluations are tracked in section 7.
- [x] Ensure non-web entry points are first-class: CLI, library API, queue,
      file, network, configuration.
- [x] Verify the language-adapter contract for later languages; TypeScript and
      JavaScript remain first.

## 3. Review and lineage — target direction from decision 0051

- [x] Generate directional source/system/sink boundaries and crossings from the
      static IR.
- [x] Generate branch-aware source → processing/state → sink lineage paths
      with explicit unresolved markers and no initial configured budgets; any
      future limit cutoff must be an explicit unknown.
- [x] Detect duplicated behavior with evidence and confidence (`REV-001`).
- [x] Detect scattered behavior across unrelated owners (`REV-005`).
- [x] Detect configured wrong-owner and forbidden boundary access (`REV-006`).
- [x] Detect mixed, bypassed, and leaked boundaries beyond configured ownership
      rules (`REV-010`–`REV-012`).
- [x] Detect configured unexpected source-to-sink paths (`REV-007`).
- [x] Detect repeated boundary work within one callable (`REV-008`).
- [x] Detect broader inefficient or accidental logic and unnecessary
      indirection.
- [x] Detect inconsistent handling of errors, state, types, configuration, data.
- [x] Detect unresolved boundary access and unresolved/truncated lineage paths
      (`REV-002`, `REV-003`).
- [x] Detect shared boundary ownership across derived components (`REV-009`).
- [x] Detect remaining poorly organized behavior or ownership.
- [x] Keep deterministic review findings separate from AI hypotheses;
      AI never decides a finding or verdict.
- [x] Add comparative snapshot views for lineage and findings in Review.
- [x] Show source-to-sink lineage evidence in Pipeline and review evidence in
      Review.
- [x] Show directional boundary and lineage evidence in Map node dossiers.
- [x] Expose lineage and review through query, API, and read-only plugin tools
      without source reads.
- [x] Expose lineage and review through review packets without source reads.
- [x] Validate with seeded AI-generated-code fixtures: defect detection,
      evidence quality, precision, and overclaim failures.

## 4. Interactive runtime capture and Run surface — partial from 0052; broker transports, deeper overlays, and reconciliation target

- [x] Implement the fail-closed OS-level sandboxed runner for declared start
      commands (no container runtime required; Linux bubblewrap backend):
      log readiness, filesystem isolation, deny-all network, environment
      allowlist, resource limits, cleanup, per-session state reset, and
      human-only workbench launch authorization with one-time tokens and
      concurrency limits.
- [x] Add network allowlist enforcement through the fail-closed pasta/nftables
      network broker and TCP/HTTP readiness probes for isolated sandboxes,
      including loopback port forwarding and allowlist validation.
- [x] Implement the CLI command runner adapter on the session/observation
      contract: newline-terminated stdin input, bounded output observation,
      explicit unlinked/unknown steps, and capture-time input/output redaction.
- [x] Implement the HTTP request composer on the same session and observation
      contract with target validation, loopback resolution, transport bounds,
      and capture-time redaction.
- [x] Implement the queue/event injector adapter on the same session and
      observation contract over newline-delimited JSON envelopes on sandbox
      stdin, with validation, redaction, and Run console controls.
- [ ] Capture observed calls, branches, state changes, data access, sink
      crossings, results and errors, timings, and unresolved steps beyond
      entry-surface delivery; link internal observations to static symbols,
      components, and flows.
- [x] Link captured HTTP, CLI, and queue input observations to uniquely matched
      static entry surfaces, symbols, components, flows, lineage paths, and
      boundary crossings; keep unmatched or ambiguous inputs explicitly
      unlinked with reasons.
- [x] Redact CLI inputs and observed output summaries at capture before
      persistence; raw values stay only in the live app.
- [x] Redact HTTP headers, query strings, bodies, and response payloads at
      capture before persistence.
- [x] Redact queue headers and bodies at capture before persistence; raw
      events and observed output stay in sandbox memory.
- [x] Redact environment values and sink payloads at capture before
      persistence; broker-native queue transports remain target direction.
- [x] Persist local capture artifacts under `.spec/runtime/` with commit,
      snapshot, analyzer, scenario, and session hash binding; detect stale and
      tampered artifacts; define explicit deletion.
- [x] Promote a captured session to a named replayable scenario committed
      under `scenarios/` through the local workbench promotion action; verify
      deterministic replay from the redacted fixture without a live process.
- [x] Report unmatched captured HTTP, CLI, and queue inputs as scenario/session
      scoped `runtime_unexpected_path` findings (`REV-004`).
- [ ] Reconcile remaining static and runtime evidence: overlay observed paths
      and report dead behavior, newly resolved or contradicted static edges,
      and deeper divergence.
- [x] Add the workbench Run surface: human-confirmed sandboxed launch, CLI/HTTP
      console actions, stop, session inspection, and promotion.
- [x] Show recomputed runtime divergence findings in Review with local
      annotations and read-only query/plugin access.
- [x] Overlay captured entry-surface evidence on Map and Pipeline with explicit
      internal-execution unknowns.
- [x] Provide CLI, API, and plugin access to captured observations; keep agents
      read-only unless a later decision authorizes launch.
- [x] Keep the input-adapter seam ready for the deferred proxied-UI adapter
      without schema, graph, lineage, or review changes.
- [x] Add security tests: untrusted repository execution, sandbox escape, side
      effects, secret leakage, artifact tampering.
- [x] Add validation fixtures for judging duplicated behavior and boundary
      defects from captured evidence.

## 5. Design and compare — verify existing baseline

- [x] Audit the target design schema, typed proposals, human accept/reject flow,
      and the LLM-never-writes-`design/` boundary.
- [x] Verify greenfield design works without repository evidence.
- [ ] Verify the gap engine reports target-only, derived-only, and missing
      connection gaps in plain language.
- [ ] Extend the design and gap model if boundary roles or review concepts
      enter the authored target architecture.

## 6. Workbench and human surfaces

- [ ] Map: verify and extend architecture, behavior and type dossiers, optional
      source evidence, and target directional boundary and lineage context.
- [x] Pipeline: verify and extend branch-aware flows and target
      source-system-sink lineage presentation.
- [x] Review: verify and extend proposals, gaps, actionable findings with
      evidence and confidence, and local annotations.
- [x] Add the Run surface from section 4.
- [x] Keep evidence classes, provenance, internal IDs, and analyzer bookkeeping
      out of the primary surface; keep them behind drill-down.
- [ ] Cover empty, loading, error, stale, and partial states; validate
      large-graph performance and interaction.
- [x] Run `bun run build:workbench` after UI changes.

## 7. Output quality tests and evaluation

Output tests are product-quality evaluations, not integration or e2e tests:
real reviewer tasks against frozen generated output, query, packet, and
workbench surfaces, with a separate source-only oracle. The current
interview, equivalence, and validation pipeline measures the old comprehension
goal and is legacy pending refactor.

- [x] Inventory current output tests, interview/equivalence/validation
      tooling, agent roles, prompts, criteria, report schemas, matrix rows,
      thresholds, fixtures, and stored reports; classify keep, rewrite, or
      delete for the new goal.
- [x] Refactor the harness: keep frozen output/packet bindings, hashes,
      staleness, bounded evidence access, output-only reviewer and source-only
      verifier separation, and the refinement-suggestion loop; replace old
      comprehension questions, matrix rows, criteria, report fields, and
      thresholds.
- [x] Define real-reviewer quality tasks and rubric: understand architecture,
      behavior, state, types/config, errors, data, and flows; judge duplicated
      or scattered behavior, bad boundaries, inefficient logic, and
      inconsistent handling; trace source → processing/state → sink; interpret
      observed, inferred, and unknown runtime capture; complete tasks without
      source.
- [x] Refactor output-only reviewer and source-only verifier roles, prompts,
      tools, commands, and report writers; evaluation never grants approval or
      a verdict.
- [ ] Measure whether key information is displayed and discoverable in the
      workbench, queries, packets, and bundles, not merely present in JSON;
      cite where it appears or record an explicit missing or hidden-information
      gap.
- [ ] Report remaining refinements with evidence and track when a refinement
      closes the gap; feed actionable refinements into the refinement loop.
- [x] Refactor seeded fixtures: AI-generated codebases with seeded review
      defects, hidden or unresolved paths, directional boundaries and lineage,
      runtime capture scenarios, and hidden-information presentation failures.
- [ ] Replace old comprehension gates with quality gates: zero source-dependent
      fair answers, zero unsupported claims, explicit unknown and missing-info
      handling, successful review tasks for the declared scope, key-information
      discoverability, actionable refinements, and deterministic report
      reproduction.
- [ ] Track quality metrics separately from code correctness: reviewer task
      completion, key-information visibility, review-defect precision and
      recall, lineage clarity, runtime-capture clarity, source agreement,
      unsupported claims, unknown calibration, refinement actionability, and
      run stability.
- [ ] Run output-quality evaluations on real repositories, seeded fixtures,
      repeated snapshots, and capture scenario sets where available.
- [x] Mark legacy interview and equivalence reports as old-goal evidence;
      delete superseded comprehension matrix, criteria, report code, and tests
      instead of maintaining dual paths.
- [ ] Update docs, plugin commands, agent prompts, validation/evaluation
      references, and decision records as the refactor lands.

## 8. CLI, API, plugin, query, and bundle

- [x] Expose recomputed runtime capture findings through
      `spec query --section runtime-findings` and read-only
      `spec_runtime_findings`.
- [ ] Extend `spec query` for deeper lineage, review, runtime observation, and
      divergence questions.
- [x] Extend `spec check` for new generated records and runtime bindings.
- [ ] Align `spec runtime ...` read, validate, collect, and export commands for
      captures and promoted scenarios; CLI never launches capture.
- [ ] Include new artifacts with hashes and manifest entries in `spec export`,
      `spec bundle`, and the audit bundle.
- [ ] Add API and SSE endpoints for capture sessions, observations, replay,
      lineage, and review findings.
- [x] Extend opencode plugin tools to expose remaining lineage and review
      evidence read-only; recomputed runtime findings are exposed read-only.

## 9. Security, privacy, and reproducibility

- [ ] Harden and document the sandbox execution boundary.
- [x] Redact secrets in lineage, review evidence, and capture artifacts.
- [x] Enforce path containment, localhost binding, CSRF and origin checks, and
      allowed origins.
- [ ] Enforce artifact hashing, stale and tamper detection, and read-only
      generated output.
- [ ] Bind captured session sets to reproducible snapshots and verify bundle
      hashes.
- [x] Keep the security, privacy, and reproducibility docs aligned with the
      implemented boundary.

## 10. Documentation and status

- [x] Record decision 0052 and amend decisions 0016, 0048, and 0051.
- [x] Record decision 0053 for output-quality tests and mark the comprehension
      interview/equivalence pipeline legacy pending refactor.
- [x] Update evaluation, validation, plugin, agent protocol, roadmap, README,
      and index for output-quality evaluation.
- [x] Update principles, security, vision, problem, and glossary for explicit
      runtime capture.
- [x] Record decisions 0054–0057 for boundary, lineage, review finding, and
      runtime capture contracts and align affected docs.
- [x] Update architecture, workflow, API, UX, non-web, and adoption docs.
- [x] Update roadmap, open questions, evaluation, validation, README, and docs
      index.
- [x] Keep all unimplemented work marked target direction in docs.
- [x] Link new decision records and docs from `docs/index.md` as work lands.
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
- [ ] Output-quality evaluations show a real reviewer understands and reviews
      the declared codebase scope from output alone, key information is
      displayed or discoverable, unsupported claims are zero, and remaining
      refinements are reported and tracked.
- [ ] Legacy comprehension output tests, gates, and reports are retired; no
      old-goal evaluation counts toward the new goal.
- [x] Snapshots are reproducible, stale artifacts rejected, authority and
      security invariants hold, and docs match implementation.
