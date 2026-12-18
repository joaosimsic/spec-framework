# Tooling

## Core

| Component       | Choice                              | Notes                                                     |
| --------------- | ----------------------------------- | --------------------------------------------------------- |
| CLI             | TypeScript + Bun                    | Runs source directly and ships a bin entry                |
| Analysis        | TypeScript compiler API             | Files, symbols, calls, imports, entry points, data access |
| Persistence     | `bun:sqlite`                        | Local snapshots and jobs                                  |
| Generated spec  | JSON                                | Canonical `spec/generated/spec.gen.json`                  |
| Target design   | JSON + Ajv                          | Authored `design/architecture.json`, validated            |
| Gap engine      | TypeScript rules                    | Deterministic plain-language findings                     |
| Workbench       | React/Vite                          | Human surface: Map and Review                             |
| Graph           | d3-force and canvas/SVG             | System expansion and flow highlighting                    |
| Diagnostics     | TypeScript rules                    | Deterministic findings                                    |
| AI              | Optional OpenAI-compatible provider | Evidence-bound and schema-validated                       |
| Audit           | Generated HTML/JSON                 | No approval lock                                          |
| Retired exports | LikeC4, StrictDoc                   | Retired by 0016; not dependencies or generated exports    |

## Development loop

```bash
bun install
bun run dev
```

`bun run dev` analyzes the repository, starts the Bun workbench API on
`127.0.0.1:4173`, and starts Vite on `http://localhost:5173` with React Fast
Refresh. Vite proxies `/api` to the Bun server. Frontend edits hot reload;
server edits require restarting the dev command. Override the API target or web
port with `SPEC_WORKBENCH_API_TARGET` and `SPEC_WORKBENCH_WEB_PORT`.

## Required commands

```bash
bun install
bun run build:workbench
bun run bin/spec.ts analyze
bun run bin/spec.ts workbench
```

## Optional tools

- Node/Bun test runner for project tests;
- configured build or typecheck commands;
- local OpenAI-compatible endpoint for AI hypotheses and design drafting.

LikeC4, StrictDoc, and Quint are retired curated-spec tools under decision
[0016](design-decisions/0016-generated-spec-product.md): they are not
dependencies, spec inputs, or generated exports, and no exporter for them is
composed by this repository. Configured external checks, when used, are
recorded as derived verification evidence; how external-checker evidence is
hashed remains an open question in [open-questions](open-questions.md).

## CI

```bash
bun run format:check
bun run lint
bun run typecheck
bun test
bun run build:workbench
bun run bin/spec.ts analyze
bun run bin/spec.ts check
```

CI should verify:

- generated artifacts reproduce deterministically;
- no generated file is hand-edited;
- no workbench route reads curated spec sources;
- no approval path exists;
- secrets are excluded;
- schema versions are compatible.

## Repository layout

```text
spec-framework.json       committed input configuration
.spec/analysis.sqlite     local disposable snapshot database
spec/generated/           generated output
design/                   authored target design and proposals
src/                      implementation
tests/                    tests
```

Generated output is not source. `design/` is authored state: commit it and
review it like any other source change.

## Failure policy

- Missing repository root: fail.
- Unreadable source file: finding or warning.
- Compiler program failure: analysis failure.
- Unresolved call: finding or unknown, not a guessed edge.
- Missing optional external checker: unknown, not silent pass.
- Incompatible generated schema: refuse to render.
- AI invalid reference: reject output.
