# Generated spec validation

## Output-quality tests (decision 0053)

Decision record
[0053](../design-decisions/0053-output-quality-tests.md) defines output tests as
product-quality evaluations of what the app communicates to a real reviewer,
not integration or end-to-end tests. They use frozen generated output, query
surfaces, packets, and rendered workbench surfaces: an output-only reviewer
performs understanding, review, lineage, and runtime-capture tasks without
source; a separate source-only verifier checks correctness; the report records
whether key information is displayed or discoverable, any missing or hidden
information, unsupported claims, explicit unknowns, and remaining refinements.

The legacy interview, equivalence, and validation pipeline that measured the
earlier source-free comprehension goal was replaced by the output-quality
harness in checklist 7.2: frozen output binding, an output-only reviewer, a
separate source-only verifier, quality-dimension reports, and the computed
gate (zero source-dependent fair answers, zero unsupported claims, complete
fair tasks, explicit gaps and unknowns, deterministic reproduction). Its
stored reports and gates are legacy evidence and do not satisfy the
output-quality evaluation. The elaborated real-reviewer task rubric is defined
in checklist 7.3 (`src/interview/quality.ts`, documented in
`docs/evaluation.md`); seeded reviewer and hidden-information fixtures
landed in checklist 7.7, while the display/discoverability measurement method
(7.5), refinement tracking ledger (7.6), tracked quality gates and metrics,
real-repository runs, and numeric calibration thresholds (7.8) remain
pending.

## Source-free comprehension gate (legacy, retired)

The gate described below was deleted with the legacy pipeline in checklist
7.2. It is retained only as the historical validation record; it is not a
current gate and does not count toward output-quality evaluation.

Decision record [0050](../design-decisions/0050-source-free-comprehension.md)
makes source-free comprehension the enabling validation target. Current
generated-spec v8 output must pass:

- matrix A/B2 threshold checks plus construct-level branch-path, state-mutation,
  error-path, type/config, call-chain, and flow-path recall;
- output-only comprehension questions answered from generated output, query
  surfaces, or frozen packet without source reads;
- zero source-dependent fair answers (`answerable_from_output=false` rejects a
  validated gate);
- canonical unknown counts and normalized labels across generated spec, query,
  packet, and workbench from decision
  [0082](../design-decisions/0082-evidence-labels.md);
- owned-only component surfaces without unrelated reaching entry surfaces;
- byte-identical deterministic output across repeated analyses.

The historical validation results below remain evidence for earlier versions
and do not satisfy the source-free gate or the output-quality evaluation.

## Review and source-system-sink gate (deterministic seeded-fixture gate and output-quality harness implemented; live real-repository reviewer runs and numeric calibration pending)

Decision record
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) extends
the gate toward reviewing AI-generated codebases. Static lineage paths,
directional boundary roles, and deterministic review findings are implemented
in generated-spec v8 output. The scoped deterministic seeded-fixture portion
of the evaluation gate is implemented and checked in:
`tests/seeded-review-validation.test.ts` runs the analyzer over the frozen
`review-signals` fixture and consumes its committed expected-defect inventory
(`tests/fixtures/repositories/review-signals/expected-review-defects.json`),
requiring recall 1.0 and precision 1.0 against the inventory (zero unexpected
deterministic review findings, and zero deterministic review findings on the
`review-clean-control` fixture), supported evidence with enum confidence and
explicit unknowns, zero overclaim failures, and identical findings across
repeated and reversed-file analysis. This scoped gate does not satisfy the
output-only reviewer evaluation from decision
[0053](../design-decisions/0053-output-quality-tests.md); it claims no
complete codebase quality, runtime completeness, or approval. The companion
`expected-reviewer-inventory.json` beside the expected-defect inventory
(checklist 7.7) binds every seeded defect to its 7.3 rubric topic, expected
packet surface, and cited evidence sections, and inventories the
directional crossings, lineage statuses, and unresolved paths (including the
dynamic fetch/dispatch ingestion path, which stays an explicit unknown).
That binding is exercised deterministically by the interview quality,
packet, and service tests through the frozen-packet harness, including the
frozen hidden-information packet whose hidden facts are present in
structured output but absent from the presented packet surface; it is
stored fixture evidence for the reviewer harness, not a live reviewer run
and not a substitute for one. The remaining checks are quality dimensions for that refactored
output-quality evaluation:

