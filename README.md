# spec-framework

[![ci](https://github.com/joaosimsic/spec-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/joaosimsic/spec-framework/actions/workflows/ci.yml)

**Status: architecture engineering tool for humans.** The tool has three
implemented capabilities and one audience, the human engineer. Its primary use
case is reviewing and judging AI-generated codebases: rather than relying on
unreadable generated source, you inspect a deterministic, evidence-bound model
to find duplicated or scattered behavior, bad boundaries, inefficient or
accidental logic, and inconsistent handling of state, errors, types, data, and
configuration. Interactive runtime capture from the workbench is partially
implemented: fail-closed Linux sandbox launch, network allowlists and TCP/HTTP
readiness, the CLI, HTTP, and queue/event live input adapters, active-session
artifacts, and local read routes exist from decisions
[0052](docs/design-decisions/0052-interactive-runtime-capture.md),
[0057](docs/design-decisions/0057-runtime-capture-contracts.md),
[0058](docs/design-decisions/0058-linux-sandbox-backend-and-launch-authority.md),
[0060](docs/design-decisions/0060-network-allowlist-and-readiness.md),
[0059](docs/design-decisions/0059-cli-capture-adapter-and-session-persistence.md),
[0061](docs/design-decisions/0061-http-capture-adapter.md),
[0064](docs/design-decisions/0064-workbench-run-surface.md), and
[0065](docs/design-decisions/0065-queue-event-capture-adapter.md);
the workbench Run surface, declared scenario listing, CLI/HTTP/queue console,
and promotion controls are implemented, and captured inputs link to uniquely
matched static entry surfaces and components from decision
[0067](docs/design-decisions/0067-capture-static-linkage.md), and the first
scenario-scoped unexpected-path divergence rule from decision
[0068](docs/design-decisions/0068-runtime-reconciliation.md), and recomputed
runtime findings appear in Review with local annotations and read-only
query/plugin access from decision
[0069](docs/design-decisions/0069-runtime-findings-review-query.md), with an
entry-surface capture overlay on Map and Pipeline from decision
[0070](docs/design-decisions/0070-capture-trace-overlay.md); broker-native queue
transports, internal callable linkage, dead-behavior/resolved-unknown
reconciliation, and deeper internal trace overlays remain target direction.

- **Derive**: analyze a local TypeScript/JavaScript repository and reconstruct
  its architecture and behavior from source — entry points, public surfaces,
  calls, control flow, state changes, types, data access, external boundaries —
  as generated, evidence-bound records. The output is the source-free
  comprehension surface: behavior outlines, type/value definitions,
  branch-aware flows, dossiers, and queries answer comprehension questions
  without opening source files. Source paths remain evidence metadata; secrets
  stay redacted and unknowns stay explicit. Decision
  [0051](docs/design-decisions/0051-ai-generated-code-review-and-lineage.md)
  extends this into explicit directional boundaries, branch-aware source →
  system → sink data lineage, and review-oriented findings.
- **Design**: author a target architecture in `design/architecture.json` from
  an LLM discussion without depending on the LLM's probabilistic output. The
  plugin drafts typed proposals; you accept or reject them in the workbench.
  Greenfield design works without any repository evidence.
- **Compare**: a deterministic gap engine reports architecture-level
  differences in plain language: target components with no implementation,
  derived components with no place in the design, and code connections the
  design does not have.
- **Capture (partial)**: launch a declared scenario from the workbench Run
  console, drive HTTP, CLI, or queue/event inputs, inspect redacted
  observations linked to matched static entry surfaces, review
  scenario-scoped divergence findings for unmatched inputs in Run and Review,
  annotate findings locally, promote replays, and inspect an entry-surface
  capture overlay on Map and Pipeline; runtime findings are also available
  through read-only query and plugin tools. Internal callable linkage,
  dead-behavior/resolved-unknown findings, deeper internal trace overlays, and
  broker-native queue transports remain target direction.

Decision records [0016](docs/design-decisions/0016-generated-spec-product.md),
[0017](docs/design-decisions/0017-behavior-derived-architecture.md),
[0020](docs/design-decisions/0020-target-design-human-surface.md),
[0022](docs/design-decisions/0022-map-review-workbench.md),
[0029](docs/design-decisions/0029-comprehensible-capability-graph.md),
[0030](docs/design-decisions/0030-workbench-pipeline-surface.md),
[0038](docs/design-decisions/0038-behavioral-equivalence.md),
[0039](docs/design-decisions/0039-source-derived-equivalence.md),
[0050](docs/design-decisions/0050-source-free-comprehension.md),
[0051](docs/design-decisions/0051-ai-generated-code-review-and-lineage.md),
[0052](docs/design-decisions/0052-interactive-runtime-capture.md),
[0053](docs/design-decisions/0053-output-quality-tests.md),
[0054](docs/design-decisions/0054-directional-boundary-model.md),
[0055](docs/design-decisions/0055-lineage-path-contract.md),
[0056](docs/design-decisions/0056-review-finding-contract.md), and
[0057](docs/design-decisions/0057-runtime-capture-contracts.md)
define the product boundary. The workbench has five human surfaces: Map for
architecture, behavior/type dossiers, and optional source evidence; Pipeline
for generated branch-aware entry-point flows and source→system→sink lineage
presentation; Review for proposals, gaps, and actionable findings; Run for
explicit sandboxed runtime capture from decision 0052; and Checklist for
attached autonomous checklist runs, live progress, logs, accepted commits, and
blocked items. Evidence classes, provenance strings, and analyzer bookkeeping
stay behind explicit drill-down. Machine-facing data stays reachable through
the CLI and plugin.

## What it does

- Scans registered local repository roots without executing code.
- Builds a language-neutral implementation graph: files, symbols, imports,
  calls, inheritance, entry points, and data access.
- Reconstructs a conceptual system from behavior. Entry points seed services;
  shared exported services become capability components; directories and files
  are implementation evidence.
- Shows capability interactions by default so the Map answers composition and
  dependency questions without source.
- Generates complete callable behavior contracts with parameters, declarations,
  control flow, branch labels, calls, state changes, returns, throws, side
  effects, and redacted normalized expressions.
- Generates readable definitions for interfaces, type aliases, enums, class
  shapes, exported values, and config/schema contracts.
- Renders deterministic behavior outlines and branch-aware bounded flows from
  normalized contracts, never raw source bodies.
- Serves behavior, type, and flow comprehension through query tools and
  workbench dossiers without requiring source reads.
- Generates directional boundary endpoints and crossings plus branch-aware
  source → system → sink lineage that shows where information enters, how it
  is processed, and where it leaves, with unresolved paths and cycle markers
  explicit.
- Partial: explicit human-launched runtime capture from the local workbench
  routes with a fail-closed Linux sandbox, allowlisted TCP networking, TCP/HTTP
  readiness, a CLI stdin adapter, an HTTP request composer, and a queue/event
  stdin envelope adapter, driven from the workbench Run surface. Sessions and
  observations are hash-bound to the snapshot and redacted at capture, and
  HTTP, CLI, and queue inputs link to uniquely matched static entry surfaces,
  symbols, components, flows, lineage paths, and boundary crossings, and
  unmatched inputs produce scenario-scoped divergence findings. Broker-native
  transports, internal callable linkage, dead-behavior/resolved-unknown
  reconciliation, and deeper internal static-model overlays remain target direction, and
  unobserved behavior stays inferred or unknown.
- Runs deterministic architectural and review diagnostics, including duplicated
  or scattered behavior, unresolved boundary access, unresolved lineage paths,
  configured boundary ownership violations, configured unexpected source-to-sink
  paths, repeated boundary work, shared boundary ownership, mixed, bypassed,
  and leaked boundaries, inefficient logic, inconsistent handling, unclear
  behavior ownership, and unassigned or ambiguous implementation ownership;
  other review categories remain target direction.
- Stores typed target-design records with schema validation.
- Records LLM-drafted design proposals and applies them only after human
  acceptance.
- Compares architecture units against the target design deterministically.
- Matches target elements by optional anchors (package, command, route) before
  names.
- Separates AI-assisted hypotheses from deterministic findings.
- Stores analysis snapshots per commit in `.spec/analysis.sqlite`.
- Exports `spec/generated/spec.gen.json`.

It does not approve specifications, infer normative intent, prove formal
correctness, or reconstruct complete runtime behavior.

## What makes it different

- **Generated, not hand-maintained.** The derived architecture is generated
  from evidence; it is never curated.
- **Designed, not improvised.** The target architecture is authored state:
  typed, versioned, schema-validated. LLMs draft it; humans own it.
- **Deterministic gap reporting.** Distance between code and design comes from
  a rule engine with plain-language findings, not AI prose.
- **Human surface.** The workbench speaks architecture, not analyzer internals.
- **Evidence-bound AI without authority.** AI may explain or hypothesize over
  evidence. It never decides a proposal, approves, rejects, passes, or fails a
  check.
- **Local-first.** SQLite and portable artifacts; no hosted service.
- **Non-web first.** CLI, library, file, queue, and network surfaces are
  first-class observations.

## Quick start

```bash
bun install
bun run dev
```

`bun run dev` analyzes the repository, starts the Bun workbench API, and starts
the Vite dev server with hot reload. Open `http://localhost:5173`; Vite proxies
`/api` requests to the local workbench server.

To serve an existing snapshot without rebuilding or re-analyzing:

```bash
bun run build:workbench
bun run bin/spec.ts workbench
```

To design an architecture from a discussion, run opencode with the
`plugin/opencode` plugin installed, discuss the architecture, and let the
agent draft proposals with `spec_design_propose`. Review and accept them in the
workbench Review surface.

## CLI

```text
spec doctor [--fix] [--json]
spec analyze [--analysis-root <path>]... [--json]
spec generate [--json]
spec generated show <section> [--json]
spec projects [list|add <path>|remove <id>] [--json]
spec snapshots [list|show <id>|compare <from> <to>] [--json]
spec export [--json]
spec query [--json]
spec runtime collect [--coverage <path>] [--scenario <id>] [--json]
spec runtime list [--json]
spec runtime show <scenario-id> <session-id> [--json]
spec runtime validate [--json]
spec runtime replay <scenario-id> [--json]
spec equivalence [--run <id>] [--json]
spec check [--json]
spec interpret [--kind contract|verification|all] [--json]
spec bundle [--output <dir>] [--force] [--json]
spec workbench [--host <host>] [--port <port>] [--allowed-origin <origin>]... [--analysis-root <path>]...
spec version
spec help
```

The retired commands `init`, `map`, `architecture generate`, `start`, `change`,
`refactor`, `next`, and `approve` are removed.

## Outputs and authored state

```text
.spec/analysis.sqlite
spec/generated/spec.gen.json
spec/generated/analysis.gen.json
design/architecture.json
design/proposals.json
```

Decisions 0052, 0057, 0058, and 0059 add runtime capture sessions and
observations under `.spec/runtime/` and promoted replayable scenarios under
`scenarios/`; capture never writes `spec/generated/`, source files, or
`design/`. CLI and HTTP live inputs, local artifact-backed session routes, the
workbench promotion action, Run surface, and read-only plugin capture tools are
implemented; capture entry-surface overlays, Review runtime findings, and
read-only query/plugin findings are implemented; broker-native queue transports
and deeper internal callable/branch/state/sink trace overlays remain target
direction.

`spec/` is generated output and is ignored by Git. Do not hand-edit it.
`design/` is authored state: commit it, review it in pull requests, and let the
proposal flow change it. LLM tools never write `design/architecture.json`
directly and never accept/reject; the sole LLM write is appending a pending
typed proposal to `design/proposals.json` via `spec_design_propose`; only
human workbench decisions apply proposals.

Inputs for analysis live in `spec-framework.json` at the repository root.

## Configuration

The target root configuration file is `spec-framework.json`:

```json
{
  "version": 2,
  "project": { "name": "my-project" },
  "analysis": {
    "roots": ["."],
    "exclude": ["dist", "coverage"],
    "flow_analysis": true
  },
  "diagnostics": {
    "ARC-002": { "threshold": 12 },
    "ARC-003": { "threshold": 12 },
    "REV-006": {
      "forbid": [{ "component": "Orders", "channel": "database", "role": "sink" }]
    },
    "REV-007": {
      "forbid": [{ "source_channel": "environment", "sink_channel": "http" }]
    }
  },
  "runtime": {
    "scenarios": [{ "id": "tests", "coverage": "coverage/lcov.info" }]
  },
  "ai": {
    "provider": "local"
  }
}
```

Runtime evidence is ingested from an existing LCOV file or captured explicitly
through a declared runnable scenario. Static analysis never executes repository
code. Operational completeness is claimed only for the declared scenario.
Configuration version 2 supports declared runnable scenarios; the local
workbench Run surface can discover declared scenarios, launch and stop sandboxed
sessions, send CLI, HTTP, or queue event inputs, inspect observations, and
promote stopped captures and overlay captured entry-surface evidence on Map
and Pipeline, while broker-native queue transports and deeper internal trace
overlays remain target direction.

AI provider configuration lives outside the repository, normally at
`$XDG_CONFIG_HOME/spec-framework/ai.json` or `$SPEC_AI_CONFIG`. Remote providers
require explicit opt-in.

## Architecture

```text
Repository
  -> scanner
  -> TypeScript adapter
  -> common analysis IR
  -> derived conceptual architecture and observed contracts
  -> static flows
  -> deterministic diagnostics
  -> optional AI hypotheses
  -> SQLite snapshot
  -> spec.gen.json
  -> workbench

Discussion
  -> LLM plugin tools
  -> typed design proposals
  -> human review in the workbench
  -> design/architecture.json

Derived architecture + design/architecture.json
  -> gap engine
  -> plain-language gap findings

Declared scenario (partial)
  -> human launch from workbench Run console
  -> sandboxed capture session and observations
  -> entry-surface static linkage and REV-004 mismatch findings
  -> Review annotations plus read-only query/plugin findings
  -> entry-surface capture overlay on Map and Pipeline
  -> target: deeper internal reconciliation over Map and Pipeline
```

See:

- [Architecture overview](docs/architecture/overview.md)
- [Analysis engine](docs/architecture/analysis-engine.md)
- [Generated spec model](docs/architecture/spec-model.md)
- [Architecture graph](docs/architecture/architecture-graph.md)
- [Functional flows](docs/architecture/functional-flows.md)
- [Architectural diagnostics](docs/architecture/architectural-diagnostics.md)
- [System workspace](docs/workflow/system-workspace.md)
- [Architecture intelligence API](docs/api/architecture-intelligence-api.md)
- [Opencode plugin](docs/workflow/opencode-plugin.md)
- [Repository acquisition checklist](CHECKLIST.md)

## Refinement loop

The development-only refinement loop runs inside opencode. It judges generated
output against the analyzed repository, then asks an isolated reviser to improve
the analyzer. It uses the workbench end-user view and never edits generated
output.

Requirements are opencode, bun, and Chrome/Chromium. From the spec-framework
checkout, with the opencode plugin loaded:

```text
/spec
```

The command refines the current working directory and accepts no subject path.
By default it runs autonomously without a revision cap until the representation
passes or the run reaches a handoff stop. An optional positive integer after
`/spec` sets a maximum accepted candidate revision cap. A second optional
integer sets gate retries after a failed candidate gate; the default is 1. A
third optional integer sets verification retries after a judged candidate
rejection; the default is 1. Workbench assets are built automatically on first
use. A baseline preflight runs before the first model role; a failing analyzer
stops the run immediately. The command starts `spec-refine`, which calls
`spec_refine_start`. A deterministic driver in the plugin owns the loop and
runs each of `spec-blind-reader`, `spec-judge`, `spec-refiner`, and
`spec-reviser` in a fresh opencode session. Each role records its own validated
output, and the driver removes the session after every step, so model context
does not accumulate across revisions. Each candidate revision is built in an
isolated worktree from the last accepted candidate. Gate checks run on the
candidate, and a full blind judgment verifies it before promotion. The reviser
runs targeted checks; the gate owns the full suite and determinism.
Output tests are product-quality evaluations, not integration or e2e tests;
decision [0053](docs/design-decisions/0053-output-quality-tests.md) refactors
the legacy blind judgment and comprehension checks into reviewer tasks over
frozen output and workbench surfaces, including displayed-information gaps and
remaining refinements.
Select models per role in opencode config, for example:

```jsonc
{
  "agent": {
    "spec-judge": { "model": "opencode/gpt-5" },
    "spec-refiner": { "model": "opencode/gpt-5" },
    "spec-reviser": { "model": "opencode/gpt-5" },
  },
}
```

Control commands run in opencode and default to the latest run:

| Command                                             | Purpose                                                   |
| --------------------------------------------------- | --------------------------------------------------------- |
| `/spec [revisions] [gate-retries] [verify-retries]` | Start the loop with optional budgets                      |
| `/spec-refine-list`                                 | List refinement runs, newest activity first               |
| `/spec-check`                                       | Run deterministic gates only, with no model loop          |
| `/spec-refine-status [run]`                         | Show phase, revision, attempt, score, timing, and paths   |
| `/spec-refine-review [run]`                         | Read the report, scorecard, judgment, and patch summary   |
| `/spec-refine-patch [run]`                          | Show the final patch text                                 |
| `/spec-refine-apply [run]`                          | Apply the final patch to the working tree, unstaged       |
| `/spec-refine-cancel [run]`                         | Stop the latest active run and write its patch and report |
| `/spec-refine-doctor`                               | Check bun, git, opencode, Chrome, assets, and the plugin  |

`/spec-check` runs format checking, lint, typecheck, the full test suite, path
guards, and determinism against an isolated snapshot. It never starts or
advances a refinement run. Use it to validate gate or analyzer changes in about
a minute instead of running the full model loop.

Two primary modes handle the loop:

| Mode                     | Use                                                                    |
| ------------------------ | ---------------------------------------------------------------------- |
| `spec-refine`            | Starts and runs the loop after `/spec`                                 |
| `spec-refine-maintainer` | Runs `/spec-refine-*` control and check commands from a second session |

The loop runs in the plugin while opencode is running. Open a second opencode
session, select `spec-refine-maintainer`, and control the run there.
`/spec-refine-status` is refinement-run status; `/spec-status` is generated-spec
status.

A candidate that regresses the accepted representation or does not improve it is
discarded. Up to the verification-retry budget, the refiner gets the rejected
judgment, blind analysis, and candidate patch, then tries another isolated
candidate from the accepted commit. When an issue exhausts its retry budget, the
run defers that planned issue and continues with the remaining actionable issues
from the current judgment. Repeated blockers, blockers that require out-of-scope
work, and runs with no plannable issues left stop for handoff. A gate failure
discards the candidate; up to the gate-retry budget, the refiner gets the gate
report and tries another isolated candidate. Before blind judgment, the candidate delta must change at
least one packet section the plan declared as `expected_delta`. A no-op
candidate is rejected before blind/judge and consumes a verification retry. An
empty blind analysis is rejected and keeps the run in the blind phase. A
nondeterministic gate records both generated specs and a bounded diff. The gate
stops at the first path or command failure. Reports include severity, accepted
revision, attempts, verification retries, pre-judgment rejections, stop reason,
and per-role token, cost, and duration usage. Status includes live phase timing.
Later packets include a delta against the last accepted evaluation.

Runs persist under `.spec/refinement/<run>/` with a `state.json` record, so
status, review, patch, apply, and doctor work after an opencode restart. Active
orchestration itself does not resume after restart.

The final patch is generated from the accepted candidate and written to the run
directory for human review. A run with no accepted candidate shows "no accepted
changes" and lists rejected candidate patches instead of an empty success.
`/spec-refine-cancel` discards an in-progress candidate and finalizes the last
accepted revision; `/spec-refine-apply` writes an approved patch into the main
working tree, unstaged. It never stages or commits. See decision records
[0025](docs/design-decisions/0025-refinement-candidate-loop.md),
[0026](docs/design-decisions/0026-gate-only-check-and-retry-budget.md),
[0027](docs/design-decisions/0027-refinement-verification-retries.md), and
[0028](docs/design-decisions/0028-candidate-delta-guard.md).

## Checklist implementation loop

`bun run checklist` runs an attached autonomous development loop over unchecked
items in `CHECKLIST.md` with a live terminal dashboard; the workbench Checklist
surface shows the same live run state and can start runs attached to the
workbench server. The run snapshots the current working tree into an isolated
local branch and worktree. For each eligible item, fresh short-lived triager,
worker, and reviewer processes run in separate contexts; the driver gates the
work, blocks items that need human decisions, fail twice, or make no progress
across two worker windows, checks the item only after review, and commits
accepted items on the run branch. Human-decision blocks are persisted in a
repository-local ledger and skipped by later runs until explicitly unblocked;
automated roles may not add or modify `docs/design-decisions/` records. Worker
context windows carry only
deterministic handoff data, and timeouts, crashes, and OpenCode unavailability
retry in fresh processes without consuming attempts while preserving partial
work. Each role writes bounded logs and every transition is recorded in a
durable event journal. Role processes and gate commands run in memory-bounded
user scopes when systemd-run is available, and lineage analysis uses explicit
configurable scale limits with `cutoff-limit` unknowns. When no eligible item
remains it waits for checklist changes or an explicit unblock instead of
stopping. Ctrl-C stops an attached run and kills active role groups. Control
commands are `/checklist-status [run]`, `/checklist-review [run]`,
`/checklist-cancel [run]`, and `/checklist-unblock [run] [item]`. See decisions
[0088](docs/design-decisions/0088-autonomous-checklist-loop.md) and
[0089](docs/design-decisions/0089-lineage-scale-limits-and-process-guard.md).

## Interview and validation pipeline

Output tests are product-quality evaluations of what the app communicates to a
real reviewer, not integration or end-to-end tests. Decision
[0053](docs/design-decisions/0053-output-quality-tests.md) refactors the
existing comprehension pipeline into reviewer tasks over frozen generated
output and workbench surfaces for the review, lineage, and runtime-capture
goal. The output-only reviewer records what it understood, where key
information was displayed or discoverable, any missing or hidden information,
unsupported claims, and remaining refinements; a separate source-only verifier
checks correctness. The implemented pipeline below measures the legacy
comprehension goal until that refactor lands.

The development-only interview pipeline is the fast legacy comprehension signal
before a full refinement run. It writes a report per interview and validates
pending reports independently later.

```text
/spec-interview
/spec-validate
```

`/spec-interview` starts the source-aware `spec-interview` agent and the
output-only `spec-answerer` agent. The interview freezes an A/B2 matrix built
from the raw `analysis.gen.json` export and an independent callable census. The
primary pages that matrix, writes three to five dynamic questions from the
repository snapshot, and cites the tested matrix rows with `matrix_row_ids`; the
five fixed anchors (purpose, composition, responsibilities, interactions,
boundaries) are added automatically. The question set must cover every required
matrix area, including callable, branch, return, error, data, external,
public-contract, entry-point, and structural areas. The answerer sees the
complete compact generated packet, fetches required sections in pages, and
records its own answers. A source-only reviewer records verdicts and evidence
for the frozen matrix sample without seeing generated output. The primary grades
every answer against source and the frozen sections the answerer cited, and
records improvement suggestions. The report includes the matrix and source-review
hashes, coverage, thresholds, source agreement, all questions, answers, grades,
suggestions, and awareness metrics.

`/spec-validate` refreshes generated output, scans reports whose output, packet,
matrix, and source-review hashes still match, and marks changed reports `stale`.
Pending reports are gated against fixed criteria: gap presence, suggestion value,
evidence, scope, novelty, structural coverage, behavior recall, claim precision,
contract completeness, unknown calibration, output/source agreement, and run
stability. Validation recomputes coverage from question-to-row mappings,
recomputes matrix thresholds, and recomputes source agreement instead of
trusting report summaries. A validated report must pass every matrix threshold,
cover every required matrix area, and reach at least 95 percent source agreement.
A passing report becomes `validated`; a failing report becomes `rejected` with
reasons.

`/spec-equivalence` builds the A/B2 matrix, delegates source verification to the
source-only reader, and reports represented, missing, wrong, unknown, and
redacted-equivalent rows. The CLI equivalent is `spec equivalence`.

Artifacts live under `.spec/interviews/<report-id>/` with `matrix.json`,
`source-review.json`, `report.md`, `report.json`, and later `validation.md` and
`validation.json`. Interview state
persists in `state.json`; reports persist across sessions. Validation never
edits files, implements suggestions, or starts refinement. A validated report is
evidence for a human decision, not approval.

A validated report is not proof that output and code are equivalent. Decision
[0039](docs/design-decisions/0039-source-derived-equivalence.md) defines the
source-derived matrix for architecture/static-behavior equivalence and B2
line-level behavior equivalence. B2 coverage includes every first-party callable,
including anonymous callbacks, normalized conditions and returns with exact
anchors, and redacted secret-like literals. Source and test/fixture scopes are
labeled. Interview reports map questions to matrix rows, freeze a source-only
review, and cannot validate with uncovered matrix areas or unverified source
agreement. See also decision records
[0032](docs/design-decisions/0032-interview-validation-pipeline.md),
[0033](docs/design-decisions/0033-paged-frozen-interview-evidence.md), and
[0037](docs/design-decisions/0037-interview-pipeline-hardening.md).

## Verification

```bash
bun run format
bun run format:check
bun run lint
bun run typecheck
bun test
bun run build:workbench
```

## Security

- Localhost-only workbench by default.
- Explicit analysis roots and canonical path containment.
- Static analysis is read-only; repository code is never executed during
  analysis or rendering.
- Runtime capture executes only human-launched declared scenarios in a
  fail-closed OS-level sandbox, redacts CLI and HTTP inputs/outputs at capture,
  and writes only runtime capture artifacts under `.spec/`; observations link
  only to uniquely matched static entry surfaces, overlays entry-surface capture
  evidence on Map and Pipeline, while broker-native queue transports, internal
  callable linkage, and deeper internal trace overlays remain target
  direction.
- Secret and environment files are excluded from analysis and AI context.
- AI output is schema-validated against snapshot elements, files, and lines.
- LLM tools never write `design/architecture.json` directly and never
  accept/reject; the sole LLM write is appending a pending typed proposal to
  `design/proposals.json` via `spec_design_propose`; only human workbench
  decisions apply proposals.

See [Security](docs/security.md).
