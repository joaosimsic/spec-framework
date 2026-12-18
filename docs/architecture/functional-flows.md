# Functional flows

Status: implemented for entry-point static flows, B2 callable behavior
contracts, directional boundary crossings, and branch-aware source-system-sink
lineage paths from decisions
[0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md),
[0054](../design-decisions/0054-directional-boundary-model.md), and
[0055](../design-decisions/0055-lineage-path-contract.md); see
[data lineage](data-lineage.md). Deeper internal runtime trace overlays remain
target direction from decision
[0052](../design-decisions/0052-interactive-runtime-capture.md).

## Purpose

A dependency graph answers what connects to what. Functional flows answer what
happens when the system runs, and for review they must answer where information
comes from, how the system processes it, and where it leaves.

The engine reconstructs bounded, evidence-classified paths from entry points to
outputs, persistence, and external side effects.

It does not claim complete runtime behavior.

## Entry points

The entry-point kind enum is closed: `cli`, `http_route`, `application_main`,
`library_api`, and `event_handler`. There is no separate kind for scheduled
jobs, UI handlers, file formats, network protocols, or configuration; those
surfaces are either configured as an existing kind or recorded as directional
boundary accesses reachable from an entry point.

Auto-detection in the TypeScript adapter covers:

- `cli`: bin entries plus `switch (command)` / `switch (argv)` dispatch in
  bin-imported files, one entry per command case that calls a named function;
- `http_route`: registered routes with literal paths and the manual routers
  the adapter recognizes;
- `application_main`: `main()` functions, shebang and bin modules, and the
  React web entry;
- `library_api`: callable exports of `package.json` export surfaces (type-only
  exports are excluded), plus the exported-function fallback when the package
  declares no bin, library, or main behavior;
- `event_handler`: queue or event subscription registrations — `on` on a
  bus/queue/emitter-style receiver, and `subscribe` or `consume` — whose first
  argument is a literal topic and whose handler argument names a resolvable
  handler symbol. The entry records `topic` and `name` topic metadata, the
  handler name, provenance, and observed confidence, and its node is the
  handler symbol.

Configured-only within the existing `event_handler` kind: scheduled or cron
jobs, UI handlers, inline anonymous handlers, and registrations with dynamic
topics or receivers the heuristic does not recognize. Declare those with an
`entry_points` include of kind `event_handler` (the configured `name` is the
queue topic the capture matcher links on) instead of expecting auto-detection.
Configured includes are deduplicated against matching auto-detected entries in
the same file, so redeclaring an auto-detected topic does not duplicate it.

File, network, and configuration accesses are not entry points. They classify
as directional boundary channels reachable from entries: filesystem reads and
writes, environment reads as configuration endpoints, `fetch` and socket-style
connect calls as network accesses, and queue publish, subscribe, consume, and
bus-style `on`/`emit` calls as queue accesses.

Entry-point overrides live in `spec-framework.json`:

```json
{
  "version": 2,
  "analysis": {
    "entry_points": {
      "include": [{ "kind": "cli", "path": "bin/spec.ts" }],
      "exclude": [{ "path": "scripts/experimental.ts" }]
    }
  }
}
```

Every detected entry point records provenance and confidence.

The human graph also presents a capability sequence for each flow. Symbol steps
are mapped to their owning capability, consecutive duplicates collapse, and the
sequence is rendered as `Workbench -> Jobs -> Persistence`. The full symbol
trace remains available in the packet, CLI, and plugin.

## Flow model

A flow contains:

| Field           | Meaning                                                               |
| --------------- | --------------------------------------------------------------------- |
| `id`            | Stable flow identity                                                  |
| `entry_point`   | Entry node and kind                                                   |
| `steps`         | Ordered primary call and processing steps                             |
| `paths`         | Bounded deterministic path alternatives per entry point               |
| `sources`       | Reachable inputs and data reads; directional source crossings         |
| `sinks`         | Reachable outputs, writes, network, database, queue, external effects |
| `returns`       | Return values and emitted events where bounded                        |
| `errors`        | Error and exception paths where visible                               |
| `evidence`      | Evidence classification                                               |
| `confidence`    | observed, inferred, ambiguous, unknown                                |
| `unknowns`      | Explicit unresolved steps                                             |
| `limitsReached` | Actual depth, step, or path budget cutoffs, also recorded as unknowns |

The current implementation produces bounded branch-aware entry-point flows. It
records a deterministic primary chain plus `paths`: bounded call paths per entry
point. Branching creates paths, not a limit; only real depth, step, or path
budgets are recorded in `limitsReached` and as explicit unknowns. `returns` and
`errors` remain bounded at entry level; B2 behavior contracts carry
callable-level completeness for source-free comprehension. Every flow step and
bounded-path step carries the callable's symbol id as `nodeId`, so a reviewer
reaches the linked behavior contract (branch conditions, case values including
fallthrough labels, loops, errors, state changes, calls, and returns) from
generated output alone. Packet flow sections present the bounded paths,
`limitsReached`, and flow unknowns alongside the primary chain; packet
component dossiers present owned behavior outlines and owned type/value
definitions, with reaching entry surfaces kept as relations and context.

### Source-system-sink lineage

