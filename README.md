# spec-framework

[![ci](https://github.com/joaosimsic/spec-framework/actions/workflows/ci.yml/badge.svg)](https://github.com/joaosimsic/spec-framework/actions/workflows/ci.yml)

**Status: architecture engineering tool for humans.** The tool has three
capabilities and one audience, the human engineer:

- **Derive**: analyze a local TypeScript/JavaScript repository and reconstruct
  its architecture from behavior — entry points, public surfaces, calls, data
  access, external boundaries — as generated, evidence-bound records.
- **Design**: author a target architecture in `design/architecture.json` from
  an LLM discussion without depending on the LLM's probabilistic output. The
  plugin drafts typed proposals; you accept or reject them in the workbench.
  Greenfield design works without any repository evidence.
- **Compare**: a deterministic gap engine reports architecture-level
  differences in plain language: target components with no implementation,
  derived components with no place in the design, and code connections the
  design does not have.

Decision records [0016](docs/design-decisions/0016-generated-spec-product.md),
[0017](docs/design-decisions/0017-behavior-derived-architecture.md), and
[0020](docs/design-decisions/0020-target-design-human-surface.md), and
[0022](docs/design-decisions/0022-map-review-workbench.md) define the product
boundary. The workbench has two human surfaces: Map for architecture, node
detail, and source; Review for proposals, gaps, and findings. Evidence classes,
provenance strings, and analyzer bookkeeping stay behind explicit drill-down.
Machine-facing data stays reachable through the CLI and plugin.

## What it does

- Scans registered local repository roots without executing code.
- Builds a language-neutral implementation graph: files, symbols, imports,
  calls, inheritance, entry points, and data access.
- Reconstructs a conceptual system from behavior. Directories and files are
  implementation evidence.
- Generates observed behavior and contract records with source evidence.
- Traces bounded static flows from entry points to sources and sinks.
- Runs deterministic architectural diagnostics.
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

`bun run dev` builds the workbench assets, analyzes the repository, and starts
the local server. Open the printed local URL; the workbench opens on the
architecture Map.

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

`spec/` is generated output and is ignored by Git. Do not hand-edit it.
`design/` is authored state: commit it, review it in pull requests, and let the
proposal flow change it. LLM tools never write `design/` directly.

Inputs for analysis live in `spec-framework.json` at the repository root.

## Configuration

The target root configuration file is `spec-framework.json`:

```json
{
  "version": 1,
  "project": { "name": "my-project" },
  "analysis": {
    "roots": ["."],
    "exclude": ["dist", "coverage"],
    "flow_analysis": true
  },
  "diagnostics": {
    "ARC-002": { "threshold": 12 },
    "ARC-003": { "threshold": 12 }
  },
  "ai": {
    "provider": "local"
  }
}
```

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
Workbench assets are built automatically on first use. A baseline preflight
runs before the first model role; a failing analyzer stops the run immediately.
The command starts `spec-refine`, which delegates to `spec-blind-reader`,
`spec-judge`, `spec-refiner`, and `spec-reviser`. The reviser must pass the
real determinism check before recording a revision. The iteration budget counts
judgment passes. The final pass is judgment-only, so the final patch is always
judged. Select models per role in opencode config, for example:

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

| Command                     | Purpose                                                   |
| --------------------------- | --------------------------------------------------------- |
| `/spec`                     | Start the loop for the current working directory          |
| `/spec-refine-list`         | List refinement runs, newest activity first               |
| `/spec-refine-status [run]` | Show phase, iteration, score, and paths                   |
| `/spec-refine-review [run]` | Read the report, scorecard, judgment, and patch summary   |
| `/spec-refine-patch [run]`  | Show the final patch text                                 |
| `/spec-refine-apply [run]`  | Apply the final patch to the working tree, unstaged       |
| `/spec-refine-cancel [run]` | Stop the latest active run and write its patch and report |
| `/spec-refine-doctor`       | Check bun, git, opencode, Chrome, assets, and the plugin  |

Two primary modes handle the loop:

| Mode                     | Use                                                          |
| ------------------------ | ------------------------------------------------------------ |
| `spec-refine`            | Starts and runs the loop after `/spec`                       |
| `spec-refine-maintainer` | Runs `/spec-refine-*` control commands from a second session |

Keep the loop session running. Open a second opencode session, select
`spec-refine-maintainer`, and control the run there. `/spec-status` is
generated-spec status, not refinement-run status.

A semantic regression reverts the previous revision and stops. Repeated
blockers, or blockers that require out-of-scope work, stop for handoff. The
gate stops at the first path or command failure. Reports include severity,
stop reason, whether the final revision was judged, and per-role token, cost,
and duration usage. Later packets include a delta section against the previous
iteration.

Runs persist under `.spec/refinement/<run>/` with a `state.json` record, so
status, review, patch, apply, and doctor work after an opencode restart. Active
orchestration itself does not resume after restart.

The final patch is left uncommitted in an isolated worktree for human review.
`/spec-refine-apply` writes an approved patch into the main working tree,
unstaged. It never stages or commits. See decision record
[0024](docs/design-decisions/0024-refinement-loop.md).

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
- Read-only analysis; repository code is never executed.
- Secret and environment files are excluded from analysis and AI context.
- AI output is schema-validated against snapshot elements, files, and lines.
- LLM tools never write the target design; every change waits for human review.

See [Security](docs/security.md).
