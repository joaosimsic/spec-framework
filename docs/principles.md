# Principles

## 1. Generated output, not hand-authored specs

The spec product is generated from repository evidence. `spec/` is output.
Input configuration lives outside it. Hand-editing generated output is a defect.

## 2. Architecture describes behavior

Conceptual architecture is reconstructed from entry points, public surfaces,
calls, data access, and external boundaries. Directories, files, and symbols
are implementation evidence. They never define conceptual identity.

## 3. One generated model

Architecture, requirements-as-observed-behavior, contracts, verification,
flows, findings, and evidence come from one analysis snapshot. The workbench
reads one projection.

## 4. Evidence over prose

Every generated element, edge, flow, contract, and finding cites source
locations or a configured check. Prose explains evidence; it does not replace it.
Generated output must still be sufficient for source-free comprehension:
evidence anchors are metadata, never a requirement to open source.

## 4a. Review judgment is the goal

The primary use case is reviewing and judging AI-generated codebases through
generated evidence rather than reading the generated source. Generated output
makes duplicated or scattered behavior, wrong or bypassed boundaries,
inefficient or accidental logic, and inconsistent handling reviewable. AI
hypotheses support review; they never decide it. See
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md).

## 4b. Source-free comprehension is the substrate

Behavior contracts, behavior outlines, type/value definitions, branch-aware
flows, and dossiers answer architecture, behavior, state, type, error, data, and
impact questions without source access. Secrets stay redacted and unknowns stay
explicit. See [0050](design-decisions/0050-source-free-comprehension.md).

## 4d. Output tests are product-quality evaluations

Output tests judge the app by what a real reviewer can understand and review
from frozen output and rendered workbench surfaces: whether review defects,
lineage, and runtime-capture evidence are clear, whether key information is
displayed or discoverable, and which refinements remain. They are not
integration or end-to-end tests and never approve the codebase. Legacy
comprehension reports and gates do not count toward the new goal; see
[0053](design-decisions/0053-output-quality-tests.md).

## 4c. Source-system-sink boundaries are directional

Source boundaries are where external information enters; the system interior is
the owned processing, state, and control flow; sink boundaries are where
information leaves. Source and sink are boundary roles, never internal
components. A channel or store can play both roles when read and written.
Lineage paths are branch-aware, evidence-bound, and explicit about unresolved
crossings; configurable scale limits from decision 0089 mark every cutoff with
an explicit unknown and a truncated path.

## 5. Confidence is mandatory

Generated records are `observed`, `inferred`, `ambiguous`, or `unknown`.
Incomplete analysis never claims completeness.

## 6. Unknowns stay visible

Dynamic dispatch, unresolved calls, missing tests, unreadable files, and
unavailable tools become explicit unknowns or findings. They are not hidden.

## 7. The workbench reads generated evidence and explicit captures

The workbench does not read curated LikeC4, StrictDoc, Quint, contract sidecars,
proposals, or `spec.lock`. It reads generated snapshots and artifacts. The
explicit runtime-capture path from decision
[0052](design-decisions/0052-interactive-runtime-capture.md) writes only
runtime observation artifacts under `.spec/`.

## 8. Static analysis is read-only

Static analysis never executes repository code. It respects registered roots,
`.gitignore`, exclusions, symlink containment, and secret-file exclusion.
Runtime capture is a separate explicit human-launched step in a sandbox; it
never runs implicitly during analysis or rendering.

## 9. Deterministic tools decide mechanical facts

The scanner, TypeScript compiler, graph builder, flow analyzer, diagnostics,
schema validation, and configured checks are reproducible. AI is not a verdict.

## 10. AI is evidence-bound

AI may explain, summarize, and hypothesize over structured evidence. It never
approves, rejects, passes, or fails a check. Every reference is validated.

## 11. Non-web is the default assumption

Contracts include language APIs, data formats, CLIs, wire protocols, and
hardware interfaces. HTTP routes are one observed entry-point kind, not the
product center.

## 12. Compose; do not reinvent

Use the TypeScript compiler, `bun:sqlite`, package metadata, and configured
build/test tools. Build the analysis IR, generated spec contract, flow model,
diagnostics, and workbench projection.

## 13. Reproducibility

The same commit, analyzer version, rules, prompt version, model version, and
captured session set produce the same generated output. Timestamps are metadata
only.

## 14. Local-first

The database is disposable local state. Generated artifacts are portable JSON
and optional exports. No hosted service is required.

## 15. Security boundaries are explicit

Localhost binding, registered roots, path containment, secret redaction, and
read-only static analysis are product requirements. Runtime capture adds an
explicit sandbox and authorization boundary; it is never silent execution.

## 16. Delete superseded surfaces

Curated intent, proposal branches, mapping curation, approval locks, and the
legacy Architecture and Code Map views are retired. Do not maintain two
architectures.
