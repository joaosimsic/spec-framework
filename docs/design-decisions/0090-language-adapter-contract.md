# 0090 — Language-adapter contract for later languages

Status: accepted.

## Context

Decision [0012](0012-architecture-intelligence.md) made TypeScript/JavaScript
the first languages behind a language-adapter contract so support could grow
without changing the architecture model. The generated spec contract stays
language-neutral, and later adapters must contribute the same IR, architecture,
flows, contracts, and findings that source-free comprehension
([0050](0050-source-free-comprehension.md)) and source-system-sink review
([0051](0051-ai-generated-code-review-and-lineage.md),
[0054](0054-directional-boundary-model.md),
[0055](0055-lineage-path-contract.md)) consume.

In the implementation the seam was implicit: the TypeScript adapter exposed
only an `analyze` method with TypeScript-specific positional options, and the
executor and scanner hard-coded the TypeScript adapter and its language and
extension strings. No registry, dispatch, or second-adapter proof existed; the
documented multi-method adapter interface in the analysis-engine document did
not exist in code.

## Decision

- One exported `LanguageAdapter` contract lives in
  `src/analysis/language-adapter.ts`: `id`, `version`, supported languages,
  supported extension-to-language mapping, and
  `analyze(root, files, options)` returning `Result<IrSnapshot, string>`. The
  contract carries no TypeScript-compiler types. Generic analysis options are
  entry-point overrides and lineage scale limits; TypeScript-specific
  extraction stays inside the TypeScript adapter.
- `TypeScriptAdapter` implements the contract and is the only registered
  adapter by default through `LanguageAdapterRegistry.createDefault()`.
- `LanguageAdapterRegistry` validates registrations (unique adapter ids,
  languages, and extensions; every extension maps to a declared language) and
  resolves adapters by language, file, or extension. Registration failures are
  `Result` failures, never silent fallbacks.
- The scanner derives its extension-to-language map from the registry adapters
  it is given; its default registry is the default registration above.
  `*.schema.json` files keep their existing `json` scan language for generated
  schema contracts and are claimed by no adapter.
- The analysis executor dispatches scanned files to adapters by supported
  language only, validates each returned snapshot with `IrValidator`, merges
  the results deterministically (elements, relationships, entry points,
  findings, and behaviors by id; callables by file, line, column, and id), and
  recomputes directional boundaries and lineage from the merged IR with the
  configured lineage limits before validating the merged snapshot. Files in
  unregistered languages are scanned when a registered extension claims them,
  but are never sent to an adapter that does not support their language.
- The execution result reports the contributing adapters: a single adapter
  keeps its plain `id` and `version` (TypeScript-only runs stay
  `typescript`/`2`); multiple adapters join sorted ids and versions with `+`.
- No second real language is added. Later real languages remain target
  direction until an adapter is registered; the contract is proven with a stub
  adapter in tests.

## Consequences

Positive:

- A new language contributes the same `IrSnapshot` and flows through the
  scanner, executor, validation, boundary analysis, lineage analysis, and
  every downstream consumer without changes to those consumers.
- TypeScript/JavaScript behavior and deterministic output are unchanged:
  TypeScript-only executor output matches direct adapter output, including
  boundaries and lineage recomputed from the merged IR.

Negative:

- The executor recomputes boundaries and lineage even though the TypeScript
  adapter already computes them for direct callers; the recomputation is
  deterministic and identical for a single adapter, at the cost of one extra
  pass over the merged IR.
- Adapter registration is a composition-time concern. The executor builds its
  scanner from the same registry it dispatches with, so scanning and dispatch
  agree; a standalone scanner uses the registry it is given (or the default
  registration).
