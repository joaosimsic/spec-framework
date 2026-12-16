# Problem

## The failure mode

AI-generated repositories fail in a specific way. The code may run, but it is
hard to judge: the same behavior is duplicated or scattered across files,
boundaries are accidental or bypassed, state and error handling are
inconsistent, and logic is written to make a feature work rather than to be
maintainable. Reading the generated source to discover these problems is slow
and unreliable, and the code itself cannot be trusted as the explanation.

The visible documentation is usually stale, incomplete, or disconnected from
implementation, so readers are forced to open source files to answer basic
comprehension and review questions. The product target is source-free
comprehension applied to code review: generated output alone must explain the
codebase and let a reviewer judge its behavior, boundaries, and logic without
relying on the generated source. See
[0050](design-decisions/0050-source-free-comprehension.md) and
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md).

LLM-written specifications make this worse. They can produce fluent prose that
looks complete while inventing components, omitting flows, and asserting
certainty that the repository does not support.

## Failure taxonomy

### 1. Undefined boundaries

Directories and packages exist, but no generated model explains which
subsystems, components, entry points, and data stores they form.

**Required mechanism:** deterministic architecture reconstruction from source
structure and imports.

### 2. Missing implementation links

A conceptual component is named, but no file, symbol, entry point, or call path
shows how it is implemented.

**Required mechanism:** stable generated IDs and direct links from generated
architecture nodes to files and symbols.

### 3. Unbounded behavior claims

A document says what the system does, but static analysis cannot prove complete
runtime behavior.

**Required mechanism:** evidence classes, confidence, explicit unknowns, and
bounded flow analysis.

### 4. Claims without provenance

A generated statement sounds authoritative but does not cite a source location,
call edge, data access, or configured check.

**Required mechanism:** every generated record carries provenance and evidence.

### 5. No verification link

Tests and contracts exist, but nothing maps them to observed behavior.

**Required mechanism:** generated verification records from test symbols,
compiler results, and configured checks.

### 6. Drift

Architecture documentation changes independently from code.

**Required mechanism:** regenerate output from the repository snapshot. Do not
inherit hand-maintained architecture files.

### 7. False confidence

Generated output hides ambiguity and presents inferred behavior as observed.

**Required mechanism:** confidence labels and unknowns at element, edge, flow,
and finding level.

### 8. Two competing models

A curated intent graph and a generated implementation graph disagree, and the
workbench joins them without a clear authority boundary.

**Required mechanism:** retire the curated model. One generated spec product,
one workbench projection.

### 9. Unclear data movement

Information enters from many sources and leaves through many sinks, but nothing
shows which source was processed by which behavior, which state changed, and
which condition led to which sink. Wrong boundaries, unexpected paths, and
hidden transformations remain invisible.

**Required mechanism:** directional source-system-sink boundary roles and
bounded, branch-aware lineage paths with explicit unresolved crossings.

### 10. Unreviewable logic

The output describes what exists but gives no basis for judging whether logic
is duplicated, scattered, inefficient, accidental, or inconsistent across the
codebase.

**Required mechanism:** source-free behavior, type, and flow evidence plus
evidence-bound review findings and comparative snapshot views over the generated
model.

### 11. Unobservable behavior

Static output cannot resolve dynamic wiring, route registration, live versus
dead behavior, or the path a real input takes through the system. A reviewer
cannot judge whether the running code matches the generated model.

**Required mechanism:** explicit, sandboxed interactive runtime capture from the
workbench. The reviewer drives declared scenarios and observes calls, branches,
state changes, and sink crossings as evidence overlaid on the static model,
with unresolved steps and unobserved behavior explicit. See decision
[0052](design-decisions/0052-interactive-runtime-capture.md).

## Design requirements

The solution must:

1. Analyze a repository without executing its code during static analysis;
   execute only explicitly launched, sandboxed capture scenarios.
2. Build a language-neutral implementation IR.
3. Reconstruct architecture hierarchy deterministically.
4. Trace bounded static flows from entry points.
5. Generate contracts from observed surfaces.
6. Generate verification records from tests and configured checks.
7. Detect deterministic architectural problems.
8. Separate AI hypotheses from deterministic findings.
9. Persist snapshots and support comparison.
10. Make uncertainty visible.
11. Keep the workbench read-only over generated output, with explicit runtime
    capture writing only its observation artifacts.
12. Reproduce output from the same commit, analyzer versions, and captured
    session set.
13. Separate directional source boundaries, owned system processing, and sink
    boundaries, and trace branch-aware source-system-sink lineage paths.
14. Produce evidence-bound review findings for duplicated behavior, bad
    boundaries, inefficient logic, and inconsistent handling so an AI-generated
    codebase can be judged without reading its source.
15. Allow explicit, human-launched, sandboxed runtime capture from the workbench
    and bind observed evidence to snapshots with explicit unknowns.
