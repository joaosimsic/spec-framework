# 0038 — Behavioral equivalence evidence

Status: accepted. Amended by
[0039](0039-source-derived-equivalence.md),
[0043](0043-interview-consistency-evidence.md),
[0045](0045-verifiable-source-review-and-answer-budget.md),
[0047](0047-bounded-operational-completeness.md), and
[0050](0050-source-free-comprehension.md). Amended by
[0053](0053-output-quality-tests.md): equivalence pipeline pending
output-quality test refactor. Amends
[0032](0032-interview-validation-pipeline.md),
[0033](0033-paged-frozen-interview-evidence.md),
[0036](0036-interview-component-dossiers.md), and
[0037](0037-interview-pipeline-hardening.md).

Decision 0039 supersedes this decision's self-referential first matrix with a
source-derived matrix built from the raw analysis export and an independent
callable census. This decision's behavior contracts, packet/workbench surfaces,
and matrix areas remain the foundation. Runtime evidence ingestion is defined by
[0047](0047-bounded-operational-completeness.md) and
[0048](0048-runtime-evidence-ingestion.md); sandboxed execution remains follow-up
work.

## Context

The interview pipeline can validate a report even when the report asked only a
small subset of the behavior a repository contains. A validated report proves
that the chosen questions were answered truthfully against the frozen packet and
source. It does not prove that an output-only reader and a source-only reader
reach the same understanding of the codebase.

Two equivalence levels are required:

- **A — architecture and static-behavior equivalence.** Every generated element,
  relation, entry point, boundary, flow, finding, unknown, and coverage item is
  represented and traceable.
- **B2 — line-level behavior equivalence.** Every first-party callable,
  including private and internal callables, exposes a behavior contract with
  parameters, returns, throws, side effects, ordering, control flow, normalized
  condition text, and source anchors.

The current analyzer has no control-flow graph. `returns` and `errors` are
empty, branch discovery is bounded to a limit marker, and the generated
behavior record is a single generic statement per entry point. B2 therefore
requires new analysis, generation, presentation, and evaluation work. It is not
a presentation-only change.

## Decision

### Equivalence contract

Equivalence is a bounded, evidence-backed matrix, not an open-ended claim.

Each row contains:

- a stable row id;
- the source anchor that proves the behavior;
- the question or claim under test;
- the expected behavior from source;
- the output behavior record or packet section;
- status: `represented`, `missing`, `wrong`, `unknown`, `not_applicable`, or
  `redacted_equivalent`;
- confidence.

Three independent roles participate:

- an **output-only reader** sees the frozen generated output and no source;
- a **source-only reader** sees snapshot-bounded source and no generated output;
- an **equivalence judge** sees both answers and the source, and decides each
  row.

A row passes only when both readers reach the same behavior. A judge cannot
invent a claim that neither reader produced.

### Scope

B2 covers all first-party TypeScript callables in the analyzed snapshot,
including private, protected, and internal functions, methods, constructors,
getters, setters, and arrow functions.

Test and fixture callables are labeled separately. They are evidence about
behavior, not product behavior by default. Vendor, dependency, generated, and
excluded trees remain out of scope.

Runtime evidence is optional. It may strengthen rows with the `runtime` evidence
class, but absence of runtime evidence is an explicit unknown, not a failed
equivalence claim.

### Behavior contracts

A behavior contract is separate from an architecture element and a flow.

It records:

- callable identity, qualified name, file path, and owner;
- parameters with names, types, optional/rest/default flags;
- return expressions and return types;
- thrown errors and error paths;
- side effects;
- data reads, data writes, and external calls;
- call ordering;
- control-flow nodes and edges;
- branch predicates;
- preconditions, postconditions, and invariants where statically visible;
- covering tests;
- unknowns and confidence;
- source anchors and normalized expression text.

Control-flow node kinds:

`entry`, `block`, `if`, `switch`, `loop`, `try`, `catch`, `throw`, `return`,
`await`, `call`, `read`, `write`, `external`, `unknown`, and `exit`.

Behavior records are deterministic. They are sorted by stable identity, not by
filesystem traversal order. Line and column numbers are attributes, never
identity.

### Normalized source expressions

The output may contain normalized behavior expressions for conditions, returns,
throws, and side-effect arguments.

Normalization:

- strip comments;
- collapse insignificant whitespace;
- preserve identifiers, literals, operators, calls, and expression structure;
- record `file`, `start_line`, `start_column`, `end_line`, and `end_column`;
- record a deterministic text fingerprint;
- keep the full expression in the structured record.