- output-only reviewers identify seeded duplicated/scattered behavior, bad or
  bypassed boundaries, inefficient/accidental logic, and inconsistent handling
  with zero source-dependent fair answers;
- reviewers answer where information enters, how the system processes or mutates
  it, and where it leaves from generated output alone;
- every source and sink boundary has a directional role, resolved target or
  explicit unresolved marker, evidence, and confidence;
- every entry point has lineage paths with explicit unresolved markers, and any
  future limit cutoff is also explicit;
- source-system-sink claims never confuse boundary roles with internal
  components;
- review findings cite generated evidence, keep AI hypotheses separate, and
  contain no unsupported claims;
- repeated analyses produce identical lineage paths, findings, and packet
  hashes.

Decisions
[0052](../design-decisions/0052-interactive-runtime-capture.md),
[0057](../design-decisions/0057-runtime-capture-contracts.md),
[0058](../design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
and
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
and
[0060](../design-decisions/0060-network-allowlist-and-readiness.md)
define runtime-capture checks. Capture record validation, artifact hash
binding, redaction schema, read-only replay, stale/tamper rejection,
fail-closed Linux sandbox launch with human-only workbench authority, network
allowlist enforcement and TCP/HTTP readiness, the CLI live input adapter with
session artifact persistence, the HTTP request composer, and the queue/event
adapter over sandbox stdin are implemented; broker-native queue transports
remain target direction:

- capture records include scenario/session bindings, observation schema,
  hash chain, exact artifact hashes, and leaf-only redacted fields;
- captured observations keep observed, inferred, and unknown labels distinct
  and remain scenario-scoped, never claiming complete runtime behavior;
- promoted replay validates stored hashes without a live process and computes
  current-snapshot staleness separately;
- the scoped seeded-capture gate
  (`tests/seeded-capture-review-validation.test.ts`) pairs the frozen
  `review-capture` fixture — duplicated behavior plus mixed and bypassed
  boundary defects reachable through its `orders.shown` queue entry surface —
  with the committed promoted capture under
  `review-capture/scenarios/SCN-review-capture/`, validates and replays it
  read-only, links its observations via `RuntimeCaptureStaticIndex` to the
  matched entry point, symbol, component, flow, lineage paths, and boundary
  crossings (explicit unlinked reason for the missing-match observation),
  recomputes `REV-004` only for that concrete missing-match observation, and
  requires scoped recall 1.0 and precision 1.0 against
  `expected-capture-defects.json` using stable generated identities, with zero
  unexpected deterministic or runtime findings, zero overclaim failures, and
  identical findings, linkage, and runtime findings across repeated and
  reversed-file analysis; the `review-capture-clean` fixture and the existing
  `review-clean-control` fixture yield zero deterministic review findings and
  zero `REV-004` findings. This gate covers entry-surface capture only: it
  claims no internal callable, branch, state, or sink observation, no codebase
  or runtime completeness, and does not satisfy the output-only reviewer
  harness from decision
  [0053](../design-decisions/0053-output-quality-tests.md) by itself. The
  companion `expected-reviewer-inventory.json` (checklist 7.7) binds its
  five defects — including the scenario-scoped `REV-004` runtime task — to
  the 7.3 rubric topics, packet surfaces, and evidence sections, and
  cross-checks the inventoried crossings and lineage statuses against the
  generated spec during the promoted read-only replay; live output-only
  reviewer evaluation over the same frozen output remains the harness's
  separate concern;
- capture artifact writers target only `.spec/runtime/` and `scenarios/`,
  never generated output, source files, or `design/`;
- static analysis and workbench rendering never execute repository code;
  human-launched capture runs only a declared scenario in a sandbox, stops and
  cleans up, resets session state, isolates filesystem/network/environment and
  limits, and fails closed on unsupported policy or unavailable backend;
- CLI input and observed output summaries are redacted at capture before
  persistence; HTTP query, header, body, and response-payload redaction and
  queue event header/body redaction are implemented; environment values are
  handled names-only with an `environment-values` marker and never persisted,
  and sink payloads (sandbox stdout/stderr, HTTP response bodies) persist
  only as counts/status plus length/SHA-256 summaries with `sink-payload`
  markers.

Date: 2026-11-13

Scope: generated-spec v2 historical validation, behavior-derived conceptual
architecture. Decision record [0017](../design-decisions/0017-behavior-derived-architecture.md).
Current generated output is v3 with relationship code evidence.

Analyzer version: `typescript:1`

AI hypotheses and AI-assisted findings were disabled for this run so
determinism and spec hashes remain reproducible. The AI diagnostic path is
covered by `tests/ai-diagnostics.test.ts` with a fake provider. Verification-run
persistence is covered by `tests/verification-runs.test.ts`, including the
assertion that `spec check` does not modify the canonical spec. Contract
coverage is covered by `tests/contracts.test.ts`; derived interpretations by
`tests/interpretations.test.ts`. `spec check` additionally validates runtime
capture bindings against the current generated snapshot (decisions
[0057](../design-decisions/0057-runtime-capture-contracts.md) and
[0059](../design-decisions/0059-cli-capture-adapter-and-session-persistence.md)):
tampered, missing, incomplete, or manifest-mismatched local/promoted captures
are errors that fail the verification run and exit 1, integrity-valid captures
bound to another snapshot are visible warnings that do not fail the run, and
current captures are silent; `tests/generated-check.test.ts` covers these
cases together with invalid boundary, lineage, and finding records.

## Repositories

| Repository  | Role             | Commit     | Tracked TS/JS files |
| ----------- | ---------------- | ---------- | ------------------: |
| `boring`    | Small control    | `b5097edb` |                  13 |
| `llm-ruler` | Medium workspace | `7fd64646` |                 408 |
| `TiCrafter` | Large workspace  | `5c7833ae` |                 766 |

Validation used temporary Git clones under `/tmp/spec-framework-validation`. The
original repositories were not analyzed or modified. `llm-ruler` and `TiCrafter`
had existing local changes; their status was unchanged before and after
validation.

## Summary

| Repository  | Analysis | Conceptual | Components | Relationships | Behavior | Flows | Findings | Unassigned | Directory-only | Deterministic |
| ----------- | -------: | ---------: | ---------: | ------------: | -------: | ----: | -------: | ---------: | -------------: | ------------- |
| `boring`    |    2.31s |         64 |          3 |           112 |       30 |    30 |       63 |       0.0% |              0 | yes           |
| `llm-ruler` |   10.20s |        396 |          9 |           619 |      328 |   328 |    1,602 |      14.9% |              0 | yes           |
| `TiCrafter` |   31.01s |        536 |         13 |           562 |      491 |   491 |    2,933 |      10.5% |              0 | yes           |

All three generated specs passed schema validation, reference validation, label
grammar checks, path-secret checks, and approval-status checks.

## Behavior-derived metrics

| Repository  | Mapped files per component | Summaries without evidence | Directory-only components |
| ----------- | -------------------------: | -------------------------: | ------------------------: |
| `boring`    |                       3.33 |                          0 |                         0 |
| `llm-ruler` |                      29.67 |                          0 |                         0 |
| `TiCrafter` |                      36.31 |                          0 |                         0 |

## Contract coverage

| Repository  | Contracts | Verification targets |
| ----------- | --------: | -------------------: |
| `boring`    |         2 |                    3 |
| `llm-ruler` |        10 |                   77 |
| `TiCrafter` |         1 |                  194 |

Unassigned implementation remains visible instead of becoming conceptual
architecture. Rename stability is covered by
`tests/conceptual-architecture.test.ts`; labels and conceptual IDs are unchanged
when a source directory is renamed.

## Performance

### Analysis

| Repository  |   Time |    RSS | Spec size | Database size |
| ----------- | -----: | -----: | --------: | ------------: |
| `boring`    |  2.31s | 349 MB |   0.70 MB |      <0.01 MB |
| `llm-ruler` | 10.20s | 718 MB |  33.99 MB |      64.98 MB |
| `TiCrafter` | 31.01s | 737 MB |  16.40 MB |      61.12 MB |

Spec size includes implementation identities and mappings.

### Workbench API

Median and max over five requests.

| Repository  | Architecture | Graph depth 2 | Graph depth 4 | Generated spec |
| ----------- | -----------: | ------------: | ------------: | -------------: |
| `boring`    |    0ms / 6ms |     0ms / 2ms |     1ms / 1ms |      8ms / 8ms |
| `llm-ruler` |  1ms / 251ms |     2ms / 5ms |     5ms / 5ms |  384ms / 436ms |
| `TiCrafter` |   1ms / 76ms |     1ms / 1ms |     3ms / 3ms |   92ms / 103ms |

Proposed gates:

| Repository  |   Analysis | Graph depth 2 | Graph depth 4 |
| ----------- | ---------: | ------------: | ------------: |
| `boring`    |   under 5s |   under 300ms |   under 800ms |
| `llm-ruler` |  under 30s |   under 500ms |  under 1500ms |
| `TiCrafter` | under 120s |  under 1000ms |  under 3000ms |

All passed.

## Determinism

Each repository was analyzed twice from a clean generated state with the same
commit and analyzer version. Generated spec hashes matched, including snapshot
identity, conceptual IDs, mapping IDs, flow IDs, and finding IDs.

## Qualitative review

### `boring`

- Generated components: `API boring`, `APP boring`, and observed HTTP/CLI
  behavior surfaces.
- Detected package bin, shebang, application main, exported library APIs, and
  HTTP routes.
- Conceptual labels came from anchors, not source directories.
- Findings were dominated by unresolved calls plus unused internal symbols.

### `llm-ruler`

- Generated components: `API llm-ruler`, `APP llm-ruler`, and HTTP route groups
  such as `HTTP /config`, `HTTP /graphs`, and `HTTP /sessions`.
- Mapped 29.67 files per component; 14.9% of implementation stayed unassigned.
- Unknowns are dominated by dynamic or unresolved calls. This is expected and
  visible.
- The generated spec is large because it includes implementation identities and
  behavior-reachability mappings.

### `TiCrafter`

- Generated 13 conceptual components and 562 conceptual relationships without
  schema or reference failures.
- Mapped 36.31 files per component; 10.5% of implementation stayed unassigned.
- Analysis stayed under the 120s gate and under 1 GB RSS.

## Fixes made for v2

- Added behavior-anchor grouping and reachability through resolved calls and
  imports.
- Added deterministic human-readable labels with `label_evidence` and raw role/anchor fields.
- Kept files, symbols, and directories out of the conceptual graph.
- Added implementation identities, mapping records, and explicit unassigned
  coverage.
- Added optional AI hypotheses as separate, cited records that cannot change
  labels, identity, summaries, or status.
- Threaded entry point overrides through `spec-framework.json` instead of the
  retired `spec/implementation/entrypoints.json`.
- Updated the workbench to a conceptual-first graph with an implementation
  overlay and unassigned implementation panel.

## Limitations

- Static unknown ratios remain high in dynamically typed call sites.
- Library API class entry points can produce shallow flows.
- Unassigned implementation remains between 10% and 15% on large workspaces
  because dynamic resolution and unreachable code stay explicit.
- AI hypothesis quality is not measured here; AI was disabled for determinism.
- Browser frame-rate profiling is not included; validation measures API latency
  and built asset size.
- Analysis executes no repository code.

## Reproduction

```sh
bun run validate:generated
```

The command writes `/tmp/spec-framework-validation/report.json` and
`/tmp/spec-framework-validation/report.md`.
