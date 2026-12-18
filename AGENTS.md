# AGENTS.md

`CODING_STYLE.md` is normative for this repository. Read it before changing
code.

## Active development

This repository is in active development. The current architecture is a working
design, not a compatibility contract.

- The strict rules in `CODING_STYLE.md` apply everywhere. Existing violations
  are refactor debt, not precedent.
- Delete dead, duplicated, or superseded code instead of preserving it.
- Refactor across module boundaries when the current design requires it.
- Do not add compatibility shims, deprecation wrappers, or feature flags for
  internal code unless a versioned external contract requires them.
- Complete migrations. Do not leave two architectures or half-finished paths.
- Replace obsolete tests, fixtures, and documentation in the same change.
- Search references before deleting. Use `rg`, the type checker, and the tests.
- Record product or module-boundary changes as a decision record.
- Keep documentation status-honest: describe planned or target models as
  planned or target until they are implemented.
- Run `bun run format`, `bun run lint`, `bun run typecheck`, and `bun test`
  after refactoring.
- Behavior, type, flow, packet, or query changes require fixture-backed
  deterministic output assertions. Changes to what output displays or how a
  reviewer understands and judges it also require updating the affected
  output-quality evaluation tasks, fixtures, and expected information gaps or
  refinements.
- Output tests are product-quality evaluations of what the app communicates to
  a real reviewer, not integration or e2e tests. They use frozen generated
  output and workbench surfaces, an output-only reviewer, a separate source
  verifier, key-information display and discoverability checks, and remaining
  refinement reporting. The legacy comprehension interview/equivalence
  pipeline was refactored into the output-quality harness under decision
  [0053](docs/design-decisions/0053-output-quality-tests.md) (checklist 7.2);
  its reviewer-task rubric was elaborated in checklist 7.3, its reviewer/verifier
  roles, prompts, tools, commands, and report writers were polished in
  checklist 7.4 (evaluation never grants approval or a verdict), and its
  seeded reviewer and hidden-information fixtures landed in checklist 7.7;
  calibration thresholds remain pending (7.8).

## Direction

Decision records [0016](docs/design-decisions/0016-generated-spec-product.md),
[0017](docs/design-decisions/0017-behavior-derived-architecture.md),
[0020](docs/design-decisions/0020-target-design-human-surface.md),
[0030](docs/design-decisions/0030-workbench-pipeline-surface.md),
[0050](docs/design-decisions/0050-source-free-comprehension.md),
[0051](docs/design-decisions/0051-ai-generated-code-review-and-lineage.md),
[0052](docs/design-decisions/0052-interactive-runtime-capture.md), and
[0053](docs/design-decisions/0053-output-quality-tests.md) are
the product direction. The tool has three implemented capabilities and partially
implemented runtime capture, with one audience, the human engineer. Its primary use case is
reviewing and judging AI-generated codebases through generated evidence rather
than reading the generated source: finding duplicated or scattered behavior,
bad boundaries, inefficient or accidental logic, and inconsistent handling of
state, errors, types, data, and configuration.

- **Derive**: the current architecture is generated from repository evidence.
  `spec/` is generated output; input configuration lives in
  `spec-framework.json`. Generated records are evidence, never intent.
- **Design**: the target architecture is authored in `design/architecture.json`
  with typed, schema-validated records. It never requires repository evidence,
  so greenfield design works. LLM plugins draft changes as proposals in
  `design/proposals.json`; only a human accepts or rejects them, in the
  workbench Review surface. LLM tools never write
  `design/architecture.json` directly and never accept/reject; the sole LLM
  write is appending a pending typed proposal to `design/proposals.json` via
  `spec_design_propose`; only human workbench decisions apply proposals.
- **Compare**: a deterministic gap engine reports, in plain language, target
  elements with no implementation, derived behavior with no place in the
  design, and code connections the design does not have.
- **Operate**: an ingested LCOV artifact adds level C runtime rows. Observed and
  unobserved behavior is explicit, and operational completeness is claimed only
  for the declared scenario. Analysis never executes repository code.
- **Capture (partial)**: launch a declared scenario from the workbench console
  in a sandbox, drive HTTP, CLI, or queue/event inputs, and observe
  entry-surface evidence linked to matched static entry surfaces and overlaid
  on the static model with explicit unknowns; internal callable/branch/state/
  sink observation, broker-native queue transports, and deeper overlays remain
  target direction; see decision
  [0052](docs/design-decisions/0052-interactive-runtime-capture.md).
- The workbench is the human surface: Map, Pipeline, Review, Run, and
  Checklist. Map holds the
  derived architecture, behavior/type dossiers, and optional source evidence
  drill-down. Pipeline holds branch-aware generated entry-point flows. Review
  holds pending design proposals, gaps, and findings. Run holds explicit
  sandboxed capture. Checklist follows attached checklist runs. The workbench
  never shows
  evidence classes, provenance strings, analyzer bookkeeping, or
  generated-document listings on the primary surface.
- **Source-free comprehension**: generated output is the primary comprehension
  surface. Behavior contracts, type/value definitions, behavior outlines,
  branch-aware flows, and dossiers must answer architecture, behavior, state,
  type, data, error, configuration, and impact questions without opening source
  files. Source paths are evidence metadata, not required reading. Secrets stay
  redacted and unknowns stay explicit; raw source bodies remain forbidden.
- **Source-system-sink lineage**: the target review model separates directional
  source boundaries (where information enters), owned system interiors
  (processing, state, control flow), and sink boundaries (where information
  leaves). Bounded branch-aware lineage paths must make it clear where data
  comes from, how it is processed, and where it goes, with unresolved or
  truncated paths explicit. Source and sink are boundary roles, never internal
  components.
- Conceptual architecture is derived from behavior, interfaces, and data flow.
  Directories and file names are implementation evidence only and never create
  a component alone. Capability module labels require exported service behavior.
  Component dossiers own only their behavior and surfaces; reaching entry
  surfaces remain relations or context.
- AI is evidence-bound, never decides a proposal, and never approves, rejects,
  passes, or fails a check.
- Curated LikeC4, StrictDoc, Quint, contract sidecars, mapping curation, and
  hash-locked approval stay retired. The target design model of decision 0020
  is the only authored state.
- Do not hand-edit `spec/generated/`.

## Formatting rule

Run the formatter over all files before finishing a task or committing:

```sh
bun run format
bun run format:check
```

- Use Prettier, do not hand-format.
- `bun run format` runs `prettier --write .`.
- Generated spec output is ignored by `.prettierignore`; regenerate it with
  `bun run bin/spec.ts analyze` when needed.
- Use `bun run dev` for Vite hot reload while changing workbench assets. Run
  `bun run build:workbench` before finishing; CI builds production assets.
- Fix formatting with `bun run format`, then re-run `bun run lint`,
  `bun run typecheck`, and `bun test`.
