# 0067 — Capture observation static linkage

Status: accepted. Implements entry-surface static linkage for captured input
observations over the runtime capture contracts from decisions
[0057](0057-runtime-capture-contracts.md),
[0059](0059-cli-capture-adapter-and-session-persistence.md),
[0061](0061-http-capture-adapter.md),
[0064](0064-workbench-run-surface.md), and
[0065](0065-queue-event-capture-adapter.md). Internal callable-level,
branch, state, data-access, and sink-crossing linkage, deeper internal trace
overlays, and remaining static/runtime reconciliation remain target direction;
the first runtime divergence rule is implemented by decision
[0068](0068-runtime-reconciliation.md), and Review/query/plugin exposure of
recomputed findings is implemented by decision
[0069](0069-runtime-findings-review-query.md).

Decision [0070](0070-capture-trace-overlay.md) derives the read-only Map and
Pipeline entry-surface capture overlay from this contract.

## Context

Captured observations recorded every step as unlinked with an explicit
unknown reason. The observation contract already carried `ref`, `linked`, and
`unknown_reason`, but capture never resolved an input to static entry points,
symbols, components, flows, lineage paths, or boundary crossings. Reviewers
could see what they sent to the sandbox but not which derived model surface it
exercised, and later reconciliation had no trustworthy static link to consume.

## Decision

### Static index and snapshot binding

- `RuntimeCaptureStaticIndex` indexes entry points and the generated spec for
  one analysis snapshot. It is built from the snapshot's stored entry points
  and generated spec, never from source reads, and never executes repository
  code.
- The index carries its snapshot ID. Capture applies linkage only when the
  index snapshot matches the session's bound snapshot; read routes derive link
  context from the session binding snapshot when that snapshot's indexed spec
  is available.
- Linkage is entry-surface evidence. A link proves that a captured input
  matches a unique static entry point; it never claims that internal callables,
  branches, state changes, data accesses, or sink crossings were observed.

### Deterministic matching

- **HTTP:** valid requests match `http_route` entry points by method and
  normalized pathname, excluding query strings and ignoring one trailing slash.
  Static method `ANY` matches any method. Route segments match literally or via
  one-segment parameters `:name`, `[name]`, `{name}`, or `*`. Exactly one
  matching entry point links the observation; zero or multiple matches keep it
  unlinked with an explicit reason. Ambiguous reasons list sorted route labels.
- **CLI:** the declared scenario command and argument tokens match static `cli`
  entry-point metadata names or labels. Exactly one matching entry point links
  the observation; zero or multiple matches keep it unlinked with an explicit
  reason.
- **Queue:** the event topic matches static `event_handler` metadata `topic` or
  `name` exactly. Exactly one matching entry point links delivery; zero or
  multiple matches keep it unlinked with an explicit reason. Worker handling
  remains unobservable and the result status stays `unknown`.
- Unsupported or missing metadata never guesses a link.
- Runtime-derived pathnames and queue topics in unlinked or ambiguous reasons
  are redacted through the capture redactor before persistence; HTTP call-step
  summaries use the redacted summary.

### Observation and artifact changes

- For a linked input, the primary call/result/error steps carry the matched
  entry point's node symbol as `ref`, `linked: true`, and
  `unknown_reason: null`.
- The adapter's generic request/response/delivery "not linked" unknowns are
  replaced by the explicit scope unknown
  `static entry-point linkage does not prove internal callable execution was observed`.
  Unlinked inputs replace them with the matcher's concrete reason. Output and
  queue-worker unknowns remain untouched.
- Observation IDs, input summaries and hashes, result statuses and summaries,
  timing fields, and redaction markers are unchanged. Capture artifacts remain
  schema version 1 with the same hash chain and binding rules; no configuration
  or spec version changes are required.
- A linked observation step may reference a static symbol that is not part of
  the capture artifact dataset itself; the artifact keeps the static identity
  string as evidence.

### Derived read-model context

- Workbench capture session detail and promotion detail add `links`: one entry
  per observation and linked static ref, containing the ref, all entry points
  sharing the symbol (IDs and labels), mapped component/subsystem IDs and
  labels, flow IDs, lineage path IDs, and boundary crossing IDs owned by the
  symbol. Lists are sorted and deduplicated.
- When one symbol serves multiple entry points, all entry points sharing that
  symbol are listed; the stored artifact schema does not add a separate matched
  route field.
- The Run session panel shows linked static labels on the primary observation
  surface and keeps static IDs, flow, lineage, and boundary reference lists
  behind the existing observation details disclosure.

## Consequences

Positive:

- Captured HTTP, CLI, and queue inputs link deterministically to static entry
  surfaces with explicit reasons when they cannot link.
- Reviewers see which static entry points and components a captured input
  exercised without reading source or claiming internal execution evidence.
- Observation identities and artifact hashing remain stable, and linkage is
  reusable by later reconciliation and overlay work.

Negative:

- Linkage is symbol and entry-surface scoped; internal calls, branches, state,
  data access, and sink crossings remain unobserved unknowns.
- CLI linkage depends on declared scenario command/arguments and queue linkage
  depends on static event-handler topic metadata; missing or ambiguous metadata
  stays unlinked.
- Stale sessions can derive link context only when their bound snapshot's spec
  and entry points remain stored.