Decision [0051](../design-decisions/0051-ai-generated-code-review-and-lineage.md)
extends entry-point flow evidence into directional data lineage, with contracts
from decisions
[0054](../design-decisions/0054-directional-boundary-model.md) and
[0055](../design-decisions/0055-lineage-path-contract.md). In this model
a lineage path is an ordered, branch-aware chain:

```text
source boundary crossing -> processing/state steps -> sink boundary crossing
```

Each crossing names its channel, resolved target or unresolved marker,
direction, evidence, confidence, and unknowns. Processing steps reference
behavior nodes and callee contracts, including declarations, conditions, case
values, loops, calls, and state mutations. A store or channel can participate as
both source and sink role. Branching creates paths; the initial contract has
no configured depth, step, or path budgets and terminates through cycle
detection and repeated-state deduplication. If limits are added later, every
cutoff is an explicit unknown. See [data lineage](data-lineage.md).

### Behavior contracts

[0038](../design-decisions/0038-behavioral-equivalence.md) adds one behavior
contract per first-party callable.

- A contract covers parameters, returns, throws, side effects, data access,
  external calls, call ordering, branches, loops, try/catch, and async
  boundaries.
- Branches become control-flow nodes and edges, not a single linear step list.
- Conditions, return expressions, throw expressions, and side-effect arguments
  are normalized with `file:line:column` anchors.
- Secret-like literals are redacted before persistence and delivery.
- Every unresolved or dynamic behavior is an explicit unknown.
- Output-quality evaluations compare reviewer claims against source-only
  verification; the retired A/B2/C equivalence matrix no longer exists.

## Evidence classes

| Class          | Meaning                               |
| -------------- | ------------------------------------- |
| Static         | Inferred from source code             |
| Runtime        | Observed during execution             |
| Test           | Exercised by an automated test        |
| AI-inferred    | Proposed by semantic interpretation   |
| Human-verified | Reviewed and confirmed by an engineer |

The first release produces static flows. Test, runtime, AI, and human classes
exist in the model so later evidence can be added without changing the shape.
Runtime evidence is ingested from a declared LCOV artifact or captured
explicitly in a sandboxed workbench session from decision 0052 (partially
implemented: entry-surface capture and static linkage exist; internal
callable/branch/state/sink observation remains target direction); static
analysis never produces it implicitly.

## Algorithm

1. Select entry points from config and heuristics.
2. Traverse resolvable call edges breadth-first.
3. Record each step with node, file, line, and resolution state.
4. Collect input and output data where types or literals are resolvable.
5. Classify sinks by API and call target.
6. Record branches and error paths where statically visible.
7. Stop at external calls, dynamic dispatch, depth limit, or path limit.
8. Deduplicate identical paths deterministically.
9. Mark incomplete paths as unknown.

Limits:

- maximum depth per path;
- maximum paths per entry point;
- maximum total steps per analysis;
- maximum output size.

Limits are configuration, not silent truncation. Reaching a limit creates an
explicit finding.

## Sinks and sources

Sources:

- command-line arguments;
- environment variables;
- HTTP request data;
- file reads;
- database reads;
- queue messages;
- function parameters;
- configuration files.

Sinks:

- file writes;
- network calls;
- database writes;
- queue publishes;
- environment mutation;
- standard output and error;
- external process calls;
- return values and emitted events.

Classification is allowlist-based per language. Unknown APIs remain unknown.

## Trace directions

- **Trace from input**: start at an entry point and follow processing to sinks.
- **Trace to origin**: start at an output or sink and walk backward to entry
  points and upstream transformations.

Both directions read the same flow graph and preserve evidence labels.

## Workbench

Decision
[0052](../design-decisions/0052-interactive-runtime-capture.md) adds
interactive runtime capture: the reviewer drives a declared scenario from the
workbench Run surface, and captured entry-surface evidence overlays the static
flows, lineage, and review views. The Run surface with scenario launch,
CLI/HTTP/queue console, promotion, entry-surface static linkage, and the
Map/Pipeline entry-surface overlay are implemented; deeper internal observed
traces overlaid on the static views remain target direction. Observed paths are
scenario-scoped evidence; unobserved steps stay inferred or unknown.

The Pipeline surface shows:

- entry point list;
- ordered steps and bounded path alternatives, rendered in order with an
  explicit count alongside the primary capability sequence;
- branches, conditions, and merges;
- sources and sinks as directional boundary crossings;
- source → processing → sink lineage paths, with every present branch
  condition/case/edge value and state operation/target per step, and
  selectable steps linked to a matching pipeline step only on an exact node
  ref match (other steps stay explicitly unlinked);
- evidence class and confidence;
- unknowns and limits reached;
- highlight in the System graph.

Selecting a step opens the function inspector with its calls, data, and source
location. B2 adds the callable behavior contract, normalized
conditions, returns, throws, side effects, and exact anchors. Source evidence is
optional verification, never a required review path.

## Invariants

- A statically reachable function is not presented as executed behavior.
- Incomplete paths are visible.
- Source and sink are directional boundary roles, never internal components.
- Unresolved or truncated boundary crossings stay explicit unknowns.
- AI flow hypotheses are separate from static flows.
- Flows never grant approval.
- Static analysis parses repository code and never executes it; runtime capture
  is a separate explicit sandboxed step (decisions 0052, 0057, and 0058).