Raw source excerpts remain forbidden. This means no copied function bodies, no
whole-file dumps, and no arbitrary multi-line source regions. The output carries
the specific expression needed to describe behavior, plus an anchor for the
original source.

Examples:

```text
condition: config.mode === "strict"
anchor: src/config.ts:41:7-41:37

return: result.code
anchor: src/cli.ts:88:19-88:30

throw: new ConfigError("missing root")
anchor: src/config.ts:52:15-52:52
```

### Secret-like literal redaction

Normalized expressions can contain credentials, tokens, URLs, environment
values, or customer data. Policy choice: redact secret-like literals while
preserving expression structure.

- Apply the existing `SecretRedactor` policy before behavior records are
  persisted, frozen into a packet, or sent to any AI reader.
- Replace the secret-like span with `[REDACTED]`.
- Keep the source anchor exact.
- Mark rows whose equality depends on a redacted literal as
  `redacted_equivalent`.
- Never treat a redacted literal as evidence that the original value is absent
  from source.
- Never log, render, or transmit the original value.

The source anchor lets a human with repository access inspect the original
value. The generated output intentionally does not reproduce it.

### Output surfaces

The target surfaces are:

- generated behavior records in `spec/generated/spec.gen.json`;
- paged behavior sections in the interview packet;
- behavior summary, conditions, returns, errors, side effects, and anchors in
  the workbench node dossier;
- a behavior query endpoint for exact structured records;
- source-reader links from every anchor;
- an equivalence matrix report for evaluation.

[0050](0050-source-free-comprehension.md) supersedes the claim that behavior
output is never a replacement for source. Generated output is the primary
comprehension surface; source anchors remain evidence metadata, and secrets or
unresolved semantics stay explicit.

### Interview and validation

- The question planner consumes the equivalence matrix. It must cover every
  entry-point group, public contract, in-scope callable family, branch family,
  return family, error family, data channel, and external boundary.
- The five fixed anchors remain for comparability, but are never sufficient.
- The answerer remains output-only.
- A source-only reader answers the same matrix rows without generated output.
  [0045](0045-verifiable-source-review-and-answer-budget.md) bounds that sample
  and requires expected-to-source excerpts.
- The equivalence judge compares the two answer sets and source.
- Reports map answers to matrix rows, not only to packet sections.
- Validation criteria add structural coverage, behavior recall, claim
  precision, contract completeness, unknown calibration, output/source
  agreement, and run stability.
- A report cannot validate when large matrix areas were never asked about.

### Evaluation

The matrix is the primary evaluation artifact.

Suggested acceptance thresholds:

- inventory parity: 100%;
- B2 callable coverage: 100% represented or explicitly unknown;
- deterministic branch, return, and error coverage: 100%;
- substantive claim precision: 100%;
- unsupported claims: 0;
- semantic agreement between output-only and source-only readers: at least 95%;
- deterministic extraction stable across repeated runs;
- held-out repositories pass the same thresholds.

Thresholds are recorded per repository. A threshold pass does not imply complete
runtime equivalence.

## Implementation order

1. Publish this decision and update the affected architecture, evaluation,
   security, and workflow documents. Done.
2. Build the equivalence matrix harness and prove A. Done.
3. Add behavior IR, control-flow extraction, and redaction for B2. Done.
4. Generate behavior records and expose paged packet, workbench, and query
   surfaces. Done.
5. Make interview questions coverage-driven and add the source-only role. Done.
6. Add behavior-coverage validation criteria. Done.
7. Add optional runtime evidence after static B2 acceptance. Follow-up.

## Consequences

Positive:

- A validated interview becomes evidence about coverage, not only about the
  selected questions.
- Output and source can be compared row by row.
- Every behavior fact has a source anchor.
- Dynamic behavior remains visible as unknown rather than silently missing.
- Secret-like literals do not leak into generated output or AI context.

Negative:

- Behavior output is much larger and requires paging.
- Normalized expressions are source-like and need careful redaction.
- Some semantics remain unrecoverable statically.
- LLM judges introduce variance; deterministic rows and repeated runs are
  required.
- Existing generated-spec schemas and versioning must change.

## Rules

- Never claim equivalence without the matrix.
- Never let an output-only reader see source.
- Never let a source-only reader see generated output.
- Never let a judge see implementation plans or patch diffs.
- Never copy raw function bodies, full files, or arbitrary source blocks.
- Never persist or transmit an unredacted secret-like literal.
- Never silently truncate a normalized expression.
- Never treat an unresolved or dynamic behavior as observed.
- Never treat a validated report as product approval.
- Never mark B2 implemented before the behavior extractor, records, and matrix
  are present.
