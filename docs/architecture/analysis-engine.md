# Analysis engine

Status: implemented for the current IR v8, the language-adapter contract from
decision [0090](../design-decisions/0090-language-adapter-contract.md) with
TypeScript/JavaScript as the only registered adapter (later real languages
remain target direction until an adapter is registered), B2 line-level behavior extraction,
type/value definitions, directional boundary endpoints and crossings from
decision [0054](../design-decisions/0054-directional-boundary-model.md),
branch-aware source-system-sink lineage paths from decisions
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and
[0055](../design-decisions/0055-lineage-path-contract.md), and review finding
records from decision
[0056](../design-decisions/0056-review-finding-contract.md). Remaining review
signal categories remain target direction; interactive runtime
capture is partially implemented, entry-surface static linkage and the first
runtime divergence rule are implemented by decisions
[0067](../design-decisions/0067-capture-static-linkage.md) and
[0068](../design-decisions/0068-runtime-reconciliation.md), and internal
callable/trace overlays and remaining static/runtime reconciliation remain
target direction from
[0052](../design-decisions/0052-interactive-runtime-capture.md).

## Purpose

The analysis engine turns a registered repository into a language-neutral
intermediate representation (IR) that downstream layers can trust.

It answers:

- what files and symbols exist;
- how modules and symbols reference each other;
- which calls are statically resolvable;
- where entry points enter the system;
- which data sources and sinks are observable.

It does not answer intent, approval, or complete runtime behavior.

## Pipeline

```mermaid
flowchart LR
    ROOT[Registered repository] --> SCAN[Scanner]
    SCAN --> LANG[Language registry]
    LANG --> ADP[Language adapter]
    ADP --> IR[Common IR]
    IR --> RES[Symbol resolver]
    RES --> DEP[Dependency and call graph]
    DEP --> STORE[SQLite snapshot]
    STORE --> JSON[Generated JSON]
```

## Scanner

The scanner is language-agnostic. It derives its extension-to-language map
from the language adapters registered with it — by default the default
registration, which contains only the TypeScript adapter — rather than from a
hard-coded language table. A file whose extension no registered adapter
claims is not scanned. `*.schema.json` files are the one exception: they are
scanned with the `json` language for generated schema contracts and are
claimed by no language adapter.

Inputs:

- registered repository root;
- `.gitignore` and explicit exclusions;
- file hashes and metadata.

Rules:

- never traverse outside the registered root;
- resolve or reject symlinks safely;
- exclude `node_modules`, `dist`, `build`, `coverage`, `.spec`, generated output;
- exclude secrets and environment files from analysis and AI context;
- hash file content for incremental analysis;
- record language, size, line count, and modification time.

The scanner and static analysis never execute repository code.

## Language adapter contract

Every adapter implements the same contract, exported from
`src/analysis/language-adapter.ts` per decision
[0090](../design-decisions/0090-language-adapter-contract.md):

```ts
interface LanguageAdapter {
  readonly id: string
  readonly version: string
  readonly supportedLanguages: readonly string[]
  readonly supportedExtensions: Readonly<Record<string, string>>
  analyze(
    root: string,
    files: ScannedFile[],
    options?: LanguageAnalysisOptions,
  ): Promise<Result<IrSnapshot, string>>
}
```

- `supportedExtensions` maps each claimed file extension to one of the
  adapter's `supportedLanguages` (for example `.ts` to `typescript` and `.js`
  to `javascript`); the scanner builds its extension-to-language map from
  these mappings.
- `options` carries only generic IR options: entry-point overrides and lineage
  scale limits. The contract contains no TypeScript-compiler types;
  TypeScript-specific extraction stays inside the TypeScript adapter.
- `LanguageAdapterRegistry` (`src/analysis/language-adapter-registry.ts`)
  validates registrations — unique adapter ids, languages, and extensions,
  with every extension mapping to a declared language — and resolves adapters
  by language, file, or extension. `LanguageAdapterRegistry.createDefault()`
  registers only the TypeScript adapter.

Adapters use the repository `Result` type from `src/core/result.ts` for expected
failures. Adapters return IR only. Language-specific syntax never leaks into the
architecture model.

The analysis executor dispatches each scanned file to the adapter that
supports its language, never to an adapter for a different language. It
validates every returned snapshot with `IrValidator`, merges the results
deterministically (sorted by id, callables by file, line, column, and id), and
recomputes directional boundaries and lineage from the merged IR before
validating the merged snapshot, so downstream boundary and lineage consumers
see one uniform IR regardless of which adapters contributed. The TypeScript
adapter also computes boundaries and lineage for direct callers; the executor
recomputation is deterministic and identical for a TypeScript-only run. A
TypeScript-only result reports analyzer `typescript` version `2`; multiple
contributing adapters join their sorted ids and versions with `+`.

