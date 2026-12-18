# Vision

## End state

A repository — especially an AI-generated one whose source is hard to trust or
read — has a generated, auditable description of what it does, how it is
implemented, and where its architecture is uncertain. A human reviewer can
inspect and judge the codebase through generated evidence rather than relying on
the generated source itself: spotting duplicated or scattered behavior, bad or
bypassed boundaries, inefficient or accidental logic, and inconsistent handling
of state, errors, types, data, and configuration.

The output is sufficient for source-free comprehension per decision
[0050](design-decisions/0050-source-free-comprehension.md): a human or agent
understands architecture, behavior, state changes, types, errors, data, and
flows without reading source files. Decision
[0051](design-decisions/0051-ai-generated-code-review-and-lineage.md) makes
review and judgment the product goal and adds explicit directional
source-system-sink data lineage: where information enters, how the owned system
processes it, and where it leaves.

The description is produced by deterministic analysis:

- conceptual architecture reconstructed from entry points, interfaces, calls,
  data access, and external boundaries;
- implementation mapped underneath conceptual elements;
- complete callable behavior contracts and deterministic behavior outlines;
- generated type/value definitions for interfaces, aliases, classes, enums, and
  exported values;
- branch-aware bounded flows and diagnostics generated from the analysis graph;
- branch-aware source → system → sink data-lineage paths and directional
  boundary crossings with explicit unknowns;
- partial: review diagnostics for duplicated or scattered behavior, unresolved
  boundary access, unresolved lineage paths, configured boundary ownership
  violations, configured unexpected source-to-sink paths, repeated boundary
  work, shared boundary ownership, mixed boundary responsibility, single-owner
  boundary bypasses, direct cross-component boundary leaks, inefficient or
  accidental logic, inconsistent error, state, type, configuration, and data
  handling, and unclear behavior or implementation ownership; unconfigured
  unexpected lineage and remaining categories are target direction;
- contracts generated from observed public surfaces;
- verification records generated from configured checks and test evidence;
- an audit bundle generated from the same snapshot.

The workbench is the primary human surface. It reads generated output only. A
human lands on the Map, reads behavior outlines and type definitions in a
component dossier, follows branch-aware flows and source-system-sink lineage,
and reviews actionable findings with evidence and confidence. Source anchors
are optional evidence drill-down, never a required reading task.

Generated output never claims human approval, normative intent, or complete
runtime behavior. It exposes provenance, confidence, and unknowns.

## Roles

### Human

The human:

- chooses which repositories to analyze and judge;
- sets analysis roots, exclusions, thresholds, and optional external checks;
- reads the Map, behavior/type dossiers, branch-aware Pipeline,
  source-system-sink lineage, Run capture, Review queue, query surfaces,
  optional source evidence, and audit bundle;
- uses findings to locate duplicated behavior, wrong boundaries, inefficient
  logic, and inconsistencies without reading the generated source;
- adds local annotations to findings;
- uses the generated evidence to make engineering decisions.

The human does not hand-author architecture or requirements inside the tool.

### Agent

The agent:

- runs analysis and queries generated output;
- explains generated evidence;
- proposes hypotheses with citations;
- files unknowns instead of guessing;
- never approves, certifies, or passes a check.

### Deterministic tools

The scanner, TypeScript compiler, graph builder, flow analyzer, diagnostics,
schema validators, and generated-spec renderer produce reproducible snapshot
output for the same commit and analyzer, schema, rule, and renderer versions
with canonical ordering. Configured build/test commands produce derived
verification evidence, not byte-reproducible snapshot content, and AI output
is likewise derived evidence rather than snapshot identity.

## What success looks like

- An unfamiliar or AI-generated TypeScript repository produces a navigable Map
  and source-free behavior/type model without hand-written architecture files.
- Comprehension questions about behavior, state, types, errors, and flows are
  answerable from output alone with zero source reads.
- A reviewer can trace where information enters, how the system processes it,
  and where it leaves, including explicit unresolved or truncated paths.
- Sources, internal components, and sinks have clear directional boundaries;
  review findings expose duplicated behavior, bad boundaries, inefficient logic,
  and inconsistencies with evidence.
- Every generated element cites source evidence or an explicit unknown.
- Conceptual components are derived from observable behavior, not directory names.
- Entry points are linked to flows and data access.
- Findings are reproducible from the same snapshot and analyzer, schema, rule,
  and renderer versions, and carry evidence.
- Two snapshots can be compared by commit.
- Removing AI does not change the generated architecture, flows, or findings.
- Removing the LLM does not make the output unauditable.
- Runtime evidence can classify observed and unobserved behavior for a declared
  scenario without claiming completeness outside it.
- A reviewer can launch a declared scenario from the workbench, drive it through
  the console, and overlay observed paths on the static model with explicit
  unknowns. Capture is partially implemented from decisions
  [0052](design-decisions/0052-interactive-runtime-capture.md) and
  [0057](design-decisions/0057-runtime-capture-contracts.md)–
  [0070](design-decisions/0070-capture-trace-overlay.md) at entry-surface scope;
  internal callable/branch/state/sink observation, broker-native queue
  transports, and deeper overlays remain target direction.
- The reviewer launches only declared scenarios, not arbitrary commands, in a
  sandbox; unobserved behavior stays labeled inferred or unknown.
- Output-quality tests show a real reviewer can understand and review the
  declared codebase from displayed output, task-critical information is visible
  or discoverable, and remaining refinements are explicit; they are
  product-quality evaluations, not integration or e2e tests. The harness,
  rubric, roles, seeded fixtures, and legacy retirement are implemented
  (checklist 7.2–7.4, 7.7, and 7.11); discoverability measurement, refinement
  tracking, quality-gate and metric tracking, real-repository runs, and
  numeric calibration remain pending.

## What success does not look like

- A hand-maintained diagram that drifts from code.
- A generated document that presents inference as approved fact.
- An AI answer without references.
- A workbench that mixes curated intent with observed code without labels.
- A product that claims complete runtime behavior from static analysis.
- A product that executes repository code implicitly or treats one captured
  scenario as complete runtime behavior.

## Non-goals

- Requiring a reviewer to read the generated source to judge behavior quality.
- Treating AI review hypotheses as verdicts or approval.
- Proving arbitrary implementation code correct.
- Generating formal proofs without authored formal inputs.
- Recovering complete runtime behavior from static analysis.
- Claiming normative requirements from code alone.
- Replacing domain expertise or design judgment.
- Supporting every language in the first release.

## Long-term direction

The generated spec contract stays language-neutral. TypeScript/JavaScript is the
first adapter; the language-adapter contract behind it is implemented (registry,
scanner derivation, executor dispatch by supported language, deterministic
merge) and proven with a stub second adapter per decision
[0090](design-decisions/0090-language-adapter-contract.md). Later adapters
contribute the same IR, architecture, flows, contracts, and findings without
changing the workbench or audit contract; later real languages remain target
direction until an adapter is registered.

The spec product is reproducible for the same commit, analyzer version, schema
version, rule version, prompt version, model version, and renderer version,
with canonical record ordering and timestamps as metadata, not identity.
Derived verification and AI results are not byte-reproducible snapshot content,
and a captured session set does not change generated snapshot output.
Generated output remains evidence, never approval.