The contract is proven with a stub second adapter in
`tests/language-adapter-contract.test.ts`, which flows through the registry,
scanner, executor, `IrValidator`, and the boundary/lineage analyzers without
changes to those consumers. No second real language is implemented; later real
languages are target direction until an adapter is registered.

### Syntax versus semantics

Tree-sitter or regex can identify a call syntactically. Resolving which
implementation is invoked requires type information and symbol indexes.

Every call edge records:

- `resolved`: static target exists;
- `ambiguous`: multiple candidate targets;
- `unresolved`: target cannot be determined;
- `external`: target is outside the repository.

The UI must show this distinction.

## Common IR

An IR element contains:

| Field                     | Meaning                                                                    |
| ------------------------- | -------------------------------------------------------------------------- |
| `id`                      | Stable identity: language, file, qualified name                            |
| `type`                    | module, class, interface, function, method, property, constant, type, enum |
| `language`                | Adapter identifier                                                         |
| `name`                    | Short name                                                                 |
| `qualified_name`          | Language-qualified name                                                    |
| `file_path`               | Repository-relative path                                                   |
| `start_line` / `end_line` | Source span                                                                |
| `parent_id`               | Containing module or type                                                  |
| `signature`               | Human-readable signature where available                                   |
| `visibility`              | public, protected, private, internal                                       |
| `exported`                | Whether the symbol is exported                                             |
| `references`              | Resolved references                                                        |
| `calls`                   | Resolved, ambiguous, unresolved, external calls                            |
| `imports`                 | Import edges                                                               |
| `inheritance`             | Extends and implements edges                                               |
| `data_access`             | Read, write, source, and sink records                                      |
| `confidence`              | observed, inferred, ambiguous, unknown                                     |
| `provenance`              | Adapter and file location                                                  |

IDs must not depend on line numbers. Line numbers are attributes and may change.

## TypeScript adapter

The first adapter uses the TypeScript compiler API. It implements the shared
`LanguageAdapter` contract as adapter `typescript` version `2`, supporting the
`typescript` language (`.ts`, `.tsx`, `.mts`, `.cts`) and the `javascript`
language (`.js`, `.jsx`, `.mjs`, `.cjs`), and it is the only adapter in the
default registration.

- build a program from the nearest `tsconfig.json`;
- fall back to explicit compiler options when no tsconfig exists;
- include production roots such as `src`, `bin`, `plugin`, `scripts`;
- exclude tests, docs, examples, generated output, and dependencies from the
  conceptual architecture;
- B2 behavior extraction may include test and fixture callables, labeled as
  test/fixture evidence rather than product behavior;
- extract modules, classes, interfaces, functions, methods, properties, and
  constants;
- resolve local references with the type checker;
- extract call targets only when statically resolvable;
- detect entry points: `package.json` bin, shebangs, exported library API, HTTP
  route registrations, CLI dispatch, and queue or event subscription
  registrations with a literal topic and a named handler symbol;
- classify data access for filesystem, network, environment, database, queue,
  and standard streams.

## Behavior and type extraction

[0038](../design-decisions/0038-behavioral-equivalence.md) adds B2 behavior
extraction for every first-party callable, including private and internal
callables. [0050](../design-decisions/0050-source-free-comprehension.md) makes
the extraction complete enough for source-free comprehension.

- Extract parameters, declarations with binding names/types/initializers,
  assignments and mutations, returns, throws, side effects, data access,
  external calls, call ordering, branches, loops, switch cases/fallthrough,
  break/continue, try/catch/finally bindings, and async boundaries.
- Build a bounded control-flow graph per callable using node kinds
  `entry`, `block`, `statement`, `declaration`, `if`, `switch`, `loop`,
  `break`, `continue`, `try`, `catch`, `throw`, `return`, `await`, `call`,
  `read`, `write`, `external`, `unknown`, and `exit`.
- Record normalized expressions and statements with `file:line:column` anchors
  and deterministic fingerprints. General statements retain semantic text;
  nested function/class bodies are never copied as raw source blocks.
- Link call nodes to resolved or ambiguous callee element IDs.
- Extract readable type/value definitions for interfaces, type aliases, enums,
  class shapes (head plus property, method, and accessor signatures, never
  bodies), and exported constants. Exported values render object- and
  array-literal initializer shapes instead of truncating at the first `{`;
  secret-like literals are redacted, including quoted keys, secret-named
  array items, and nested values. Empty definition signatures and
  unparseable, empty, or unavailable `*.schema.json` files become explicit
  unknown records rather than being skipped.
- Redact secret-like literals before persistence or AI delivery.
- Mark dynamic dispatch, reflection, runtime input, unresolved calls, and
  truncation limits as explicit unknowns.
- Keep test and fixture callables labeled separately from product behavior.
- Run an independent AST callable census, including anonymous arrows and
  callbacks, and export it with the raw behavior contracts for equivalence
  review.

Behavior and type extraction are deterministic. Static analysis never executes
repository code and never claims complete runtime behavior. Runtime evidence is
a separate artifact: ingested from a declared scenario (decision 0048) or
captured interactively in a sandbox (decisions 0052, 0057, and 0058), and is
not part of static extraction.

## Source-system-sink lineage extraction

[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md) and
[0055](../design-decisions/0055-lineage-path-contract.md) define directional
lineage over the behavior and flow model so a reviewer can see
where information enters, how the owned system processes it, and where it
leaves.

- Classify observed data access and external calls as directional source
  crossings, sink crossings, or both, with channel, resolved target or explicit
  unresolved marker, evidence, and confidence.
- Keep source and sink roles as boundary endpoints separate from internal
  components; a store or channel can play both roles when read and written.
- Compose branch-aware lineage paths from source crossings through processing
  steps (calls, declarations, conditions, state mutations, and callable
  contracts) to sink crossings, bounded by configurable scale limits from
  decision [0089](../design-decisions/0089-lineage-scale-limits-and-process-guard.md).
- Record unresolved calls, branches, and targets as explicit unknowns; every
  scale-limit cutoff is also an explicit `cutoff-limit` unknown on a truncated
  path.
- Emit review signals for duplicated or scattered processing, boundary bypasses,
  direct boundary access from the wrong owner, and unexpected source-to-sink
  reachability.

Boundary endpoint, crossing, lineage node and path, and review finding record
extraction are part of generated-spec v8 output. Deterministic `REV-001`–`REV-003`
review detectors cover duplicated behavior, unresolved boundary access, and
unresolved lineage paths from decision
[0066](../design-decisions/0066-review-signal-detectors.md), and `REV-005`
covers scattered behavior across derived components from decision
[0071](../design-decisions/0071-scattered-behavior-detector.md), and `REV-006`
covers configured boundary ownership violations from decision
[0072](../design-decisions/0072-boundary-ownership-policy.md), and `REV-007`
covers configured unexpected source-to-sink paths from decision
[0073](../design-decisions/0073-source-to-sink-policy-detector.md), and
`REV-008` covers repeated boundary work in one callable from decision
[0078](../design-decisions/0078-repeated-boundary-work-detector.md), and
`REV-009` covers shared boundary ownership from decision
[0081](../design-decisions/0081-shared-boundary-ownership-detector.md), and
`REV-010`–`REV-012` cover mixed boundary responsibility, single-owner boundary
bypasses, and direct cross-component boundary leaks from decision
[0083](../design-decisions/0083-boundary-violation-detectors.md), and
`REV-013`–`REV-015` cover unnecessary indirection, repeated conditions, and
redundant branches from decision
[0084](../design-decisions/0084-inefficiency-indirection-detectors.md), and
`REV-016`–`REV-020` cover inconsistent error, state, type, configuration, and
data handling from decision
[0085](../design-decisions/0085-consistency-drift-detectors.md), and
`REV-021`–`REV-022` cover unclear behavior and implementation ownership from
decision [0086](../design-decisions/0086-ownership-detectors.md); remaining
review signal categories remain target direction. See
[data lineage](data-lineage.md).

## Uncertainty

The engine must make incompleteness visible.

- Unresolved calls are findings, not invented edges.
- Ambiguous references carry confidence.
- Dynamic imports and runtime dispatch are marked unknown.
- External packages become external edges or gaps, not internal symbols.
- Partial analysis never claims full behavioral coverage.

## Determinism

- sort nodes, edges, and findings;
- use repository-relative paths;
- record analyzer and compiler versions;
- hash source inputs;
- avoid timestamps in generated artifacts except analysis metadata;
- bound output size and analysis depth.

## Storage

- SQLite: `.spec/analysis.sqlite`.
- Canonical generated spec: `spec/generated/spec.gen.json`.
- Detailed analysis output: `spec/generated/analysis.gen.json`.
- Snapshot key: Git commit plus analyzer, schema, rule, prompt, and model versions.
- Migrations: versioned under `src/persistence/migrations/`.

Deleting the database is safe. Re-analysis rebuilds it.

## Tests

- adapter detection;
- language-adapter contract: registry claims and validation, scanner language
  derivation, executor dispatch by supported language, deterministic merge,
  and a stub second adapter flowing through validation and boundary/lineage
  analysis unchanged;
- file scanning and exclusions;
- symlink and path traversal;
- IR identity stability;
- symbol and method extraction;
- import and call resolution;
- entry point detection;
- data access classification;
- behavior extraction for branches, returns, throws, side effects, and anchors;
- source-system-sink lineage extraction and boundary-crossing unknowns;
- secret-like literal redaction;
- deterministic behavior output;
- fixture repositories.

## Non-goals

- analyzing every language in the first release;
- complete runtime reconstruction;
- executing repository code during static analysis or workbench rendering;
  runtime capture is a separate explicit, partially implemented step
  (decisions 0052 and 0057–0070);
- inferring intent or approval;
- replacing compilers or build systems.
